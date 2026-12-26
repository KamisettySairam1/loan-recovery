import uuid

from django.conf import settings
from django.db import models


class CommunicationLog(models.Model):
    class Channel(models.TextChoices):
        EMAIL = "email", "Email"
        WHATSAPP = "whatsapp", "WhatsApp"

    class Status(models.TextChoices):
        SENT = "sent", "Sent"
        LOGGED_LOCAL = "logged_local", "Logged locally"
        LINK_GENERATED = "link_generated", "WhatsApp link ready"
        FAILED = "failed", "Failed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="communication_logs",
    )
    channel = models.CharField(max_length=16, choices=Channel.choices)
    recipient_encrypted = models.TextField(editable=False)
    recipient_masked = models.CharField(max_length=120)
    subject = models.CharField(max_length=200, blank=True, default="")
    message_encrypted = models.TextField(editable=False)
    entity_type = models.CharField(max_length=32, default="general")
    entity_id = models.CharField(max_length=64, blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices)
    provider = models.CharField(max_length=32)
    error_message = models.CharField(max_length=300, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "communication_log"
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["user", "channel", "created_at"],
                name="comm_log_user_channel_idx",
            ),
        ]
