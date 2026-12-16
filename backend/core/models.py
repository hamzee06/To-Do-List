import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(unique=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["username"]


class TimeStamped(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class UserProfile(TimeStamped):
    THEMES = [("light", "Light"), ("dark", "Dark"), ("system", "System")]
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name="profile")
    timezone = models.CharField(max_length=64, default="UTC")
    theme = models.CharField(max_length=10, choices=THEMES, default="system")
    browser_notifications = models.BooleanField(default=True)
    email_reminders = models.BooleanField(default=False)


class TaskList(TimeStamped):
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="lists")
    name = models.CharField(max_length=100)
    color = models.CharField(max_length=9, default="#4f6ef7")
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "created_at"]
        indexes = [models.Index(fields=["owner", "position"])]


class Tag(TimeStamped):
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="tags")
    name = models.CharField(max_length=50)
    color = models.CharField(max_length=9, default="#8b93a7")

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["owner", "name"], name="uniq_tag_owner_name")]


class Task(TimeStamped):
    class Priority(models.IntegerChoices):
        NONE = 0, "None"
        LOW = 1, "Low"
        MEDIUM = 2, "Medium"
        HIGH = 3, "High"

    RECURRENCE = [("none", "None"), ("daily", "Daily"), ("weekly", "Weekly"), ("monthly", "Monthly")]

    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="tasks")
    task_list = models.ForeignKey(TaskList, null=True, blank=True, on_delete=models.SET_NULL, related_name="tasks")
    title = models.CharField(max_length=300)
    description = models.TextField(blank=True, default="")
    priority = models.PositiveSmallIntegerField(choices=Priority.choices, default=Priority.NONE)
    # Due date/time are stored "floating" in the user's local time so dates never shift across timezones.
    due_date = models.DateField(null=True, blank=True)
    due_time = models.TimeField(null=True, blank=True)
    completed = models.BooleanField(default=False)
    completed_at = models.DateTimeField(null=True, blank=True)
    position = models.PositiveIntegerField(default=0)
    recurrence = models.CharField(max_length=10, choices=RECURRENCE, default="none")
    recurrence_days = models.JSONField(default=list, blank=True)  # weekdays, Monday=0
    recurrence_source = models.ForeignKey(
        "self", null=True, blank=True, on_delete=models.SET_NULL, related_name="generated"
    )
    tags = models.ManyToManyField(Tag, through="TaskTag", related_name="tasks", blank=True)

    class Meta:
        ordering = ["completed", "due_date", "-priority", "position", "created_at"]
        indexes = [
            models.Index(fields=["owner", "completed", "due_date"]),
            models.Index(fields=["owner", "task_list"]),
        ]
        constraints = [
            # Guarantees a recurring series can never get two instances on the same date.
            models.UniqueConstraint(
                fields=["recurrence_source", "due_date"],
                condition=models.Q(recurrence_source__isnull=False),
                name="uniq_recurrence_instance",
            )
        ]


class TaskTag(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    task = models.ForeignKey(Task, on_delete=models.CASCADE)
    tag = models.ForeignKey(Tag, on_delete=models.CASCADE)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["task", "tag"], name="uniq_task_tag")]


class Subtask(TimeStamped):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="subtasks")
    title = models.CharField(max_length=300)
    done = models.BooleanField(default=False)
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["position", "created_at"]


class Reminder(TimeStamped):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="reminders")
    remind_at = models.DateTimeField()
    emailed_at = models.DateTimeField(null=True, blank=True)  # set once the email path processed it
    notified_at = models.DateTimeField(null=True, blank=True)  # set once a browser acknowledged it

    class Meta:
        ordering = ["remind_at"]
        indexes = [models.Index(fields=["remind_at", "emailed_at"])]
        constraints = [models.UniqueConstraint(fields=["task", "remind_at"], name="uniq_reminder_task_time")]


class Habit(TimeStamped):
    FREQUENCY = [("daily", "Daily"), ("weekly", "Weekly")]
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="habits")
    name = models.CharField(max_length=120)
    color = models.CharField(max_length=9, default="#22a06b")
    frequency = models.CharField(max_length=10, choices=FREQUENCY, default="daily")
    weekly_target = models.PositiveSmallIntegerField(default=1)  # check-ins per week when weekly

    class Meta:
        ordering = ["created_at"]


class HabitLog(TimeStamped):
    habit = models.ForeignKey(Habit, on_delete=models.CASCADE, related_name="logs")
    date = models.DateField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=["habit", "date"], name="uniq_habit_day")]
        indexes = [models.Index(fields=["habit", "date"])]


class FocusSession(TimeStamped):
    KINDS = [("focus", "Focus"), ("short_break", "Short break"), ("long_break", "Long break")]
    owner = models.ForeignKey(User, on_delete=models.CASCADE, related_name="focus_sessions")
    task = models.ForeignKey(Task, null=True, blank=True, on_delete=models.SET_NULL, related_name="focus_sessions")
    kind = models.CharField(max_length=12, choices=KINDS, default="focus")
    duration_seconds = models.PositiveIntegerField()
    completed_at = models.DateTimeField()

    class Meta:
        ordering = ["-completed_at"]
        indexes = [models.Index(fields=["owner", "completed_at"])]
