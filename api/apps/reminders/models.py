from django.conf import settings
from django.db import models

from apps.core.models import VersionedRecord, versioned_record_constraints


class Reminder(VersionedRecord):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        COMPLETED = "completed", "Completed"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reminders",
    )
    title = models.CharField(max_length=120)
    notes = models.CharField(max_length=500, blank=True)
    due_at = models.DateTimeField()
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.OPEN,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "reminder"
        ordering = ["status", "due_at"]
        indexes = [models.Index(fields=["user", "status", "due_at"])]
        constraints = versioned_record_constraints("reminder")

