from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import FinanceAccount, FinanceTransaction, FinancialAuditEvent


@admin.register(FinanceAccount)
class FinanceAccountAdmin(admin.ModelAdmin):
    list_display = ["name", "user", "account_type", "balance", "currency"]
    list_filter = ["account_type", "currency"]
    search_fields = ["name", "user__username"]


@admin.register(FinanceTransaction)
class FinanceTransactionAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "kind", "amount", "currency", "transaction_date"]
    list_filter = ["kind", "currency", "transaction_date"]
    search_fields = ["description", "category", "idempotency_key"]


@admin.register(FinancialAuditEvent)
class FinancialAuditEventAdmin(ReadOnlyAuditAdmin):
    list_display = ["id", "user", "transaction", "action", "created_at"]
    list_filter = ["action", "created_at"]
