from django.contrib import admin

from .models import UserReport


@admin.register(UserReport)
class UserReportAdmin(admin.ModelAdmin):
    list_display = ["display_id", "reporter", "category", "severity", "target_type", "status", "created_at"]
    list_filter = ["category", "severity", "status", "target_type"]
    search_fields = ["display_id", "subject", "reporter__username"]
    exclude = ["description_encrypted"]
