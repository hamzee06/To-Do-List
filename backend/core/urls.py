from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from . import views

router = DefaultRouter()
router.register("lists", views.TaskListViewSet, basename="list")
router.register("tags", views.TagViewSet, basename="tag")
router.register("tasks", views.TaskViewSet, basename="task")
router.register("subtasks", views.SubtaskViewSet, basename="subtask")
router.register("reminders", views.ReminderViewSet, basename="reminder")
router.register("habits", views.HabitViewSet, basename="habit")
router.register("focus", views.FocusViewSet, basename="focus")


class ThrottledLogin(TokenObtainPairView):
    throttle_classes = [views.AuthThrottle]


urlpatterns = [
    path("auth/register/", views.register),
    path("auth/login/", ThrottledLogin.as_view()),
    path("auth/refresh/", TokenRefreshView.as_view()),
    path("auth/logout/", views.logout),
    path("auth/forgot-password/", views.forgot_password),
    path("auth/reset-password/", views.reset_password),
    path("auth/change-password/", views.change_password),
    path("me/", views.MeView.as_view()),
    path("dashboard/", views.dashboard),
    path("cron/send-reminders/", views.cron_send_reminders),
    path("", include(router.urls)),
]
