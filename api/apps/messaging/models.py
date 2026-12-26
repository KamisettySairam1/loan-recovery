import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.core.identifiers import next_seq_and_display_id


class ChatThread(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", unique=True)
    participant_one = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="chat_threads_as_one",
    )
    participant_two = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="chat_threads_as_two",
    )
    context_label = models.CharField(max_length=120, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "chat_thread"
        ordering = ["-updated_at"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(participant_one=F("participant_two")),
                name="chat_thread_distinct_users",
            ),
            models.UniqueConstraint(
                fields=["participant_one", "participant_two"],
                name="chat_thread_unique_pair",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None:
            self.seq_id, self.display_id = next_seq_and_display_id(
                ChatThread, "TH", pad=5
            )
        super().save(*args, **kwargs)


class ChatMessage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", unique=True)
    thread = models.ForeignKey(
        ChatThread,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="sent_chat_messages",
    )
    body_encrypted = models.TextField(editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "chat_message"
        ordering = ["created_at"]
        indexes = [
            models.Index(
                fields=["thread", "created_at"],
                name="chat_msg_thread_time_idx",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None:
            self.seq_id, self.display_id = next_seq_and_display_id(
                ChatMessage, "MSG", pad=6
            )
        super().save(*args, **kwargs)
