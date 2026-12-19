from django.contrib import admin

from .models import FinanceTransaction, FinancialAuditEvent


@admin.register(FinanceTransaction)
class FinanceTransactionAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "kind", "amount", "currency", "transaction_date"]
    list_filter = ["kind", "currency", "transaction_date"]
    search_fields = ["description", "category", "idempotency_key"]


@admin.register(FinancialAuditEvent)
class FinancialAuditEventAdmin(admin.ModelAdmin):
    list_display = ["id", "user", "transaction", "action", "created_at"]
    list_filter = ["action", "created_at"]
