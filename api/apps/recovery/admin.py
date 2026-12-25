from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import (
    RecoveryAgentProfile,
    RecoveryAgreement,
    RecoveryAuditEvent,
    RecoveryRequest,
)


@admin.register(RecoveryAgentProfile)
class RecoveryAgentProfileAdmin(admin.ModelAdmin):
    list_display = ["display_id", "user", "service_regions", "default_commission_percent", "is_verified", "completed_cases"]
    list_filter = ["is_available", "is_verified"]


@admin.register(RecoveryRequest)
class RecoveryRequestAdmin(admin.ModelAdmin):
    list_display = ["display_id", "requester", "title", "amount_due", "commission_percent", "status"]
    list_filter = ["status"]


@admin.register(RecoveryAgreement)
class RecoveryAgreementAdmin(admin.ModelAdmin):
    list_display = ["display_id", "request", "requester", "agent", "status", "updated_at"]
    exclude = ["pitch_encrypted", "terms_encrypted", "status_note_encrypted"]


@admin.register(RecoveryAuditEvent)
class RecoveryAuditEventAdmin(ReadOnlyAuditAdmin):
    list_display = ["request", "agreement", "actor", "action", "created_at"]
