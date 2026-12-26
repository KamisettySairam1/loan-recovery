from rest_framework import serializers

from apps.core.encryption import decrypt_text, encrypt_text
from .models import (
    DirectConversation,
    DirectMessage,
    MarketplacePost,
    PortfolioProfile,
)


def _clean_string_list(value, max_items=10, max_length=80):
    if value is None:
        return []
    if not isinstance(value, list):
        raise serializers.ValidationError("Must be a list of short text items.")
    cleaned = []
    for item in value[:max_items]:
        text = str(item).strip()[:max_length]
        if text:
            cleaned.append(text)
    return cleaned


class PortfolioProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    display_name = serializers.SerializerMethodField()
    avatar_url = serializers.CharField(source="user.avatar_url", read_only=True)

    class Meta:
        model = PortfolioProfile
        fields = [
            "id",
            "username",
            "display_name",
            "avatar_url",
            "headline",
            "bio",
            "investment_strategy",
            "experience_years",
            "track_record_summary",
            "specialties",
            "is_public",
            "is_verified",
            "updated_at",
        ]
        read_only_fields = ["id", "username", "display_name", "avatar_url", "is_verified", "updated_at"]

    def get_display_name(self, profile):
        return profile.user.get_full_name() or profile.user.get_username()

    def validate_specialties(self, value):
        return _clean_string_list(value, max_items=12, max_length=40)


class MarketplacePostSerializer(serializers.ModelSerializer):
    author_username = serializers.CharField(source="author.username", read_only=True)
    author_display_name = serializers.SerializerMethodField()
    author_avatar_url = serializers.CharField(source="author.avatar_url", read_only=True)
    author_headline = serializers.SerializerMethodField()
    is_author = serializers.SerializerMethodField()

    class Meta:
        model = MarketplacePost
        fields = [
            "id",
            "seq_id",
            "display_id",
            "reaction_count",
            "record_id",
            "version_number",
            "is_latest_version",
            "author_username",
            "author_display_name",
            "author_avatar_url",
            "author_headline",
            "is_author",
            "post_type",
            "title",
            "summary",
            "description",
            "amount",
            "currency",
            "interest_rate",
            "expected_return_rate",
            "tenure_months",
            "risk_level",
            "portfolio_highlights",
            "tags",
            "post_status",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "seq_id",
            "display_id",
            "reaction_count",
            "record_id",
            "version_number",
            "author_username",
            "author_display_name",
            "author_avatar_url",
            "author_headline",
            "is_author",
            "currency",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]

    def get_author_display_name(self, post):
        return post.author.get_full_name() or post.author.get_username()

    def get_author_headline(self, post):
        profile = getattr(post.author, "portfolio_profile", None)
        return profile.headline if profile and profile.is_public else ""

    def get_is_author(self, post):
        request = self.context.get("request")
        return bool(request and request.user.is_authenticated and post.author_id == request.user.id)

    def validate_post_type(self, value):
        cleaned = (value or "general").strip()
        if not cleaned:
            return "general"
        return cleaned[:40]

    def validate_amount(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value

    def validate_interest_rate(self, value):
        if value is not None and (value < 0 or value > 100):
            raise serializers.ValidationError("Interest rate must be between 0% and 100%.")
        return value

    def validate_tenure_months(self, value):
        if value is not None and (value < 1 or value > 600):
            raise serializers.ValidationError("Tenure must be between 1 and 600 months.")
        return value

    def validate_portfolio_highlights(self, value):
        return _clean_string_list(value, max_items=8, max_length=120)

    def validate_tags(self, value):
        return _clean_string_list(value, max_items=10, max_length=32)


class DirectMessageSerializer(serializers.ModelSerializer):
    sender_username = serializers.CharField(source="sender.username", read_only=True)
    sender_display_name = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()
    body = serializers.CharField(max_length=2000, write_only=True)
    body_text = serializers.SerializerMethodField()

    class Meta:
        model = DirectMessage
        fields = [
            "id",
            "conversation",
            "sender_username",
            "sender_display_name",
            "is_mine",
            "body",
            "body_text",
            "created_at",
            "read_at",
        ]
        read_only_fields = [
            "id",
            "conversation",
            "sender_username",
            "sender_display_name",
            "is_mine",
            "body_text",
            "created_at",
            "read_at",
        ]

    def get_sender_display_name(self, message):
        return message.sender.get_full_name() or message.sender.get_username()

    def get_is_mine(self, message):
        request = self.context.get("request")
        return bool(request and request.user.is_authenticated and message.sender_id == request.user.id)

    def get_body_text(self, message):
        return decrypt_text(message.body_encrypted)

    def validate_body(self, value):
        text = (value or "").strip()
        if not text:
            raise serializers.ValidationError("Message cannot be empty.")
        return text

    def create(self, validated_data):
        plaintext = validated_data.pop("body")
        return DirectMessage.objects.create(
            body_encrypted=encrypt_text(plaintext),
            **validated_data,
        )


class DirectConversationSerializer(serializers.ModelSerializer):
    partner_username = serializers.SerializerMethodField()
    partner_display_name = serializers.SerializerMethodField()
    partner_avatar_url = serializers.SerializerMethodField()
    post_title = serializers.SerializerMethodField()
    post_id = serializers.UUIDField(source="post.id", read_only=True, allow_null=True)
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    class Meta:
        model = DirectConversation
        fields = [
            "id",
            "post_id",
            "post_title",
            "partner_username",
            "partner_display_name",
            "partner_avatar_url",
            "last_message",
            "unread_count",
            "created_at",
            "updated_at",
        ]

    def _partner(self, conversation):
        user = self.context["request"].user
        return (
            conversation.participant_two
            if conversation.participant_one_id == user.id
            else conversation.participant_one
        )

    def get_partner_username(self, conversation):
        return self._partner(conversation).username

    def get_partner_display_name(self, conversation):
        partner = self._partner(conversation)
        return partner.get_full_name() or partner.get_username()

    def get_partner_avatar_url(self, conversation):
        return self._partner(conversation).avatar_url

    def get_post_title(self, conversation):
        return conversation.post.title if conversation.post_id else None

    def get_last_message(self, conversation):
        last = conversation.messages.order_by("-created_at").first()
        if last is None:
            return None
        return {
            "preview": decrypt_text(last.body_encrypted)[:120],
            "sender_username": last.sender.username,
            "created_at": last.created_at,
        }

    def get_unread_count(self, conversation):
        user = self.context["request"].user
        return conversation.messages.filter(read_at__isnull=True).exclude(sender=user).count()
