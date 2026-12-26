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
        completed_reminder = Reminder.objects.get(id=completed.json()["id"])
        original_reminder = Reminder.objects.get(id=reminder_id)
        self.assertNotEqual(completed_reminder.id, original_reminder.id)
        self.assertEqual(
            completed_reminder.record_id,
            original_reminder.record_id,
        )
        self.assertEqual(completed_reminder.version_number, 2)
        self.assertEqual(completed_reminder.status, Reminder.Status.COMPLETED)
        self.assertTrue(original_reminder.is_active)
        self.assertFalse(original_reminder.is_current)
        self.assertFalse(original_reminder.is_deleted)
        self.assertEqual(original_reminder.status, Reminder.Status.OPEN)

    def test_disabled_reminders_can_be_filtered_and_delete_is_soft(self):
        reminder = Reminder.objects.create(
            user=self.user,
            title="Review budget",
            due_at=timezone.now() + timedelta(days=1),
        )
        disabled = self.client.patch(
            reverse("reminders:reminder-detail", args=[reminder.id]),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(disabled.status_code, 200)
        self.assertEqual(
            self.client.get(
                reverse("reminders:reminder-list"),
                {"is_active": "false"},
            ).json()["count"],
            1,
        )

        deleted = self.client.delete(
            reverse("reminders:reminder-detail", args=[reminder.id])
        )

        self.assertEqual(deleted.status_code, 204)
        reminder.refresh_from_db()
        self.assertTrue(reminder.is_deleted)
        self.assertFalse(reminder.is_active)
        self.assertFalse(reminder.is_current)
