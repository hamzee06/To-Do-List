from datetime import date as date_cls, timedelta

from django.conf import settings
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import send_mail
from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from .models import FocusSession, Habit, HabitLog, Reminder, Subtask, Tag, Task, TaskList, User
from .serializers import (
    ChangePasswordSerializer, FocusSessionSerializer, HabitSerializer, MeSerializer, RegisterSerializer,
    ReminderSerializer, SubtaskSerializer, TagSerializer, TaskListSerializer, TaskSerializer,
)
from .services import local_day_bounds, local_today, week_start


class AuthThrottle(AnonRateThrottle):
    rate = "20/min"


def tokens_for(user):
    refresh = RefreshToken.for_user(user)
    return {"access": str(refresh.access_token), "refresh": str(refresh)}


# ---------- auth ----------
@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def register(request):
    ser = RegisterSerializer(data=request.data)
    ser.is_valid(raise_exception=True)
    user = ser.save()
    return Response({**tokens_for(user), "user": MeSerializer(user).data}, status=201)


@api_view(["POST"])
def logout(request):
    try:
        RefreshToken(request.data.get("refresh", "")).blacklist()
    except TokenError:
        pass  # already invalid: the goal (no usable session) is met
    return Response(status=204)


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def forgot_password(request):
    email = str(request.data.get("email", "")).strip().lower()
    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if user:
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)
        link = f"{settings.FRONTEND_URL}/reset-password?uid={uid}&token={token}"
        send_mail("Reset your TaskFlow password", f"Reset your password:\n\n{link}\n\nIgnore this if it wasn't you.",
                  settings.DEFAULT_FROM_EMAIL, [user.email])
    # Same response either way so emails can't be enumerated.
    return Response({"detail": "If that email exists, a reset link has been sent."})


@api_view(["POST"])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def reset_password(request):
    from django.contrib.auth import password_validation
    from django.core.exceptions import ValidationError as DjangoValidationError

    try:
        user = User.objects.get(pk=force_str(urlsafe_base64_decode(request.data.get("uid", ""))))
    except (User.DoesNotExist, ValueError, TypeError, OverflowError, Exception):
        user = None
    if not user or not default_token_generator.check_token(user, request.data.get("token", "")):
        return Response({"detail": "This reset link is invalid or has expired."}, status=400)
    try:
        password_validation.validate_password(request.data.get("password", ""), user)
    except DjangoValidationError as e:
        return Response({"password": list(e.messages)}, status=400)
    user.set_password(request.data["password"])
    user.save()
    return Response({"detail": "Password updated."})


class MeView(APIView):
    def get(self, request):
        return Response(MeSerializer(request.user).data)

    def patch(self, request):
        ser = MeSerializer(request.user, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)


@api_view(["POST"])
def change_password(request):
    ser = ChangePasswordSerializer(data=request.data, context={"request": request})
    ser.is_valid(raise_exception=True)
    request.user.set_password(ser.validated_data["new_password"])
    request.user.save()
    return Response(tokens_for(request.user))  # fresh session; old refresh tokens remain until expiry/logout


# ---------- scheduled job (Vercel Cron) ----------
@api_view(["GET", "POST"])
@authentication_classes([])  # the bearer token is the cron secret, not a user JWT
@permission_classes([AllowAny])
@throttle_classes([])
def cron_send_reminders(request):
    """Runs the reminder-email pass. Serverless hosts have no always-on worker, so a cron calls this.
    Disabled (404) unless CRON_SECRET is set, and requires it as a bearer token."""
    import hmac

    from core.management.commands.send_reminders import process_due_reminders

    secret = settings.CRON_SECRET
    if not secret:
        return Response(status=404)
    supplied = request.headers.get("Authorization", "").removeprefix("Bearer ")
    if not hmac.compare_digest(supplied.encode(), secret.encode()):
        return Response({"detail": "Unauthorized."}, status=401)
    return Response({"emails_sent": process_due_reminders()})


# ---------- owner-scoped base ----------
class OwnedViewSet(viewsets.ModelViewSet):
    """Every query is restricted to the requesting user's rows -> other users' ids simply 404."""
    owner_field = "owner"

    def perform_create(self, serializer):
        serializer.save(**{self.owner_field: self.request.user})


class TaskListViewSet(OwnedViewSet):
    serializer_class = TaskListSerializer

    def get_queryset(self):
        return TaskList.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        last = TaskList.objects.filter(owner=self.request.user).count()
        serializer.save(owner=self.request.user, position=last)

    @action(detail=False, methods=["post"])
    def reorder(self, request):
        ids = request.data.get("ids", [])
        owned = {str(l.id): l for l in self.get_queryset()}
        if not isinstance(ids, list) or set(map(str, ids)) != set(owned):
            return Response({"detail": "ids must contain all of your lists."}, status=400)
        with transaction.atomic():
            for pos, i in enumerate(ids):
                TaskList.objects.filter(pk=i, owner=request.user).update(position=pos)
        return Response(TaskListSerializer(self.get_queryset(), many=True).data)


class TagViewSet(OwnedViewSet):
    serializer_class = TagSerializer

    def get_queryset(self):
        return Tag.objects.filter(owner=self.request.user)


class TaskViewSet(OwnedViewSet):
    serializer_class = TaskSerializer

    def get_queryset(self):
        user = self.request.user
        qs = (Task.objects.filter(owner=user)
              .select_related("task_list")
              .prefetch_related("tags", "subtasks", "reminders"))
        p = self.request.query_params
        today = local_today(user)
        view = p.get("view")
        if view == "inbox":
            qs = qs.filter(task_list__isnull=True, completed=False)
        elif view == "today":
            qs = qs.filter(due_date=today, completed=False)
        elif view == "upcoming":
            qs = qs.filter(due_date__gt=today, completed=False)
        elif view == "all":
            qs = qs.filter(completed=False)
        elif view == "completed":
            qs = qs.filter(completed=True).order_by("-completed_at")
        elif view == "overdue":
            qs = qs.filter(due_date__lt=today, completed=False)
        if p.get("list"):
            qs = qs.filter(task_list_id=p["list"])
        if p.get("tag"):
            qs = qs.filter(tags__id=p["tag"])
        if p.get("priority") not in (None, ""):
            qs = qs.filter(priority=p["priority"])
        if p.get("status") == "completed":
            qs = qs.filter(completed=True)
        elif p.get("status") == "incomplete":
            qs = qs.filter(completed=False)
        if p.get("due_from"):
            qs = qs.filter(due_date__gte=p["due_from"])
        if p.get("due_to"):
            qs = qs.filter(due_date__lte=p["due_to"])
        if p.get("q"):
            q = p["q"]
            qs = qs.filter(Q(title__icontains=q) | Q(description__icontains=q)
                           | Q(task_list__name__icontains=q) | Q(tags__name__icontains=q))
        return qs.distinct()

    @action(detail=False, methods=["get"])
    def counts(self, request):
        user = request.user
        today = local_today(user)
        base = Task.objects.filter(owner=user, completed=False)
        lists = base.exclude(task_list=None).values("task_list").annotate(n=Count("id"))
        return Response({
            "inbox": base.filter(task_list__isnull=True).count(),
            "today": base.filter(due_date=today).count(),
            "upcoming": base.filter(due_date__gt=today).count(),
            "all": base.count(),
            "overdue": base.filter(due_date__lt=today).count(),
            "lists": {str(r["task_list"]): r["n"] for r in lists},
        })


class SubtaskViewSet(viewsets.ModelViewSet):
    serializer_class = SubtaskSerializer

    def get_queryset(self):
        return Subtask.objects.filter(task__owner=self.request.user)


# ---------- reminders ----------
class ReminderViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ReminderSerializer

    def get_queryset(self):
        return Reminder.objects.filter(task__owner=self.request.user).select_related("task")

    @action(detail=False, methods=["get"])
    def due(self, request):
        """Reminders that are due and not yet shown in a browser."""
        qs = self.get_queryset().filter(remind_at__lte=timezone.now(), notified_at__isnull=True,
                                        task__completed=False)
        return Response(ReminderSerializer(qs, many=True).data)

    @action(detail=True, methods=["post"])
    def ack(self, request, pk=None):
        """Mark as shown. Atomic update: concurrent tabs can't both claim it (prevents duplicates)."""
        n = Reminder.objects.filter(pk=self.get_object().pk, notified_at__isnull=True).update(
            notified_at=timezone.now())
        return Response({"claimed": bool(n)})

    @action(detail=True, methods=["post"])
    def snooze(self, request, pk=None):
        r = self.get_object()
        minutes = int(request.data.get("minutes", 10))
        if not 1 <= minutes <= 1440:
            return Response({"minutes": "Between 1 and 1440."}, status=400)
        new_time = timezone.now() + timedelta(minutes=minutes)
        Reminder.objects.filter(pk=r.pk).update(remind_at=new_time, notified_at=None, emailed_at=None)
        return Response({"remind_at": new_time})


# ---------- habits ----------
class HabitViewSet(OwnedViewSet):
    serializer_class = HabitSerializer

    def get_queryset(self):
        return Habit.objects.filter(owner=self.request.user).prefetch_related("logs")

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["today"] = local_today(self.request.user)
        return ctx

    @action(detail=True, methods=["post"])
    def toggle(self, request, pk=None):
        habit = self.get_object()
        raw = request.data.get("date")
        try:
            day = date_cls.fromisoformat(raw) if raw else local_today(request.user)
        except ValueError:
            return Response({"date": "Use YYYY-MM-DD."}, status=400)
        if day > local_today(request.user):
            return Response({"date": "Can't check in for a future date."}, status=400)
        deleted, _ = HabitLog.objects.filter(habit=habit, date=day).delete()
        if not deleted:
            HabitLog.objects.get_or_create(habit=habit, date=day)
        habit = self.get_queryset().get(pk=habit.pk)
        return Response(self.get_serializer(habit).data)


# ---------- focus ----------
class FocusViewSet(viewsets.ModelViewSet):
    serializer_class = FocusSessionSerializer
    http_method_names = ["get", "post", "delete", "head", "options"]

    def get_queryset(self):
        return FocusSession.objects.filter(owner=self.request.user)

    def perform_create(self, serializer):
        serializer.save(owner=self.request.user)

    @action(detail=False, methods=["get"])
    def stats(self, request):
        today = local_today(request.user)
        start, end = local_day_bounds(request.user, today)
        focus = self.get_queryset().filter(kind="focus")
        t = focus.filter(completed_at__gte=start, completed_at__lt=end)
        days = []
        for i in range(6, -1, -1):
            d = today - timedelta(days=i)
            s, e = local_day_bounds(request.user, d)
            secs = sum(x.duration_seconds for x in focus.filter(completed_at__gte=s, completed_at__lt=e))
            days.append({"date": d.isoformat(), "minutes": secs // 60})
        return Response({
            "today_sessions": t.count(),
            "today_minutes": sum(x.duration_seconds for x in t) // 60,
            "total_sessions": focus.count(),
            "last_7_days": days,
        })


# ---------- dashboard ----------
@api_view(["GET"])
def dashboard(request):
    user = request.user
    today = local_today(user)
    start, end = local_day_bounds(user, today)
    open_tasks = Task.objects.filter(owner=user, completed=False)
    upcoming = (open_tasks.filter(due_date__gte=today).exclude(due_date=None)
                .select_related("task_list").prefetch_related("tags", "subtasks", "reminders")[:5])
    habits = Habit.objects.filter(owner=user).prefetch_related("logs")
    focus_today = FocusSession.objects.filter(owner=user, kind="focus", completed_at__gte=start, completed_at__lt=end)
    ctx = {"request": request, "today": today}
    return Response({
        "completed_today": Task.objects.filter(owner=user, completed_at__gte=start, completed_at__lt=end).count(),
        "pending": open_tasks.count(),
        "overdue": open_tasks.filter(due_date__lt=today).count(),
        "upcoming": TaskSerializer(upcoming, many=True, context=ctx).data,
        "habits": HabitSerializer(habits, many=True, context=ctx).data,
        "focus_minutes_today": sum(f.duration_seconds for f in focus_today) // 60,
        "focus_sessions_today": focus_today.count(),
    })
