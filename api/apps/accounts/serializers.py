from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .google_auth import compute_profile_completion
from .security import PAN_PATTERN, encrypt_pan, pan_fingerprint


class RegistrationSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_username(self, username):
        user_model = get_user_model()
        if user_model.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError("This username is already in use.")
        return username

    def validate_password(self, password):
        try:
            password_validation.validate_password(password)
        except DjangoValidationError as error:
            raise serializers.ValidationError(list(error.messages)) from error
        return password

    def create(self, validated_data):
        return get_user_model().objects.create_user(**validated_data)


class ProfileSerializer(serializers.ModelSerializer):
    pan_number = serializers.CharField(
        write_only=True,
        required=False,
        max_length=10,
        trim_whitespace=True,
    )
    pan_masked = serializers.SerializerMethodField()
    has_pan = serializers.SerializerMethodField()
    profile_completion = serializers.SerializerMethodField()

    class Meta:
        model = get_user_model()
        fields = [
            "username",
            "email",
            "first_name",
            "last_name",
            "mobile_number",
            "annual_gross_income",
            "monthly_take_home_income",
            "pan_number",
            "pan_masked",
            "has_pan",
            "auth_provider",
            "avatar_url",
            "profile_completion",
            "is_active",
            "is_current",
            "is_deleted",
        ]
        read_only_fields = [
            "auth_provider",
            "avatar_url",
            "profile_completion",
            "is_active",
            "is_current",
            "is_deleted",
        ]

    def get_pan_masked(self, user):
        return f"******{user.pan_last_four}" if user.pan_last_four else None

    def get_has_pan(self, user):
        return bool(user.pan_encrypted)

    def get_profile_completion(self, user):
        return compute_profile_completion(user)

    def validate_username(self, username):
        user_model = get_user_model()
        if user_model.objects.filter(username__iexact=username).exclude(
            pk=self.instance.pk
        ).exists():
            raise serializers.ValidationError("This username is already in use.")
        return username

    def validate_email(self, email):
        if not email:
            return email
        user_model = get_user_model()
        if user_model.objects.filter(email__iexact=email).exclude(
            pk=self.instance.pk
        ).exists():
            raise serializers.ValidationError("This email address is already in use.")
        return email

    def validate_pan_number(self, pan_number):
        normalized_pan = pan_number.strip().upper()
        if not PAN_PATTERN.fullmatch(normalized_pan):
            raise serializers.ValidationError(
                "Enter a valid 10-character PAN number."
            )
        return normalized_pan

    def validate_annual_gross_income(self, amount):
        if amount is not None and amount < 0:
            raise serializers.ValidationError("Income cannot be negative.")
        return amount

    def validate_monthly_take_home_income(self, amount):
        if amount is not None and amount < 0:
            raise serializers.ValidationError("Income cannot be negative.")
        return amount

    def validate(self, attrs):
        attrs = super().validate(attrs)
        pan_number = attrs.get("pan_number")
        if self.instance and not self.instance.pan_encrypted and not pan_number:
            raise serializers.ValidationError(
                {"pan_number": "PAN is required to complete your profile."}
            )
        if pan_number:
            fingerprint = pan_fingerprint(pan_number)
            users = get_user_model().objects.filter(pan_fingerprint=fingerprint)
            if self.instance:
                users = users.exclude(pk=self.instance.pk)
            if users.exists():
                raise serializers.ValidationError(
                    {"pan_number": "This PAN is already associated with an account."}
                )
        return attrs

    def update(self, instance, validated_data):
        pan_number = validated_data.pop("pan_number", None)
        if pan_number:
            encrypted_pan, fingerprint, last_four = encrypt_pan(pan_number)
            validated_data.update(
                pan_encrypted=encrypted_pan,
                pan_fingerprint=fingerprint,
                pan_last_four=last_four,
            )
        return super().update(instance, validated_data)


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_current_password(self, password):
        if not self.context["request"].user.check_password(password):
            raise serializers.ValidationError("Your current password is incorrect.")
        return password

    def validate_new_password(self, password):
        try:
            password_validation.validate_password(
                password,
                user=self.context["request"].user,
            )
        except DjangoValidationError as error:
            raise serializers.ValidationError(list(error.messages)) from error
        return password

    def save(self, **kwargs):
        user = self.context["request"].user
        user.set_password(self.validated_data["new_password"])
        user.save(update_fields=["password"])
        return user
