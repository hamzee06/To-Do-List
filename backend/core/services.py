"""Business logic kept out of views: recurrence, completion, habit streaks."""
import calendar
from datetime import date, datetime, timedelta, timezone as dt_timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from django.db import IntegrityError, transaction
from django.utils import timezone

from .models import Reminder, Subtask, Task, TaskTag


# ---------- time helpers ----------
def user_zone(user):
    try:
        return ZoneInfo(user.profile.timezone)
    except (ZoneInfoNotFoundError, ValueError, AttributeError):
        return ZoneInfo("UTC")


def local_today(user):
    return datetime.now(user_zone(user)).date()


def local_day_bounds(user, day):
    """UTC [start, end) datetimes for a local calendar day."""
    tz = user_zone(user)
    start = datetime(day.year, day.month, day.day, tzinfo=tz)
    end = start + timedelta(days=1)
    return start.astimezone(dt_timezone.utc), end.astimezone(dt_timezone.utc)


# ---------- recurrence ----------
def next_due_date(task):
    """Next occurrence strictly after task.due_date, or None if not recurring."""
    d = task.due_date
    if not d or task.recurrence == "none":
        return None
    if task.recurrence == "daily":
        return d + timedelta(days=1)
    if task.recurrence == "weekly":
        days = sorted({int(x) for x in task.recurrence_days if 0 <= int(x) <= 6})
        if not days:
            return d + timedelta(days=7)
        for offset in range(1, 8):
            if (d + timedelta(days=offset)).weekday() in days:
                return d + timedelta(days=offset)
    if task.recurrence == "monthly":
        anchor = (task.recurrence_source or task).due_date.day
        year = d.year + (d.month // 12)
        month = d.month % 12 + 1
        return date(year, month, min(anchor, calendar.monthrange(year, month)[1]))
    return None


@transaction.atomic
def set_completed(task, completed):
    """Complete/uncomplete a task; completing a recurring task spawns the next instance once."""
    task = Task.objects.select_for_update().get(pk=task.pk)
    if task.completed == completed:
        return task, None
    task.completed = completed
    task.completed_at = timezone.now() if completed else None
    task.save(update_fields=["completed", "completed_at", "updated_at"])
    spawned = spawn_next_instance(task) if completed else None
    return task, spawned


def spawn_next_instance(task):
    nxt = next_due_date(task)
    if not nxt:
        return None
    source = task.recurrence_source or task
    try:
        with transaction.atomic():
            new, created = Task.objects.get_or_create(
                recurrence_source=source,
                due_date=nxt,
                defaults=dict(
                    owner=task.owner,
                    task_list=task.task_list,
                    title=task.title,
                    description=task.description,
                    priority=task.priority,
                    due_time=task.due_time,
                    recurrence=task.recurrence,
                    recurrence_days=task.recurrence_days,
                ),
            )
    except IntegrityError:  # lost a race with a concurrent request; the instance exists
        return Task.objects.filter(recurrence_source=source, due_date=nxt).first()
    if created:
        TaskTag.objects.bulk_create([TaskTag(task=new, tag_id=t) for t in task.tags.values_list("id", flat=True)])
        Subtask.objects.bulk_create(
            [Subtask(task=new, title=s.title, position=s.position) for s in task.subtasks.all()]
        )
        shift = nxt - task.due_date
        Reminder.objects.bulk_create(
            [Reminder(task=new, remind_at=r.remind_at + shift) for r in task.reminders.all()],
            ignore_conflicts=True,
        )
    return new


# ---------- habits ----------
def week_start(d):
    return d - timedelta(days=d.weekday())


def current_streak(frequency, weekly_target, dates, today):
    """Daily: consecutive days ending today (or yesterday if today isn't logged yet).
    Weekly: consecutive weeks meeting the target (the in-progress week never breaks the streak)."""
    dates = set(dates)
    if frequency == "daily":
        cursor = today if today in dates else today - timedelta(days=1)
        n = 0
        while cursor in dates:
            n += 1
            cursor -= timedelta(days=1)
        return n
    counts = {}
    for d in dates:
        counts[week_start(d)] = counts.get(week_start(d), 0) + 1
    ws = week_start(today)
    n = 0
    if counts.get(ws, 0) >= weekly_target:
        n += 1
    ws -= timedelta(days=7)
    while counts.get(ws, 0) >= weekly_target:
        n += 1
        ws -= timedelta(days=7)
    return n
