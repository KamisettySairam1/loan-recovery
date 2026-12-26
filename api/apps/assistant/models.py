import uuid

from django.conf import settings
from django.db import models


class AssistantMessage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="assistant_messages",
    )
    prompt_encrypted = models.TextField(editable=False)
    reply_encrypted = models.TextField(editable=False)
    engine = models.CharField(max_length=32, default="dhansetu_live")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "assistant_message"
        ordering = ["created_at"]
        indexes = [
            models.Index(
                fields=["user", "created_at"],
                name="assistant_msg_user_time_idx",
            ),
        ]
