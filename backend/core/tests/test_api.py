from datetime import date, timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from core.models import Reminder, Task, User
from core.services import current_streak, local_today, next_due_date

pytestmark = pytest.mark.django_db


def make_client(email="a@example.com"):
    c = APIClient()
    r = c.post("/api/auth/register/", {"email": email, "password": "Sup3r-secret-pw"}, format="json")
    assert r.status_code == 201, r.content
    c.credentials(HTTP_AUTHORIZATION=f"Bearer {r.json()['access']}")
    return c


# ---------- auth ----------
def test_register_login_refresh_logout():
    c = make_client()
    r = APIClient().post("/api/auth/login/", {"email": "a@example.com", "password": "Sup3r-secret-pw"}, format="json")
    assert r.status_code == 200
    refresh = r.json()["refresh"]
    r2 = APIClient().post("/api/auth/refresh/", {"refresh": refresh}, format="json")
    assert r2.status_code == 200 and r2.json()["refresh"] != refresh  # rotation
    # old refresh token is blacklisted after rotation
    assert APIClient().post("/api/auth/refresh/", {"refresh": refresh}, format="json").status_code == 401
    assert c.post("/api/auth/logout/", {"refresh": r2.json()["refresh"]}, format="json").status_code == 204


def test_weak_password_and_duplicate_email_rejected():
    c = APIClient()
    assert c.post("/api/auth/register/", {"email": "x@example.com", "password": "123"}, format="json").status_code == 400
    make_client("dup@example.com")
    assert c.post("/api/auth/register/", {"email": "DUP@example.com", "password": "Sup3r-secret-pw"},
                  format="json").status_code == 400


def test_unauthenticated_blocked():
    assert APIClient().get("/api/tasks/").status_code == 401


def test_change_password_needs_current():
    c = make_client()
    bad = c.post("/api/auth/change-password/", {"current_password": "nope", "new_password": "An0ther-good-pw"},
                 format="json")
    assert bad.status_code == 400
    ok = c.post("/api/auth/change-password/", {"current_password": "Sup3r-secret-pw", "new_password": "An0ther-good-pw"},
                format="json")
    assert ok.status_code == 200


def test_password_reset_flow(mailoutbox):
    make_client()
    APIClient().post("/api/auth/forgot-password/", {"email": "a@example.com"}, format="json")
    assert len(mailoutbox) == 1
    link = [l for l in mailoutbox[0].body.splitlines() if "reset-password" in l][0]
    qs = dict(p.split("=") for p in link.split("?")[1].split("&"))
    r = APIClient().post("/api/auth/reset-password/", {**qs, "password": "Brand-new-pw-9"}, format="json")
    assert r.status_code == 200
    assert APIClient().post("/api/auth/login/", {"email": "a@example.com", "password": "Brand-new-pw-9"},
                            format="json").status_code == 200
    # token can't be reused
    assert APIClient().post("/api/auth/reset-password/", {**qs, "password": "Yet-another-pw-1"},
                            format="json").status_code == 400


def test_forgot_password_unknown_email_same_response(mailoutbox):
    r = APIClient().post("/api/auth/forgot-password/", {"email": "ghost@example.com"}, format="json")
    assert r.status_code == 200 and not mailoutbox


# ---------- tasks & smart lists ----------
def test_task_crud_and_smart_lists():
    c = make_client()
    user = User.objects.get(email="a@example.com")
    today = local_today(user)
    c.post("/api/tasks/", {"title": "inbox one"}, format="json")
    c.post("/api/tasks/", {"title": "today", "due_date": today.isoformat(), "priority": 3}, format="json")
    c.post("/api/tasks/", {"title": "later", "due_date": (today + timedelta(days=3)).isoformat()}, format="json")
    lst = c.post("/api/lists/", {"name": "Work"}, format="json").json()
    t = c.post("/api/tasks/", {"title": "in list", "list": lst["id"]}, format="json").json()

    titles = lambda v: sorted(x["title"] for x in c.get(f"/api/tasks/?view={v}").json())
    assert titles("inbox") == ["inbox one", "later", "today"]
    assert titles("today") == ["today"]
    assert titles("upcoming") == ["later"]
    assert len(titles("all")) == 4
    counts = c.get("/api/tasks/counts/").json()
    assert counts["inbox"] == 3 and counts["today"] == 1 and counts["lists"][lst["id"]] == 1

    # complete -> leaves smart lists, appears in completed
    assert c.patch(f"/api/tasks/{t['id']}/", {"completed": True}, format="json").json()["completed"] is True
    assert "in list" not in titles("all") and titles("completed") == ["in list"]
    c.patch(f"/api/tasks/{t['id']}/", {"completed": False}, format="json")
    assert "in list" in titles("all")
    assert c.delete(f"/api/tasks/{t['id']}/").status_code == 204


def test_task_validation():
    c = make_client()
    assert c.post("/api/tasks/", {"title": "  "}, format="json").status_code == 400
    assert c.post("/api/tasks/", {"title": "x", "recurrence": "daily"}, format="json").status_code == 400
    assert c.post("/api/tasks/", {"title": "x", "priority": 9}, format="json").status_code == 400


def test_search_and_filters():
    c = make_client()
    tag = c.post("/api/tags/", {"name": "urgent"}, format="json").json()
    c.post("/api/tasks/", {"title": "Buy milk", "tags": [tag["id"]], "priority": 1}, format="json")
    c.post("/api/tasks/", {"title": "Write report", "description": "quarterly milk numbers"}, format="json")
    assert len(c.get("/api/tasks/?q=milk").json()) == 2
    assert len(c.get("/api/tasks/?q=urgent").json()) == 1  # by tag name
    assert len(c.get(f"/api/tasks/?tag={tag['id']}").json()) == 1
    assert len(c.get("/api/tasks/?priority=1").json()) == 1


def test_subtasks_and_reminder_roundtrip():
    c = make_client()
    t = c.post("/api/tasks/", {"title": "T", "reminder_at": "2030-01-01T09:00:00Z"}, format="json").json()
    assert t["reminder_at"].startswith("2030-01-01T09:00")
    s = c.post("/api/subtasks/", {"task": t["id"], "title": "step"}, format="json")
    assert s.status_code == 201
    got = c.get(f"/api/tasks/{t['id']}/").json()
    assert got["subtasks"][0]["title"] == "step"
    c.patch(f"/api/tasks/{t['id']}/", {"reminder_at": None}, format="json")
    assert c.get(f"/api/tasks/{t['id']}/").json()["reminder_at"] is None


# ---------- permissions ----------
def test_users_cannot_touch_each_others_data():
    a, b = make_client("a@example.com"), make_client("b@example.com")
    t = a.post("/api/tasks/", {"title": "secret"}, format="json").json()
    lst = a.post("/api/lists/", {"name": "private"}, format="json").json()
    assert b.get(f"/api/tasks/{t['id']}/").status_code == 404
    assert b.patch(f"/api/tasks/{t['id']}/", {"title": "hax"}, format="json").status_code == 404
    assert b.delete(f"/api/tasks/{t['id']}/").status_code == 404
    assert b.get("/api/tasks/").json() == []
    # can't attach own task to someone else's list, or add subtasks to their task
    assert b.post("/api/tasks/", {"title": "x", "list": lst["id"]}, format="json").status_code == 400
    assert b.post("/api/subtasks/", {"task": t["id"], "title": "x"}, format="json").status_code == 400
    assert b.get(f"/api/lists/{lst['id']}/").status_code == 404


# ---------- recurrence ----------
def test_recurring_completion_creates_one_next_instance():
    c = make_client()
    d = date(2030, 1, 7)  # Monday
    t = c.post("/api/tasks/", {"title": "Gym", "due_date": d.isoformat(), "recurrence": "weekly",
                               "recurrence_days": [0, 2, 4]}, format="json").json()
    c.patch(f"/api/tasks/{t['id']}/", {"completed": True}, format="json")
    c.patch(f"/api/tasks/{t['id']}/", {"completed": False}, format="json")
    c.patch(f"/api/tasks/{t['id']}/", {"completed": True}, format="json")  # complete again: no duplicate
    nxt = Task.objects.filter(title="Gym", completed=False)
    assert nxt.count() == 1 and nxt[0].due_date == date(2030, 1, 9)  # Wednesday


def test_next_due_dates():
    mk = lambda **k: Task(due_date=k.pop("due"), **k)
    assert next_due_date(mk(due=date(2030, 1, 31), recurrence="daily")) == date(2030, 2, 1)
    assert next_due_date(mk(due=date(2030, 1, 7), recurrence="weekly")) == date(2030, 1, 14)
    assert next_due_date(mk(due=date(2030, 1, 7), recurrence="weekly", recurrence_days=[0, 4])) == date(2030, 1, 11)
    assert next_due_date(mk(due=date(2030, 1, 11), recurrence="weekly", recurrence_days=[0, 4])) == date(2030, 1, 14)
    assert next_due_date(mk(due=date(2030, 12, 31), recurrence="monthly")) == date(2031, 1, 31)
    assert next_due_date(mk(due=date(2030, 1, 31), recurrence="monthly")) == date(2030, 2, 28)
    assert next_due_date(mk(due=date(2030, 1, 1), recurrence="none")) is None


# ---------- habits ----------
def test_streak_logic():
    today = date(2030, 1, 10)
    days = {today - timedelta(days=i) for i in range(3)}
    assert current_streak("daily", 1, days, today) == 3
    assert current_streak("daily", 1, {today - timedelta(days=1), today - timedelta(days=2)}, today) == 2  # today pending
    assert current_streak("daily", 1, {today - timedelta(days=2)}, today) == 0
    # weekly target 2: this week (Mon Jan 7) has 2, previous week has 2, week before only 1
    wk = {date(2030, 1, 7), date(2030, 1, 8), date(2030, 12 - 11, 1), date(2029, 12, 31), date(2029, 12, 25)}
    assert current_streak("weekly", 2, wk, today) == 2


def test_habit_toggle_endpoint():
    c = make_client()
    h = c.post("/api/habits/", {"name": "Read", "frequency": "daily"}, format="json").json()
    r = c.post(f"/api/habits/{h['id']}/toggle/", {}, format="json").json()
    assert r["done_today"] and r["streak"] == 1 and sum(d["done"] for d in r["week"]) == 1
    assert c.post(f"/api/habits/{h['id']}/toggle/", {}, format="json").json()["done_today"] is False
    future = (date.today() + timedelta(days=30)).isoformat()
    assert c.post(f"/api/habits/{h['id']}/toggle/", {"date": future}, format="json").status_code == 400
    b = make_client("b@example.com")
    assert b.post(f"/api/habits/{h['id']}/toggle/", {}, format="json").status_code == 404


# ---------- focus ----------
def test_focus_sessions_and_stats():
    c = make_client()
    t = c.post("/api/tasks/", {"title": "deep work"}, format="json").json()
    now = timezone.now().isoformat()
    r = c.post("/api/focus/", {"task": t["id"], "kind": "focus", "duration_seconds": 1500, "completed_at": now},
               format="json")
    assert r.status_code == 201
    assert c.post("/api/focus/", {"kind": "focus", "duration_seconds": 0, "completed_at": now},
                  format="json").status_code == 400
    s = c.get("/api/focus/stats/").json()
    assert s["today_sessions"] == 1 and s["today_minutes"] == 25
    assert c.get("/api/dashboard/").json()["focus_minutes_today"] == 25


# ---------- reminders ----------
def test_reminder_due_ack_and_email_once(mailoutbox):
    from core.management.commands.send_reminders import process_due_reminders

    c = make_client()
    c.patch("/api/me/", {"profile": {"email_reminders": True}}, format="json")
    past = (timezone.now() - timedelta(minutes=1)).isoformat()
    t = c.post("/api/tasks/", {"title": "Call mum", "reminder_at": past}, format="json").json()
    due = c.get("/api/reminders/due/").json()
    assert len(due) == 1 and due[0]["task_title"] == "Call mum"
    rid = due[0]["id"]
    assert c.post(f"/api/reminders/{rid}/ack/").json()["claimed"] is True
    assert c.post(f"/api/reminders/{rid}/ack/").json()["claimed"] is False  # no duplicate delivery
    assert c.get("/api/reminders/due/").json() == []
    assert process_due_reminders() == 1 and process_due_reminders() == 0  # emailed exactly once
    assert len(mailoutbox) == 1
    # snooze makes it pending again
    assert c.post(f"/api/reminders/{rid}/snooze/", {"minutes": 10}, format="json").status_code == 200
    assert Reminder.objects.get(pk=rid).notified_at is None


# ---------- scheduled job ----------
def test_cron_endpoint_requires_secret(settings):
    c = APIClient()
    settings.CRON_SECRET = ""
    assert c.get("/api/cron/send-reminders/").status_code == 404  # disabled until configured
    settings.CRON_SECRET = "s3cret-value"
    assert c.get("/api/cron/send-reminders/").status_code == 401
    assert c.get("/api/cron/send-reminders/", HTTP_AUTHORIZATION="Bearer wrong").status_code == 401
    ok = c.get("/api/cron/send-reminders/", HTTP_AUTHORIZATION="Bearer s3cret-value")
    assert ok.status_code == 200 and ok.json() == {"emails_sent": 0}
