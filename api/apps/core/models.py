import uuid

from django.db import models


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
