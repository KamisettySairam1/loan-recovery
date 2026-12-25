from django.db import models


class AppFeature(models.Model):
    feature_key = models.CharField(max_length=64, unique=True)
    module_key = models.CharField(max_length=40, default="system")
    is_enabled = models.BooleanField(default=True)
    is_public = models.BooleanField(default=False)
    sort_order = models.PositiveIntegerField(default=100)
    config = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "app_feature"
        ordering = ["sort_order", "feature_key"]
        indexes = [
            models.Index(fields=["module_key", "is_enabled"], name="app_feature_mod_en_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.feature_key} ({'on' if self.is_enabled else 'off'})"
