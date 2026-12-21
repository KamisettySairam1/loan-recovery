import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q


class UserSession(models.Model):
    class DeviceType(models.TextChoices):
        DESKTOP = "desktop", "Desktop"
        MOBILE = "mobile", "Mobile"
        TABLET = "tablet", "Tablet"
        OTHER = "other", "Other"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user = models.ForeignKey(
        "accounts.User",
        on_delete=models.CASCADE,
        related_name="tracked_sessions",
    )
    session_key_hash = models.CharField(max_length=64, unique=True)
    device_label = models.CharField(max_length=120)
    browser = models.CharField(max_length=64, blank=True, default="")
    os_name = models.CharField(max_length=64, blank=True, default="")
    device_type = models.CharField(
        max_length=16,
        choices=DeviceType.choices,
        default=DeviceType.DESKTOP,
    )
    ip_address_encrypted = models.TextField(blank=True, default="", editable=False)
    ip_masked = models.CharField(max_length=64, blank=True, default="")
    ip_subnet = models.CharField(max_length=64, blank=True, default="")
    user_agent_hash = models.CharField(max_length=64)
    is_active = models.BooleanField(default=True)
    suspicious_flag = models.BooleanField(default=False)
    suspicious_note = models.CharField(max_length=200, blank=True, default="")
    revoked_reason = models.CharField(max_length=64, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    last_seen_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        db_table = "user_session"
        ordering = ["-last_seen_at"]
        indexes = [
            models.Index(
                fields=["user", "is_active", "expires_at"],
                name="user_session_active_idx",
            ),
        ]


class User(AbstractUser):
    class AuthProvider(models.TextChoices):
        PASSWORD = "password", "Password"
        GOOGLE = "google", "Google"
        BOTH = "both", "Password & Google"

    mobile_number = models.CharField(max_length=20, blank=True)
    annual_gross_income = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        null=True,
        blank=True,
    )
    monthly_take_home_income = models.DecimalField(
        max_digits=14,
        decimal_places=2,
        null=True,
        blank=True,
    )
    pan_encrypted = models.TextField(blank=True, default="", editable=False)
    pan_fingerprint = models.CharField(
        max_length=64,
        blank=True,
        null=True,
        editable=False,
    )
    pan_last_four = models.CharField(max_length=4, blank=True, editable=False)
    google_sub = models.CharField(
        max_length=255,
        blank=True,
        null=True,
        editable=False,
    )
    auth_provider = models.CharField(
        max_length=20,
        choices=AuthProvider.choices,
        default=AuthProvider.PASSWORD,
    )
    avatar_url = models.URLField(max_length=500, blank=True, default="")
    is_current = models.BooleanField(default=True)
    is_deleted = models.BooleanField(default=False)

    class Meta:
        verbose_name = "user"
        verbose_name_plural = "users"
        constraints = [
            models.UniqueConstraint(
                fields=["pan_fingerprint"],
                condition=Q(pan_fingerprint__isnull=False),
                name="accounts_unique_pan_fingerprint",
            ),
            models.UniqueConstraint(
                fields=["google_sub"],
                condition=Q(google_sub__isnull=False),
                name="accounts_unique_google_sub",
            ),
            models.CheckConstraint(
                condition=(
                    (Q(annual_gross_income__isnull=True) | Q(annual_gross_income__gte=0))
                    & (
                        Q(monthly_take_home_income__isnull=True)
                        | Q(monthly_take_home_income__gte=0)
                    )
                ),
                name="accounts_user_income_nonnegative",
            ),
        ]

    def save(self, *args, **kwargs):
        if self.is_deleted or not self.is_current:
            self.is_active = False
            update_fields = kwargs.get("update_fields")
            if update_fields is not None:
                kwargs["update_fields"] = set(update_fields) | {"is_active"}
        super().save(*args, **kwargs)
