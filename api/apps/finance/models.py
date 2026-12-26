import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.models import VersionedRecord, versioned_record_constraints


class FinanceAccount(VersionedRecord):
    class AccountType(models.TextChoices):
        CASH = "cash", "Cash"
        BANK = "bank", "Bank"
        SAVINGS = "savings", "Savings"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="finance_accounts",
    )
    name = models.CharField(max_length=80)
    account_type = models.CharField(
        max_length=32,
        default=AccountType.OTHER,
    )
    balance = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    currency = models.CharField(max_length=3, default="INR")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "finance_account"
        ordering = ["name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(balance__gte=0),
                name="finance_account_balance_nonnegative",
            ),
            *versioned_record_constraints("finance_account"),
        ]


class FinanceTransaction(VersionedRecord):
    class Kind(models.TextChoices):
        INCOME = "income", "Income"
        EXPENSE = "expense", "Expense"
        TRANSFER = "transfer", "Transfer"
        LENT = "lent", "Money lent"
        BORROWED = "borrowed", "Money borrowed"
        REPAYMENT = "repayment", "Repayment"
        SAVINGS = "savings", "Savings"

    class ApprovalStatus(models.TextChoices):
        NOT_REQUIRED = "not_required", "Not required"
        PENDING = "pending_approval", "Pending approval"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    class Frequency(models.TextChoices):
        ONE_TIME = "one_time", "One-time"
        DAILY = "daily", "Daily"
        MONTHLY = "monthly", "Monthly"
        ANNUALLY = "annually", "Annually"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", db_index=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="finance_transactions",
    )
    counterparty_user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="counterparty_transactions",
        null=True,
        blank=True,
    )
    approval_status = models.CharField(
        max_length=20,
        choices=ApprovalStatus.choices,
        default=ApprovalStatus.NOT_REQUIRED,
    )
    initiator_note_encrypted = models.TextField(blank=True, default="", editable=False)
    decision_comment_encrypted = models.TextField(blank=True, default="", editable=False)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="decided_transactions",
        null=True,
        blank=True,
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    kind = models.CharField(max_length=16, choices=Kind.choices)
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    category = models.CharField(max_length=64)
    description = models.CharField(max_length=240)
    frequency = models.CharField(
        max_length=16,
        choices=Frequency.choices,
        default=Frequency.ONE_TIME,
    )
    change_reason = models.CharField(max_length=240, blank=True, default="")
    receipt_image_encrypted = models.TextField(blank=True, default="", editable=False)
    receipt_mime = models.CharField(max_length=40, blank=True, default="")
    receipt_filename = models.CharField(max_length=160, blank=True, default="")
    transaction_date = models.DateField()
    idempotency_key = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "finance_transaction"
        ordering = ["-transaction_date", "-created_at"]
        indexes = [
            models.Index(
                fields=["user", "transaction_date"],
                name="finance_tx_user_date_idx",
            ),
            models.Index(
                fields=["counterparty_user", "approval_status"],
                name="finance_tx_counterparty_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount__gt=0),
                name="finance_transaction_amount_positive",
            ),
            models.CheckConstraint(
                condition=(
                    Q(approval_status="not_required")
                    | (
                        Q(counterparty_user__isnull=False)
                        & ~Q(counterparty_user=models.F("user"))
                    )
                ),
                name="finance_tx_counterparty_required",
            ),
            models.UniqueConstraint(
                fields=["user", "idempotency_key"],
                condition=~models.Q(idempotency_key="") & Q(is_current=True),
                name="finance_unique_user_idempotency_key",
            ),
            *versioned_record_constraints("finance_transaction"),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None and self.version_number == 1 and not self.display_id:
            from apps.core.identifiers import next_seq_and_display_id
            self.seq_id, self.display_id = next_seq_and_display_id(
                FinanceTransaction, "TX", pad=6
            )
        super().save(*args, **kwargs)


class TransactionApprovalEvent(models.Model):
    class Action(models.TextChoices):
        PROPOSED = "proposed", "Proposed"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"
        COMMENTED = "commented", "Commented"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    transaction = models.ForeignKey(
        FinanceTransaction,
        on_delete=models.PROTECT,
        related_name="approval_events",
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="transaction_approval_events",
    )
    action = models.CharField(max_length=20, choices=Action.choices)
    comment_encrypted = models.TextField(blank=True, default="", editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "finance_tx_approval_event"
        ordering = ["created_at"]


class FinancialAsset(VersionedRecord):
    class AssetType(models.TextChoices):
        CASH = "cash", "Cash"
        BANK = "bank", "Bank"
        FIXED_DEPOSIT = "fixed_deposit", "Fixed deposit"
        STOCKS = "stocks", "Stocks"
        MUTUAL_FUNDS = "mutual_funds", "Mutual funds"
        GOLD = "gold", "Gold"
        PROPERTY = "property", "Property"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="financial_assets",
    )
    name = models.CharField(max_length=100)
    asset_type = models.CharField(max_length=40, default=AssetType.OTHER)
    value = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    as_of_date = models.DateField()
    description = models.CharField(max_length=240, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "finance_asset"
        ordering = ["name", "-as_of_date"]
        constraints = [
            models.CheckConstraint(
                condition=Q(value__gt=0),
                name="financial_asset_value_positive",
            ),
            *versioned_record_constraints("finance_asset"),
        ]


class FinancialLiability(VersionedRecord):
    class LiabilityType(models.TextChoices):
        HOME_LOAN = "home_loan", "Home loan"
        PERSONAL_LOAN = "personal_loan", "Personal loan"
        CREDIT_CARD = "credit_card", "Credit card"
        BORROWED = "borrowed", "Borrowed money"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="financial_liabilities",
    )
    name = models.CharField(max_length=100)
    liability_type = models.CharField(max_length=40, default=LiabilityType.OTHER)
    outstanding_amount = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    due_date = models.DateField(blank=True, null=True)
    description = models.CharField(max_length=240, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "finance_liability"
        ordering = ["due_date", "name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(outstanding_amount__gt=0),
                name="financial_liability_amount_positive",
            ),
            *versioned_record_constraints("finance_liability"),
        ]


class MonthlyBudget(VersionedRecord):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="monthly_budgets",
    )
    month = models.DateField()
    category = models.CharField(max_length=64)
    limit_amount = models.DecimalField(max_digits=14, decimal_places=2)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "finance_monthly_budget"
        ordering = ["-month", "category", "id"]
        indexes = [
            models.Index(
                fields=["user", "month"],
                name="finance_budget_user_month_idx",
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["user", "month", "category"],
                condition=Q(is_deleted=False, is_current=True),
                name="finance_unique_active_budget",
            ),
            models.CheckConstraint(
                condition=Q(limit_amount__gt=0),
                name="monthly_budget_limit_positive",
            ),
            models.CheckConstraint(
                condition=Q(month__day=1),
                name="monthly_budget_month_first_day",
            ),
            *versioned_record_constraints("finance_monthly_budget"),
        ]


class FinancialGoal(VersionedRecord):
    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        PAUSED = "paused", "Paused"
        COMPLETED = "completed", "Completed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="financial_goals",
    )
    name = models.CharField(max_length=100)
    target_amount = models.DecimalField(max_digits=14, decimal_places=2)
    current_amount = models.DecimalField(max_digits=14, decimal_places=2, default=0)
    currency = models.CharField(max_length=3, default="INR")
    target_date = models.DateField(blank=True, null=True)
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.ACTIVE,
    )
    description = models.CharField(max_length=240, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "finance_goal"
        ordering = ["target_date", "name"]
        constraints = [
            models.CheckConstraint(
                condition=Q(target_amount__gt=0),
                name="financial_goal_target_positive",
            ),
            models.CheckConstraint(
                condition=Q(current_amount__gte=0),
                name="financial_goal_current_nonnegative",
            ),
            models.CheckConstraint(
                condition=Q(current_amount__lte=models.F("target_amount")),
                name="financial_goal_current_lte_target",
            ),
            *versioned_record_constraints("finance_goal"),
        ]


class FinancialAuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="finance_audit_events",
    )
    transaction = models.ForeignKey(
        FinanceTransaction,
        blank=True,
        null=True,
        on_delete=models.PROTECT,
        related_name="audit_events",
    )
    entity_type = models.CharField(max_length=32, blank=True)
    entity_id = models.UUIDField(blank=True, null=True)
    action = models.CharField(max_length=32)
    previous_state = models.JSONField(blank=True, null=True)
    new_state = models.JSONField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "finance_audit_event"
        ordering = ["created_at"]
        constraints = [
            models.CheckConstraint(
                condition=(
                    Q(transaction__isnull=False)
                    | (
                        Q(transaction__isnull=True)
                        & Q(entity_type__gt="")
                        & Q(entity_id__isnull=False)
                    )
                ),
                name="finance_audit_target_required",
            ),
        ]
