from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from . import models

admin.site.register(models.User, UserAdmin)
for m in (models.UserProfile, models.TaskList, models.Tag, models.Task, models.Subtask,
          models.Reminder, models.Habit, models.HabitLog, models.FocusSession):
    admin.site.register(m)
