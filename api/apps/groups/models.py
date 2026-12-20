import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from apps.core.models import VersionedRecord, versioned_record_constraints


class FinancialGroup(VersionedRecord):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="owned_financial_groups",
    )
    name = models.CharField(max_length=100)
    purpose = models.CharField(max_length=240, blank=True)
    settlement_due = models.DateField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "financial_group"
        ordering = ["name"]
        constraints = versioned_record_constraints("financial_group")


class GroupMember(VersionedRecord):
    class Role(models.TextChoices):
        OWNER = "owner", "Owner"
        MEMBER = "member", "Member"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(
        FinancialGroup,
        on_delete=models.CASCADE,
        related_name="members",
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="financial_group_memberships",
    )
    display_name = models.CharField(max_length=100)
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.MEMBER)
    joined_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "group_member"
        ordering = ["joined_at"]
        constraints = versioned_record_constraints("group_member")


class GroupContribution(VersionedRecord):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    group = models.ForeignKey(
        FinancialGroup,
        on_delete=models.PROTECT,
        related_name="contributions",
    )
    member = models.ForeignKey(
        GroupMember,
        on_delete=models.PROTECT,
        related_name="contributions",
    )
    amount = models.DecimalField(max_digits=14, decimal_places=2)
    currency = models.CharField(max_length=3, default="INR")
    note = models.CharField(max_length=240, blank=True)
    contributed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "group_contribution"
        ordering = ["-contributed_at"]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__gt=0),
                name="group_contribution_amount_positive",
            ),
            *versioned_record_constraints("group_contribution"),
        ]


class GroupAuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="group_audit_events",
    )
    group = models.ForeignKey(
        FinancialGroup,
        on_delete=models.PROTECT,
        related_name="audit_events",
    )
    contribution = models.ForeignKey(
        GroupContribution,
        on_delete=models.PROTECT,
        related_name="audit_events",
        null=True,
        blank=True,
    )
    action = models.CharField(max_length=32)
    previous_state = models.JSONField(blank=True, null=True)
    new_state = models.JSONField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = "group_audit_event"
        ordering = ["created_at"]
