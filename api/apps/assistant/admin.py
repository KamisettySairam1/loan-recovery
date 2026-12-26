from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import AssistantMessage


@admin.register(AssistantMessage)
class AssistantMessageAdmin(ReadOnlyAuditAdmin):
    list_display = ["id", "user", "engine", "created_at"]
    list_filter = ["engine", "created_at"]
    exclude = ["prompt_encrypted", "reply_encrypted"]
