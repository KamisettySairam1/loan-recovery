import uuid

from django.db import models
from django.db.models import Q


def versioned_record_constraints(table_name: str) -> list[models.BaseConstraint]:
    return [
        models.UniqueConstraint(
            fields=["record_id", "version_number"],
            name=f"{table_name}_unique_record_version",
        ),
        models.CheckConstraint(
            condition=Q(version_number__gte=1),
            name=f"{table_name}_version_number_gte_1",
        ),
        models.CheckConstraint(
            condition=(
                ~(Q(is_deleted=True) & (Q(is_active=True) | Q(is_current=True)))
                & ~(Q(is_active=False) & Q(is_current=True))
            ),
            name=f"{table_name}_lifecycle_flags_valid",
        ),
    ]


class VersionedRecord(models.Model):
    record_id = models.UUIDField(default=uuid.uuid4, db_index=True, editable=False)
    version_number = models.PositiveIntegerField(default=1, editable=False)
    is_active = models.BooleanField(default=True, db_column="active_flag")
    is_current = models.BooleanField(default=True, db_column="current_flag")
    is_deleted = models.BooleanField(default=False, db_column="delete_flag")

    @property
    def is_latest_version(self):
        has_newer_version = getattr(self, "has_newer_version", None)
        if has_newer_version is not None:
            return not has_newer_version
        return not self.__class__.objects.filter(
            record_id=self.record_id,
            version_number__gt=self.version_number,
        ).exists()

    class Meta:
        abstract = True
