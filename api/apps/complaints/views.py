from django.db import transaction
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.encryption import decrypt_text, encrypt_text
from apps.notifications.services import create_notification
from .models import UserReport


class UserReportSerializer(serializers.ModelSerializer):
    description = serializers.CharField(max_length=2500, write_only=True)
    description_text = serializers.SerializerMethodField()

    class Meta:
        model = UserReport
        fields = [
            "id",
            "seq_id",
            "display_id",
            "category",
            "severity",
            "target_type",
            "target_id",
            "target_display_id",
            "subject",
            "description",
            "description_text",
            "additional_points",
            "status",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "seq_id", "display_id", "description_text", "status", "created_at", "updated_at"]

    def get_description_text(self, obj):
        return decrypt_text(obj.description_encrypted)

    def validate_additional_points(self, value):
        if not isinstance(value, list):
            return []
        return [str(item).strip()[:200] for item in value[:10] if str(item).strip()]

    def create(self, validated_data):
        plaintext = validated_data.pop("description")
        return UserReport.objects.create(
            description_encrypted=encrypt_text(plaintext.strip()),
            **validated_data,
        )


class UserReportListCreateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        reports = UserReport.objects.filter(reporter=request.user)[:50]
        return Response(UserReportSerializer(reports, many=True).data)

    @transaction.atomic
    def post(self, request):
        serializer = UserReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        report = serializer.save(reporter=request.user)
        create_notification(
            request.user,
            kind="report",
            title=f"Complaint received: {report.display_id}",
            message=f"Our trust & safety team received your report ({report.get_category_display()}). Status: Open.",
            action_path="/settings",
            entity_type="report",
            entity_display_id=report.display_id,
        )
        return Response(UserReportSerializer(report).data, status=status.HTTP_201_CREATED)
