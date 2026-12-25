import uuid

from django.conf import settings
from django.db import models

from apps.core.identifiers import next_seq_and_display_id


class UserReport(models.Model):
    class Category(models.TextChoices):
        FRAUD_SCAM = "fraud_scam", "Fraud / Scam"
        CALCULATION_ERROR = "calculation_error", "Calculation discrepancy"
        MISLEADING_POST = "misleading_post", "Misleading post"
        HARASSMENT = "harassment", "Harassment / Abuse"
        IMPERSONATION = "impersonation", "Impersonation / Fake KYC"
        PAYMENT_DISPUTE = "payment_dispute", "Payment / Settlement dispute"
        PRIVACY_SECURITY = "privacy_security", "Privacy / Security issue"
        BUG_TECHNICAL = "bug_technical", "Technical bug"
        OTHER = "other", "Other"

    class Severity(models.TextChoices):
        LOW = "low", "Low"
        MEDIUM = "medium", "Medium"
        HIGH = "high", "High"
        CRITICAL = "critical", "Critical"

    class Status(models.TextChoices):
        OPEN = "open", "Open"
        UNDER_REVIEW = "under_review", "Under review"
        RESOLVED = "resolved", "Resolved"
        DISMISSED = "dismissed", "Dismissed"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", unique=True)
    reporter = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="filed_reports",
    )
    category = models.CharField(max_length=32, choices=Category.choices, default=Category.OTHER)
    severity = models.CharField(max_length=16, choices=Severity.choices, default=Severity.MEDIUM)
    target_type = models.CharField(max_length=32, default="general")
    target_id = models.CharField(max_length=64, blank=True, default="")
    target_display_id = models.CharField(max_length=32, blank=True, default="")
    subject = models.CharField(max_length=160)
    description_encrypted = models.TextField(editable=False)
    additional_points = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.OPEN)
    admin_notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "user_report"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["status", "created_at"], name="user_report_status_idx"),
            models.Index(fields=["reporter", "created_at"], name="user_report_reporter_idx"),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None:
            self.seq_id, self.display_id = next_seq_and_display_id(
                UserReport, "RP", pad=5
            )
        super().save(*args, **kwargs)
