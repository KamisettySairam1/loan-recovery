from django.contrib import admin

from .models import ChatMessage, ChatThread


@admin.register(ChatThread)
class ChatThreadAdmin(admin.ModelAdmin):
    list_display = ["display_id", "participant_one", "participant_two", "context_label", "updated_at"]


@admin.register(ChatMessage)
class ChatMessageAdmin(admin.ModelAdmin):
    list_display = ["display_id", "thread", "sender", "created_at", "read_at"]
    exclude = ["body_encrypted"]
