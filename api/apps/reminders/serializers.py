from rest_framework import serializers

from .models import Reminder


class ReminderSerializer(serializers.ModelSerializer):
    class Meta:
        model = Reminder
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "title",
            "notes",
            "due_at",
            "recipient_type",
            "recipient_name",
            "recipient_email",
            "recipient_phone",
            "status",
            "last_auto_sent_at",
            "payment_confirmed",
            "payment_confirmed_at",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "record_id",
            "version_number",
            "last_auto_sent_at",
            "payment_confirmed_at",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]

    def validate(self, attrs):
        attrs = super().validate(attrs)
        recipient_type = attrs.get(
            "recipient_type",
            getattr(self.instance, "recipient_type", Reminder.RecipientType.SELF),
        )
        request = self.context.get("request")
        if recipient_type == Reminder.RecipientType.SELF and request and request.user.is_authenticated:
            user = request.user
            attrs["recipient_name"] = user.get_full_name() or user.get_username()
            attrs["recipient_email"] = (user.email or "").strip().lower()
            attrs["recipient_phone"] = (getattr(user, "mobile_number", "") or "").strip()
        elif recipient_type == Reminder.RecipientType.OTHER and self.instance is None:
            name = (attrs.get("recipient_name") or "").strip()
            email = (attrs.get("recipient_email") or "").strip().lower()
            phone = (attrs.get("recipient_phone") or "").strip()
            if not name:
                raise serializers.ValidationError(
                    {"recipient_name": "Enter the recipient's name."}
                )
            if not email and not phone:
                raise serializers.ValidationError(
                    {"recipient_email": "Provide at least an email address or mobile number."}
                )
            attrs["recipient_name"] = name
            attrs["recipient_email"] = email
            attrs["recipient_phone"] = phone
        return attrs

