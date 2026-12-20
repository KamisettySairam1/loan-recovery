from rest_framework import serializers

from .models import Reminder


class ReminderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Reminder
        fields = [
            "id", "record_id", "version_number", "is_latest_version", "title", "notes", "due_at",
            "status", "is_active", "is_current", "is_deleted", "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "is_current", "is_deleted",
            "created_at", "updated_at",
        ]

