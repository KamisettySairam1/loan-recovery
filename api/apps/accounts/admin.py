from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import User, UserSession

admin.site.register(User, UserAdmin)


@admin.register(UserSession)
class UserSessionAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "device_label",
        "ip_masked",
        "is_active",
        "suspicious_flag",
        "last_seen_at",
        "expires_at",
    ]
    list_filter = ["is_active", "suspicious_flag", "device_type"]
    search_fields = ["user__username", "device_label"]
    exclude = ["session_key_hash", "ip_address_encrypted", "user_agent_hash"]
