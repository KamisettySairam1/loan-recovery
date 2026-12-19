from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from .models import Reminder


class ReminderApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="reminder-owner",
            password="Secure-test-123",
        )
        self.other_user = get_user_model().objects.create_user(
            username="reminder-other",
            password="Secure-test-123",
        )
        self.client.force_login(self.user)

    def test_reminders_are_scoped_to_the_current_user(self):
        Reminder.objects.create(
            user=self.user,
            title="Pay utility bill",
            due_at=timezone.now() + timedelta(days=1),
        )
        Reminder.objects.create(
            user=self.other_user,
            title="Private reminder",
            due_at=timezone.now() + timedelta(days=2),
        )

        response = self.client.get(reverse("reminders:reminder-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 1)

    def test_can_create_and_complete_a_reminder(self):
        due_at = (timezone.now() + timedelta(days=1)).isoformat()
        created = self.client.post(
            reverse("reminders:reminder-list"),
            {
                "title": "Review monthly spending",
                "notes": "Check the latest report",
                "due_at": due_at,
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        reminder_id = created.json()["id"]

        completed = self.client.patch(
            reverse("reminders:reminder-detail", args=[reminder_id]),
            {"status": Reminder.Status.COMPLETED},
            format="json",
        )

        self.assertEqual(completed.status_code, 200)
        self.assertEqual(completed.json()["status"], Reminder.Status.COMPLETED)
