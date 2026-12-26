from django.contrib import admin

from .models import AppFeature


@admin.register(AppFeature)
class AppFeatureAdmin(admin.ModelAdmin):
    list_display = ["feature_key", "module_key", "is_enabled", "is_public", "sort_order", "updated_at"]
    list_filter = ["module_key", "is_enabled", "is_public"]
    search_fields = ["feature_key", "module_key"]
    ordering = ["sort_order", "feature_key"]
