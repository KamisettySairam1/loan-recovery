from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import CommunicationLog


@admin.register(CommunicationLog)
class CommunicationLogAdmin(ReadOnlyAuditAdmin):
    list_display = ["id", "user", "channel", "recipient_masked", "status", "provider", "created_at"]
    list_filter = ["channel", "status", "provider"]
    exclude = ["recipient_encrypted", "message_encrypted"]
