import uuid

from django.conf import settings
from django.db import models

from apps.core.identifiers import next_seq_and_display_id


class Notification(models.Model):
    class Kind(models.TextChoices):
        APPROVAL = "approval", "Approval"
        POST_REACTION = "post_reaction", "Post reaction"
        REMINDER = "reminder", "Reminder"
        RECOVERY = "recovery", "Recovery agent"
        MESSAGE = "message", "Message"
        REPORT = "report", "Report / Complaint"
        KYC = "kyc", "Verification"
        SYSTEM = "system", "System"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    kind = models.CharField(max_length=24, choices=Kind.choices, default=Kind.SYSTEM)
    title = models.CharField(max_length=160)
    message = models.CharField(max_length=500, blank=True, default="")
    action_path = models.CharField(max_length=200, blank=True, default="")
    entity_type = models.CharField(max_length=40, blank=True, default="")
    entity_display_id = models.CharField(max_length=32, blank=True, default="")
    is_read = models.BooleanField(default=False)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "notification"
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["user", "is_read", "created_at"],
                name="notification_user_read_idx",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None:
            self.seq_id, self.display_id = next_seq_and_display_id(
                Notification, "NT", pad=6
            )
        super().save(*args, **kwargs)
