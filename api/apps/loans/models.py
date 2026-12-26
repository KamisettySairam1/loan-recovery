import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.core.models import VersionedRecord, versioned_record_constraints


class Loan(VersionedRecord):
    class Direction(models.TextChoices):
        LENT = "lent", "Money lent"
        BORROWED = "borrowed", "Money borrowed"

    class Status(models.TextChoices):
        ACTIVE = "active", "Active"
        PENDING = "pending", "Pending confirmation"
        SETTLED = "settled", "Settled"
        DISPUTED = "disputed", "Disputed"

    class Frequency(models.TextChoices):
        ONE_TIME = "one_time", "One-time"
        DAILY = "daily", "Daily"
        MONTHLY = "monthly", "Monthly"
        ANNUALLY = "annually", "Annually"

    class Category(models.TextChoices):
        HOME_LOAN = "home_loan", "Home / Mortgage loan"
        CAR_LOAN = "car_loan", "Auto / Car loan"
        PERSONAL_LOAN = "personal_loan", "Personal loan"
        EDUCATION_LOAN = "education_loan", "Education / Student loan"
        BUSINESS_LOAN = "business_loan", "Business loan"
        GOLD_LOAN = "gold_loan", "Gold / Collateral loan"
        CREDIT_CARD_EMI = "credit_card_emi", "Credit card EMI / BNPL"
        INFORMAL_PERSONAL = "informal_personal", "Friend / Family loan"
        OTHER = "other", "Other loan"

    class InterestRateType(models.TextChoices):
        FIXED = "fixed", "Fixed / Standard"
        FLOATING = "floating", "Floating / Variable"
        INTEREST_FREE = "interest_free", "Interest-free (0%)"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="loans",
    )
    reference = models.CharField(max_length=32, editable=False)
    counterparty_name = models.CharField(max_length=120)
    loan_category = models.CharField(
        max_length=32,
        choices=Category.choices,
        default=Category.PERSONAL_LOAN,
    )
    lender_institution = models.CharField(max_length=120, blank=True, default="")
    direction = models.CharField(max_length=10, choices=Direction.choices)
    principal = models.DecimalField(max_digits=14, decimal_places=2)
    outstanding = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    interest_rate_type = models.CharField(
        max_length=16,
        choices=InterestRateType.choices,
        default=InterestRateType.FIXED,
    )
    annual_interest_rate = models.DecimalField(
        max_digits=6, decimal_places=3, null=True, blank=True
    )
    benchmark_name = models.CharField(max_length=64, blank=True, default="")
    rate_spread = models.DecimalField(
        max_digits=5, decimal_places=3, null=True, blank=True
    )
    frequency = models.CharField(
        max_length=16,
        choices=Frequency.choices,
        default=Frequency.MONTHLY,
    )
    has_monthly_repayment = models.BooleanField(default=True)
    tenure_months = models.PositiveIntegerField(null=True, blank=True)
    start_date = models.DateField(null=True, blank=True)
    monthly_emi = models.DecimalField(
        max_digits=14, decimal_places=2, null=True, blank=True
    )
    processing_fee = models.DecimalField(
        max_digits=14, decimal_places=2, default=0
    )
    last_rate_reset_date = models.DateField(null=True, blank=True)
    notes = models.CharField(max_length=400, blank=True, default="")
    due_date = models.DateField()
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.ACTIVE,
    )
    change_reason = models.CharField(max_length=240, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "loan"
        ordering = ["due_date", "created_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(principal__gt=0),
                name="loan_principal_positive",
            ),
            models.CheckConstraint(
                condition=Q(outstanding__gte=0) & Q(outstanding__lte=F("principal")),
                name="loan_outstanding_within_principal",
            ),
            models.UniqueConstraint(
                fields=["reference"],
                condition=Q(version_number=1),
                name="loan_unique_reference_v1",
            ),
            *versioned_record_constraints("loan"),
        ]

    def save(self, *args, **kwargs):
        if not self.reference:
            self.reference = f"LN-{uuid.uuid4().hex[:10].upper()}"
        super().save(*args, **kwargs)


class LoanAuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="loan_audit_events",
    )
    loan = models.ForeignKey(
        Loan,
        on_delete=models.PROTECT,
        related_name="audit_events",
    )
    action = models.CharField(max_length=32)
    previous_state = models.JSONField(blank=True, null=True)
    new_state = models.JSONField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "loan_audit_event"
        ordering = ["created_at"]
