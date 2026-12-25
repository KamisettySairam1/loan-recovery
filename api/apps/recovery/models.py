import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.core.identifiers import next_seq_and_display_id


class RecoveryAgentProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", unique=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="recovery_agent_profile",
    )
    headline = models.CharField(max_length=140, blank=True, default="")
    service_regions = models.CharField(max_length=200, blank=True, default="")
    experience_years = models.PositiveSmallIntegerField(default=0)
    default_commission_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        default=2.50,
    )
    bio = models.TextField(blank=True, default="")
    is_available = models.BooleanField(default=True)
    is_verified = models.BooleanField(default=False)
    completed_cases = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "recovery_agent_profile"
        constraints = [
            models.CheckConstraint(
                condition=Q(default_commission_percent__gte=0)
                & Q(default_commission_percent__lte=50),
                name="recovery_agent_comm_range",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None:
            self.seq_id, self.display_id = next_seq_and_display_id(
                RecoveryAgentProfile, "RA", pad=5
            )
        super().save(*args, **kwargs)


class RecoveryRequest(models.Model):
    class Status(models.TextChoices):
        OPEN = "open", "Open"
        AGENT_ASSIGNED = "agent_assigned", "Agent assigned"
        IN_PROGRESS = "in_progress", "In progress"
        RECOVERED = "recovered", "Recovered"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", unique=True)
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recovery_requests",
    )
    loan = models.ForeignKey(
        "loans.Loan",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="recovery_requests",
    )
    title = models.CharField(max_length=140)
    borrower_name_masked = models.CharField(max_length=120, blank=True, default="")
    amount_due = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    commission_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
    )
    fixed_fee_amount = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        null=True,
        blank=True,
    )
    region = models.CharField(max_length=120, blank=True, default="")
    description = models.TextField()
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.OPEN,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "recovery_request"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"], name="recovery_req_status_idx"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount_due__gt=0),
                name="recovery_req_amount_pos",
            ),
            models.CheckConstraint(
                condition=Q(commission_percent__isnull=True)
                | (Q(commission_percent__gte=0) & Q(commission_percent__lte=50)),
                name="recovery_req_comm_range",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None:
            self.seq_id, self.display_id = next_seq_and_display_id(
                RecoveryRequest, "RR", pad=5
            )
        super().save(*args, **kwargs)


class RecoveryAgreement(models.Model):
    class Status(models.TextChoices):
        PROPOSED = "proposed", "Applied / Proposed"
        ACCEPTED = "accepted", "Agreement active"
        IN_PROGRESS = "in_progress", "In progress"
        RECOVERED = "recovered", "Recovered"
        REJECTED = "rejected", "Rejected"
        CANCELLED = "cancelled", "Cancelled"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", unique=True)
    request = models.ForeignKey(
        RecoveryRequest,
        on_delete=models.CASCADE,
        related_name="agreements",
    )
    requester = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recovery_agreements_as_requester",
    )
    agent = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recovery_agreements_as_agent",
    )
    agreed_commission_percent = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
    )
    agreed_fixed_fee = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        null=True,
        blank=True,
    )
    pitch_encrypted = models.TextField(blank=True, default="", editable=False)
    terms_encrypted = models.TextField(blank=True, default="", editable=False)
    status_note_encrypted = models.TextField(blank=True, default="", editable=False)
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.PROPOSED,
    )
    requester_confirmed_at = models.DateTimeField(null=True, blank=True)
    agent_confirmed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "recovery_agreement"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(requester=F("agent")),
                name="recovery_agr_distinct_users",
            ),
            models.UniqueConstraint(
                fields=["request", "agent"],
                name="recovery_agr_unique_req_agent",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None:
            self.seq_id, self.display_id = next_seq_and_display_id(
                RecoveryAgreement, "AG", pad=5
            )
        super().save(*args, **kwargs)


class RecoveryAuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="recovery_audit_events",
    )
    request = models.ForeignKey(
        RecoveryRequest,
        on_delete=models.CASCADE,
        related_name="audit_events",
    )
    agreement = models.ForeignKey(
        RecoveryAgreement,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="audit_events",
    )
    action = models.CharField(max_length=40)
    note = models.CharField(max_length=400, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "recovery_audit_event"
        ordering = ["created_at"]
