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

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="loans",
    )
    reference = models.CharField(max_length=32, editable=False)
    counterparty_name = models.CharField(max_length=120)
    direction = models.CharField(max_length=10, choices=Direction.choices)
    principal = models.DecimalField(max_digits=14, decimal_places=2)
    outstanding = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    due_date = models.DateField()
    status = models.CharField(
        max_length=12,
        choices=Status.choices,
        default=Status.ACTIVE,
    )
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
