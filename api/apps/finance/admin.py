from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialGoal,
    FinancialLiability,
    FinancialAuditEvent,
    MonthlyBudget,
    TransactionApprovalEvent,
)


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


@admin.register(FinancialAsset)
class FinancialAssetAdmin(admin.ModelAdmin):
    list_display = ["name", "user", "asset_type", "value", "as_of_date"]
    list_filter = ["asset_type", "currency"]
    search_fields = ["name", "user__username"]


@admin.register(FinancialLiability)
class FinancialLiabilityAdmin(admin.ModelAdmin):
    list_display = [
        "name",
        "user",
        "liability_type",
        "outstanding_amount",
        "due_date",
    ]
    list_filter = ["liability_type", "currency"]
    search_fields = ["name", "user__username"]


@admin.register(MonthlyBudget)
class MonthlyBudgetAdmin(admin.ModelAdmin):
    list_display = ["user", "month", "category", "limit_amount"]
    list_filter = ["month", "category"]
    search_fields = ["category", "user__username"]


@admin.register(FinancialGoal)
class FinancialGoalAdmin(admin.ModelAdmin):
    list_display = ["name", "user", "target_amount", "current_amount", "status"]
    list_filter = ["status", "currency"]
    search_fields = ["name", "user__username"]


@admin.register(FinancialAuditEvent)
class FinancialAuditEventAdmin(ReadOnlyAuditAdmin):
    list_display = ["id", "user", "transaction", "entity_type", "action", "created_at"]
    list_filter = ["action", "created_at"]


@admin.register(TransactionApprovalEvent)
class TransactionApprovalEventAdmin(ReadOnlyAuditAdmin):
    list_display = ["id", "transaction", "actor", "action", "created_at"]
    list_filter = ["action", "created_at"]
