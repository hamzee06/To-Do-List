"""Background reminder worker. Runs independently of any browser tab.

    python manage.py send_reminders          # one pass (use with Task Scheduler / cron every minute)
    python manage.py send_reminders --loop   # keep running, polling every 30s

Each reminder is claimed with an atomic UPDATE (emailed_at IS NULL -> now), so running several
workers at once can never send the same email twice.
"""
import logging
import time

from django.conf import settings
from django.core.mail import send_mail
from django.core.management.base import BaseCommand
from django.utils import timezone

from core.models import Reminder

log = logging.getLogger(__name__)


def process_due_reminders():
    sent = 0
    due = (Reminder.objects.filter(remind_at__lte=timezone.now(), emailed_at__isnull=True, task__completed=False)
           .select_related("task__owner__profile"))
    for r in due:
        claimed = Reminder.objects.filter(pk=r.pk, emailed_at__isnull=True).update(emailed_at=timezone.now())
        if not claimed:
            continue
        profile = r.task.owner.profile
        if not profile.email_reminders:
            continue
        try:
            send_mail(f"Reminder: {r.task.title}", f"Your task \"{r.task.title}\" is due.",
                      settings.DEFAULT_FROM_EMAIL, [r.task.owner.email])
            sent += 1
        except Exception:  # release the claim so the next pass retries
            log.exception("Reminder email failed for %s", r.pk)
            Reminder.objects.filter(pk=r.pk).update(emailed_at=None)
    return sent


class Command(BaseCommand):
    help = "Send due reminder emails."

    def add_arguments(self, parser):
        parser.add_argument("--loop", action="store_true")
        parser.add_argument("--interval", type=int, default=30)

    def handle(self, *args, **opts):
        while True:
            n = process_due_reminders()
            if n:
                self.stdout.write(f"Sent {n} reminder email(s)")
            if not opts["loop"]:
                break
            time.sleep(opts["interval"])
