from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q


class User(AbstractUser):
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
