from rest_framework import serializers

from apps.core.encryption import decrypt_text, encrypt_text
from .models import RecoveryAgentProfile, RecoveryAgreement, RecoveryRequest


class RecoveryAgentProfileSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source="user.username", read_only=True)
    display_name = serializers.SerializerMethodField()
    customer_display_id = serializers.CharField(source="user.display_id", read_only=True)

    class Meta:
        model = RecoveryAgentProfile
        fields = [
            "id",
            "seq_id",
            "display_id",
            "username",
            "display_name",
            "customer_display_id",
            "headline",
            "service_regions",
            "experience_years",
            "default_commission_percent",
            "bio",
            "is_available",
            "is_verified",
            "completed_cases",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "seq_id",
            "display_id",
            "username",
            "display_name",
            "customer_display_id",
            "is_verified",
            "completed_cases",
            "updated_at",
        ]

    def get_display_name(self, obj):
        return obj.user.get_full_name() or obj.user.get_username()


class RecoveryRequestSerializer(serializers.ModelSerializer):
    requester_username = serializers.CharField(source="requester.username", read_only=True)
    requester_display_name = serializers.SerializerMethodField()
    requester_display_id = serializers.CharField(source="requester.display_id", read_only=True)
    is_requester = serializers.SerializerMethodField()
    applications_count = serializers.SerializerMethodField()

    class Meta:
        model = RecoveryRequest
        fields = [
            "id",
            "seq_id",
            "display_id",
            "requester_username",
            "requester_display_name",
            "requester_display_id",
            "is_requester",
            "loan",
            "title",
            "borrower_name_masked",
            "amount_due",
            "currency",
            "commission_percent",
            "fixed_fee_amount",
            "region",
            "description",
            "status",
            "applications_count",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "seq_id",
            "display_id",
            "requester_username",
            "requester_display_name",
            "requester_display_id",
            "is_requester",
            "currency",
            "status",
            "applications_count",
            "created_at",
            "updated_at",
        ]

    def get_requester_display_name(self, obj):
        return obj.requester.get_full_name() or obj.requester.get_username()

    def get_is_requester(self, obj):
        req = self.context.get("request")
        return bool(req and req.user.is_authenticated and obj.requester_id == req.user.id)

    def get_applications_count(self, obj):
        return obj.agreements.count()


class RecoveryAgreementSerializer(serializers.ModelSerializer):
    request_display_id = serializers.CharField(source="request.display_id", read_only=True)
    request_title = serializers.CharField(source="request.title", read_only=True)
    amount_due = serializers.DecimalField(
        source="request.amount_due", max_digits=14, decimal_places=2, read_only=True
    )
    requester_username = serializers.CharField(source="requester.username", read_only=True)
    requester_display_id = serializers.CharField(source="requester.display_id", read_only=True)
    agent_username = serializers.CharField(source="agent.username", read_only=True)
    agent_display_name = serializers.SerializerMethodField()
    agent_display_id = serializers.SerializerMethodField()
    pitch = serializers.CharField(max_length=1200, required=False, allow_blank=True)
    terms = serializers.CharField(max_length=1500, required=False, allow_blank=True)
    status_note = serializers.CharField(max_length=800, required=False, allow_blank=True)
    is_requester = serializers.SerializerMethodField()
    is_agent = serializers.SerializerMethodField()

    class Meta:
        model = RecoveryAgreement
        fields = [
            "id",
            "seq_id",
            "display_id",
            "request",
            "request_display_id",
            "request_title",
            "amount_due",
            "requester_username",
            "requester_display_id",
            "agent_username",
            "agent_display_name",
            "agent_display_id",
            "agreed_commission_percent",
            "agreed_fixed_fee",
            "pitch",
            "terms",
            "status_note",
            "status",
            "is_requester",
            "is_agent",
            "requester_confirmed_at",
            "agent_confirmed_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "seq_id",
            "display_id",
            "request",
            "request_display_id",
            "request_title",
            "amount_due",
            "requester_username",
            "requester_display_id",
            "agent_username",
            "agent_display_name",
            "agent_display_id",
            "status",
            "is_requester",
            "is_agent",
            "requester_confirmed_at",
            "agent_confirmed_at",
            "created_at",
            "updated_at",
        ]

    def get_agent_display_name(self, obj):
        return obj.agent.get_full_name() or obj.agent.get_username()

    def get_agent_display_id(self, obj):
        profile = getattr(obj.agent, "recovery_agent_profile", None)
        return profile.display_id if profile else obj.agent.display_id

    def get_is_requester(self, obj):
        req = self.context.get("request")
        return bool(req and obj.requester_id == req.user.id)

    def get_is_agent(self, obj):
        req = self.context.get("request")
        return bool(req and obj.agent_id == req.user.id)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["pitch"] = decrypt_text(instance.pitch_encrypted) if instance.pitch_encrypted else ""
        data["terms"] = decrypt_text(instance.terms_encrypted) if instance.terms_encrypted else ""
        data["status_note"] = (
            decrypt_text(instance.status_note_encrypted)
            if instance.status_note_encrypted
            else ""
        )
        return data

    def create(self, validated_data):
        pitch = (validated_data.pop("pitch", "") or "").strip()
        terms = (validated_data.pop("terms", "") or "").strip()
        validated_data.pop("status_note", None)
        if pitch:
            validated_data["pitch_encrypted"] = encrypt_text(pitch)
        if terms:
            validated_data["terms_encrypted"] = encrypt_text(terms)
        return super().create(validated_data)
