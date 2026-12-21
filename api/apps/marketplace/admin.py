from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import (
    DirectConversation,
    DirectMessage,
    MarketplaceAuditEvent,
    MarketplacePost,
    PortfolioProfile,
)


@admin.register(PortfolioProfile)
class PortfolioProfileAdmin(admin.ModelAdmin):
    list_display = ["user", "headline", "experience_years", "is_public", "is_verified", "updated_at"]
    list_filter = ["is_public", "is_verified"]
    search_fields = ["user__username", "headline"]


@admin.register(MarketplacePost)
class MarketplacePostAdmin(admin.ModelAdmin):
    list_display = ["title", "author", "post_type", "amount", "interest_rate", "post_status", "is_current"]
    list_filter = ["post_type", "post_status", "risk_level", "is_active", "is_current"]
    search_fields = ["title", "author__username"]


@admin.register(DirectConversation)
class DirectConversationAdmin(admin.ModelAdmin):
    list_display = ["id", "participant_one", "participant_two", "post", "updated_at"]


@admin.register(DirectMessage)
class DirectMessageAdmin(admin.ModelAdmin):
    list_display = ["id", "conversation", "sender", "created_at", "read_at"]
    exclude = ["body_encrypted"]


@admin.register(MarketplaceAuditEvent)
class MarketplaceAuditEventAdmin(ReadOnlyAuditAdmin):
    list_display = ["id", "user", "post", "action", "created_at"]
    list_filter = ["action", "created_at"]
