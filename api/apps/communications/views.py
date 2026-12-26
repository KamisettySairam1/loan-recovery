import re

from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.encryption import decrypt_text
from .models import CommunicationLog
from .services import dispatch_email, dispatch_whatsapp, get_channel_status


class CommunicationLogSerializer(serializers.ModelSerializer):
    message_preview = serializers.SerializerMethodField()

    class Meta:
        model = CommunicationLog
        fields = [
            "id",
            "channel",
            "recipient_masked",
            "subject",
            "message_preview",
            "entity_type",
            "entity_id",
            "status",
            "provider",
            "error_message",
            "created_at",
        ]

    def get_message_preview(self, log):
        return decrypt_text(log.message_encrypted)[:200]


class SendEmailSerializer(serializers.Serializer):
    recipient_email = serializers.EmailField()
    subject = serializers.CharField(max_length=200)
    message = serializers.CharField(max_length=4000)
    entity_type = serializers.CharField(max_length=32, required=False, default="general")
    entity_id = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")


class SendWhatsAppSerializer(serializers.Serializer):
    phone_number = serializers.CharField(max_length=24)
    message = serializers.CharField(max_length=2000)
    entity_type = serializers.CharField(max_length=32, required=False, default="general")
    entity_id = serializers.CharField(max_length=64, required=False, allow_blank=True, default="")

    def validate_phone_number(self, value):
        digits = re.sub(r"\D", "", value or "")
        if len(digits) < 10 or len(digits) > 15:
            raise serializers.ValidationError(
                "Enter a valid phone number with country code (10 to 15 digits)."
            )
        return digits


class CommunicationStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(get_channel_status())


class CommunicationLogListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        logs = CommunicationLog.objects.filter(user=request.user)[:50]
        return Response(CommunicationLogSerializer(logs, many=True).data)


class SendEmailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = SendEmailSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        log = dispatch_email(
            user=request.user,
            recipient=serializer.validated_data["recipient_email"],
            subject=serializer.validated_data["subject"],
            message=serializer.validated_data["message"],
            entity_type=serializer.validated_data["entity_type"],
            entity_id=serializer.validated_data["entity_id"],
        )
        http_status = (
            status.HTTP_502_BAD_GATEWAY
            if log.status == CommunicationLog.Status.FAILED
            else status.HTTP_201_CREATED
        )
        return Response(CommunicationLogSerializer(log).data, status=http_status)


class SendWhatsAppView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = SendWhatsAppSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        log, wa_link = dispatch_whatsapp(
            user=request.user,
            phone_number=serializer.validated_data["phone_number"],
            message=serializer.validated_data["message"],
            entity_type=serializer.validated_data["entity_type"],
            entity_id=serializer.validated_data["entity_id"],
        )
        data = CommunicationLogSerializer(log).data
        data["whatsapp_url"] = wa_link
        http_status = (
            status.HTTP_502_BAD_GATEWAY
            if log.status == CommunicationLog.Status.FAILED
            else status.HTTP_201_CREATED
        )
        return Response(data, status=http_status)
