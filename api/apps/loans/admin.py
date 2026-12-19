from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import Loan, LoanAuditEvent


@admin.register(Loan)
class LoanAdmin(admin.ModelAdmin):
    list_display = [
        "reference",
        "user",
        "counterparty_name",
        "direction",
        "principal",
        "outstanding",
        "due_date",
        "status",
    ]
    list_filter = ["direction", "status", "due_date"]
    search_fields = ["reference", "counterparty_name"]


@admin.register(LoanAuditEvent)
class LoanAuditEventAdmin(ReadOnlyAuditAdmin):
    list_display = ["loan", "user", "action", "created_at"]
    list_filter = ["action", "created_at"]
