from django.conf import settings
from django.db import models

from apps.core.models import VersionedRecord, versioned_record_constraints


class Reminder(VersionedRecord):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        COMPLETED = "completed", "Completed"

    class RecipientType(models.TextChoices):
        SELF = "self", "For me"
        OTHER = "other", "For someone else"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="reminders",
    )
    title = models.CharField(max_length=120)
    notes = models.CharField(max_length=500, blank=True)
    due_at = models.DateTimeField()
    recipient_type = models.CharField(
        max_length=10,
        choices=RecipientType.choices,
        default=RecipientType.SELF,
    )
    recipient_name = models.CharField(max_length=120, blank=True, default="")
    recipient_email = models.EmailField(blank=True, default="")
    recipient_phone = models.CharField(max_length=32, blank=True, default="")
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.OPEN,
    )
    last_auto_sent_at = models.DateTimeField(null=True, blank=True)
    payment_confirmed = models.BooleanField(default=False)
    payment_confirmed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "reminder"
        ordering = ["status", "due_at"]
        indexes = [models.Index(fields=["user", "status", "due_at"])]
        constraints = versioned_record_constraints("reminder")

