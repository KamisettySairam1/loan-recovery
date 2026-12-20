from rest_framework import serializers

from .models import Loan


class LoanSerializer(serializers.ModelSerializer):
    class Meta:
        model = Loan
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "reference",
            "counterparty_name",
            "direction",
            "principal",
            "outstanding",
            "currency",
            "due_date",
            "status",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "reference", "outstanding",
            "currency", "is_current", "is_deleted", "created_at",
        ]

    def validate_principal(self, value):
        if value <= 0:
            raise serializers.ValidationError("Principal must be greater than zero.")
        return value

    def create(self, validated_data):
        validated_data["outstanding"] = validated_data["principal"]
        return super().create(validated_data)
