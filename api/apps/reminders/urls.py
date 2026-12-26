from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import AutoReminderTriggerView, ReminderViewSet

app_name = "reminders"

router = DefaultRouter()
router.register("", ReminderViewSet, basename="reminder")

urlpatterns = [
    path("run-auto/", AutoReminderTriggerView.as_view(), name="run-auto"),
    *router.urls,
]
