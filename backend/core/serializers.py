from zoneinfo import available_timezones

from django.contrib.auth import password_validation
from django.db import transaction
from rest_framework import serializers

from .models import FocusSession, Habit, HabitLog, Reminder, Subtask, Tag, Task, TaskList, User, UserProfile
from .services import current_streak, set_completed, week_start
from datetime import timedelta


# ---------- auth / profile ----------
class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)
    first_name = serializers.CharField(required=False, allow_blank=True, max_length=150)

    def validate_email(self, value):
        value = value.lower()
        if User.objects.filter(email__iexact=value).exists():
            raise serializers.ValidationError("An account with this email already exists.")
        return value

    def validate(self, attrs):
        password_validation.validate_password(attrs["password"], User(email=attrs["email"]))
        return attrs

    @transaction.atomic
    def create(self, data):
        user = User.objects.create_user(
            username=data["email"], email=data["email"], password=data["password"],
            first_name=data.get("first_name", ""),
        )
        UserProfile.objects.create(user=user)
        return user


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserProfile
        fields = ["timezone", "theme", "browser_notifications", "email_reminders"]

    def validate_timezone(self, value):
        if value not in available_timezones():
            raise serializers.ValidationError("Unknown timezone.")
        return value


class MeSerializer(serializers.ModelSerializer):
    profile = ProfileSerializer(required=False)

    class Meta:
        model = User
        fields = ["id", "email", "first_name", "profile"]
        read_only_fields = ["id", "email"]

    def update(self, instance, validated):
        profile = validated.pop("profile", None)
        instance = super().update(instance, validated)
        if profile:
            for k, v in profile.items():
                setattr(instance.profile, k, v)
            instance.profile.save()
        return instance


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField()
    new_password = serializers.CharField()

    def validate(self, attrs):
        user = self.context["request"].user
        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({"current_password": "Current password is incorrect."})
        password_validation.validate_password(attrs["new_password"], user)
        return attrs


# ---------- lists / tags ----------
class TaskListSerializer(serializers.ModelSerializer):
    class Meta:
        model = TaskList
        fields = ["id", "name", "color", "position"]

    def validate_name(self, v):
        if not v.strip():
            raise serializers.ValidationError("Name is required.")
        return v.strip()


class TagSerializer(serializers.ModelSerializer):
    class Meta:
        model = Tag
        fields = ["id", "name", "color"]

    def validate_name(self, v):
        v = v.strip().lstrip("#")
        if not v:
            raise serializers.ValidationError("Name is required.")
        qs = Tag.objects.filter(owner=self.context["request"].user, name__iexact=v)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError("Tag already exists.")
        return v


# ---------- tasks ----------
class SubtaskSerializer(serializers.ModelSerializer):
    class Meta:
        model = Subtask
        fields = ["id", "task", "title", "done", "position"]

    def validate_task(self, task):
        if task.owner_id != self.context["request"].user.id:
            raise serializers.ValidationError("Invalid task.")
        return task

    def validate_title(self, v):
        if not v.strip():
            raise serializers.ValidationError("Title is required.")
        return v.strip()


class TaskSerializer(serializers.ModelSerializer):
    list = serializers.PrimaryKeyRelatedField(
        source="task_list", queryset=TaskList.objects.all(), required=False, allow_null=True
    )
    tags = serializers.PrimaryKeyRelatedField(many=True, queryset=Tag.objects.all(), required=False)
    subtasks = SubtaskSerializer(many=True, read_only=True)
    reminder_at = serializers.DateTimeField(required=False, allow_null=True)

    class Meta:
        model = Task
        fields = [
            "id", "title", "description", "priority", "due_date", "due_time", "completed", "completed_at",
            "position", "recurrence", "recurrence_days", "list", "tags", "subtasks", "reminder_at",
            "created_at", "updated_at",
        ]
        read_only_fields = ["completed_at", "created_at", "updated_at"]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        # Use prefetched reminders (no extra query per task).
        pending = [r for r in instance.reminders.all()]
        data["reminder_at"] = serializers.DateTimeField().to_representation(pending[0].remind_at) if pending else None
        return data

    def _check_owner(self, value, label):
        user = self.context["request"].user
        items = value if isinstance(value, list) else [value]
        for obj in items:
            if obj is not None and obj.owner_id != user.id:
                raise serializers.ValidationError(f"Invalid {label}.")
        return value

    def validate_list(self, v):
        return self._check_owner(v, "list")

    def validate_tags(self, v):
        return self._check_owner(v, "tag")

    def validate_title(self, v):
        if not v.strip():
            raise serializers.ValidationError("Title is required.")
        return v.strip()

    def validate_recurrence_days(self, v):
        if not isinstance(v, list) or any(not isinstance(x, int) or not 0 <= x <= 6 for x in v):
            raise serializers.ValidationError("Use weekday numbers 0 (Mon) to 6 (Sun).")
        return sorted(set(v))

    def validate(self, attrs):
        recurrence = attrs.get("recurrence", getattr(self.instance, "recurrence", "none"))
        due = attrs.get("due_date", getattr(self.instance, "due_date", None))
        if recurrence != "none" and not due:
            raise serializers.ValidationError({"due_date": "Recurring tasks need a due date."})
        if attrs.get("due_time") and not due:
            raise serializers.ValidationError({"due_time": "Set a due date before a time."})
        return attrs

    def _save_reminder(self, task, remind_at):
        task.reminders.all().delete()
        if remind_at:
            Reminder.objects.create(task=task, remind_at=remind_at)

    @transaction.atomic
    def create(self, validated):
        tags = validated.pop("tags", [])
        remind_at = validated.pop("reminder_at", None)
        completed = validated.pop("completed", False)
        task = Task.objects.create(**validated)  # owner is injected by the view's perform_create
        task.tags.set(tags)
        self._save_reminder(task, remind_at)
        if completed:
            set_completed(task, True)
        return task

    @transaction.atomic
    def update(self, instance, validated):
        tags = validated.pop("tags", None)
        has_reminder = "reminder_at" in validated
        remind_at = validated.pop("reminder_at", None)
        completed = validated.pop("completed", None)
        for k, v in validated.items():
            setattr(instance, k, v)
        instance.save()
        if tags is not None:
            instance.tags.set(tags)
        if has_reminder:
            self._save_reminder(instance, remind_at)
        if completed is not None:
            set_completed(instance, completed)
            instance.refresh_from_db()
        return instance


# ---------- habits ----------
class HabitSerializer(serializers.ModelSerializer):
    streak = serializers.SerializerMethodField()
    week = serializers.SerializerMethodField()
    done_today = serializers.SerializerMethodField()
    week_count = serializers.SerializerMethodField()

    class Meta:
        model = Habit
        fields = ["id", "name", "color", "frequency", "weekly_target", "streak", "week", "done_today", "week_count"]

    def validate(self, attrs):
        if attrs.get("frequency", getattr(self.instance, "frequency", "daily")) == "weekly":
            t = attrs.get("weekly_target", getattr(self.instance, "weekly_target", 1))
            if not 1 <= t <= 7:
                raise serializers.ValidationError({"weekly_target": "Choose between 1 and 7."})
        return attrs

    def _dates(self, habit):
        return {log.date for log in habit.logs.all()}  # prefetched

    def _today(self):
        return self.context["today"]

    def get_streak(self, habit):
        return current_streak(habit.frequency, habit.weekly_target, self._dates(habit), self._today())

    def get_week(self, habit):
        start = week_start(self._today())
        dates = self._dates(habit)
        return [{"date": (start + timedelta(days=i)).isoformat(), "done": (start + timedelta(days=i)) in dates}
                for i in range(7)]

    def get_done_today(self, habit):
        return self._today() in self._dates(habit)

    def get_week_count(self, habit):
        start = week_start(self._today())
        return sum(1 for d in self._dates(habit) if start <= d < start + timedelta(days=7))


class FocusSessionSerializer(serializers.ModelSerializer):
    class Meta:
        model = FocusSession
        fields = ["id", "task", "kind", "duration_seconds", "completed_at"]

    def validate_task(self, task):
        if task and task.owner_id != self.context["request"].user.id:
            raise serializers.ValidationError("Invalid task.")
        return task

    def validate_duration_seconds(self, v):
        if not 1 <= v <= 6 * 3600:
            raise serializers.ValidationError("Duration out of range.")
        return v


class ReminderSerializer(serializers.ModelSerializer):
    task_title = serializers.CharField(source="task.title", read_only=True)

    class Meta:
        model = Reminder
        fields = ["id", "task", "task_title", "remind_at"]
