from django.contrib import admin

from apps.core.admin import ReadOnlyAuditAdmin
from .models import FinancialGroup, GroupAuditEvent, GroupContribution, GroupMember


class GroupMemberInline(admin.TabularInline):
    model = GroupMember
    extra = 0


@admin.register(FinancialGroup)
class FinancialGroupAdmin(admin.ModelAdmin):
    list_display = ["name", "owner", "settlement_due", "created_at"]
    search_fields = ["name", "owner__username"]
    inlines = [GroupMemberInline]


@admin.register(GroupContribution)
class GroupContributionAdmin(admin.ModelAdmin):
    list_display = ["group", "member", "amount", "currency", "contributed_at"]


@admin.register(GroupAuditEvent)
class GroupAuditEventAdmin(ReadOnlyAuditAdmin):
    list_display = ["group", "user", "action", "created_at"]
    list_filter = ["action", "created_at"]
