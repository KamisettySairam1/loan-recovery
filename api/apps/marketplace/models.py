import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from apps.core.models import VersionedRecord, versioned_record_constraints


class PortfolioProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="portfolio_profile",
    )
    headline = models.CharField(max_length=140, blank=True, default="")
    bio = models.TextField(blank=True, default="")
    investment_strategy = models.TextField(blank=True, default="")
    experience_years = models.PositiveSmallIntegerField(default=0)
    track_record_summary = models.TextField(blank=True, default="")
    specialties = models.JSONField(default=list, blank=True)
    is_public = models.BooleanField(default=True)
    is_verified = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "portfolio_profile"


class MarketplacePost(VersionedRecord):
    class PostType(models.TextChoices):
        LENDING_OFFER = "lending_offer", "Lending offer"
        BORROWING_REQUEST = "borrowing_request", "Borrowing request"
        INVESTMENT_COLLAB = "investment_collab", "Investment collaboration"
        PORTFOLIO_SHOWCASE = "portfolio_showcase", "Portfolio showcase"

    class PostStatus(models.TextChoices):
        OPEN = "open", "Open"
        PAUSED = "paused", "Paused"
        CLOSED = "closed", "Closed"

    class RiskLevel(models.TextChoices):
        LOW = "low", "Low"
        MODERATE = "moderate", "Moderate"
        HIGH = "high", "High"
        NOT_SPECIFIED = "not_specified", "Not specified"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    seq_id = models.PositiveBigIntegerField(null=True, blank=True, unique=True, editable=False)
    display_id = models.CharField(max_length=24, blank=True, default="", db_index=True)
    reaction_count = models.PositiveIntegerField(default=0)
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="marketplace_posts",
    )
    post_type = models.CharField(
        max_length=40,
        default="general",
    )
    title = models.CharField(max_length=140)
    summary = models.CharField(max_length=280, blank=True, default="")
    description = models.TextField()
    amount = models.DecimalField(max_digits=14, decimal_places=2, null=True, blank=True)
    currency = models.CharField(max_length=3, default="INR")
    interest_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
    )
    expected_return_rate = models.DecimalField(
        max_digits=5,
        decimal_places=2,
        null=True,
        blank=True,
    )
    tenure_months = models.PositiveIntegerField(null=True, blank=True)
    risk_level = models.CharField(
        max_length=16,
        choices=RiskLevel.choices,
        default=RiskLevel.NOT_SPECIFIED,
    )
    portfolio_highlights = models.JSONField(default=list, blank=True)
    tags = models.JSONField(default=list, blank=True)
    post_status = models.CharField(
        max_length=16,
        choices=PostStatus.choices,
        default=PostStatus.OPEN,
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "marketplace_post"
        ordering = ["-created_at"]
        indexes = [
            models.Index(
                fields=["post_type", "post_status"],
                name="marketplace_post_type_idx",
            ),
            models.Index(
                fields=["author", "created_at"],
                name="marketplace_post_author_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount__isnull=True) | Q(amount__gt=0),
                name="marketplace_post_amount_pos",
            ),
            models.CheckConstraint(
                condition=(
                    Q(interest_rate__isnull=True)
                    | (Q(interest_rate__gte=0) & Q(interest_rate__lte=100))
                ),
                name="marketplace_post_rate_range",
            ),
            models.CheckConstraint(
                condition=(
                    Q(tenure_months__isnull=True)
                    | (Q(tenure_months__gte=1) & Q(tenure_months__lte=600))
                ),
                name="marketplace_post_tenure_range",
            ),
            *versioned_record_constraints("marketplace_post"),
        ]

    def save(self, *args, **kwargs):
        if self.seq_id is None and self.version_number == 1 and not self.display_id:
            from apps.core.identifiers import next_seq_and_display_id
            self.seq_id, self.display_id = next_seq_and_display_id(
                MarketplacePost, "P", pad=6
            )
        super().save(*args, **kwargs)


class DirectConversation(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    post = models.ForeignKey(
        MarketplacePost,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="conversations",
    )
    participant_one = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="conversations_as_one",
    )
    participant_two = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="conversations_as_two",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "direct_conversation"
        ordering = ["-updated_at"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(participant_one=F("participant_two")),
                name="direct_conv_distinct_users",
            ),
            models.UniqueConstraint(
                fields=["participant_one", "participant_two", "post"],
                condition=Q(post__isnull=False),
                name="direct_conv_unique_pair_post",
            ),
            models.UniqueConstraint(
                fields=["participant_one", "participant_two"],
                condition=Q(post__isnull=True),
                name="direct_conv_unique_pair_null",
            ),
        ]


class DirectMessage(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    conversation = models.ForeignKey(
        DirectConversation,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="sent_direct_messages",
    )
    body_encrypted = models.TextField(editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    read_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "direct_message"
        ordering = ["created_at"]
        indexes = [
            models.Index(
                fields=["conversation", "created_at"],
                name="direct_msg_conv_time_idx",
            ),
        ]


class MarketplaceAuditEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="marketplace_audit_events",
    )
    post = models.ForeignKey(
        MarketplacePost,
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
        db_table = "marketplace_audit_event"
        ordering = ["created_at"]
