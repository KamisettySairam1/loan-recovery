from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from .google_auth import compute_profile_completion
from .security import PAN_PATTERN, encrypt_pan, pan_fingerprint


SUPPORTED_CURRENCIES = {"INR", "USD", "EUR", "GBP", "AED", "SGD", "CAD", "AUD"}


class RegistrationSerializer(serializers.Serializer):
    username = serializers.CharField(max_length=150)
    email = serializers.EmailField(required=False, allow_blank=True)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    email_otp = serializers.CharField(required=False, allow_blank=True, max_length=6)

    def validate_username(self, username):
        user_model = get_user_model()
        if user_model.objects.filter(username__iexact=username).exists():
            raise serializers.ValidationError("This username is already in use.")
        return username

    def validate_email(self, email):
        normalized = (email or "").strip().lower()
        if not normalized:
            return normalized
        user_model = get_user_model()
        if user_model.objects.filter(email__iexact=normalized).exists():
            raise serializers.ValidationError(
                "This email address is already registered. Please sign in or use a different email."
            )
        return normalized

    def validate_password(self, password):
        try:
            password_validation.validate_password(password)
        except DjangoValidationError as error:
            raise serializers.ValidationError(list(error.messages)) from error
        return password

    def create(self, validated_data):
        validated_data.pop("email_otp", None)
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
    has_profile_photo = serializers.SerializerMethodField()
    has_aadhaar_front = serializers.SerializerMethodField()
    aadhaar_masked = serializers.SerializerMethodField()
    address = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=500,
        write_only=True,
    )
    address_preview = serializers.SerializerMethodField()
    has_password = serializers.SerializerMethodField()
    profile_completion = serializers.SerializerMethodField()

    class Meta:
        model = get_user_model()
        fields = [
            "display_id",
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
            "has_profile_photo",
            "has_aadhaar_front",
            "aadhaar_masked",
            "address",
            "address_preview",
            "city",
            "postal_code",
            "country",
            "kyc_status",
            "digilocker_verified",
            "auth_provider",
            "has_password",
            "avatar_url",
            "preferred_currency",
            "preferred_timezone",
            "email_verified",
            "profile_completion",
            "is_active",
            "is_current",
            "is_deleted",
        ]
        read_only_fields = [
            "display_id",
            "has_profile_photo",
            "has_aadhaar_front",
            "aadhaar_masked",
            "address_preview",
            "kyc_status",
            "digilocker_verified",
            "auth_provider",
            "has_password",
            "avatar_url",
            "email_verified",
            "profile_completion",
            "is_active",
            "is_current",
            "is_deleted",
        ]

    def get_pan_masked(self, user):
        return f"******{user.pan_last_four}" if user.pan_last_four else None

    def get_has_pan(self, user):
        return bool(user.pan_encrypted)

    def get_has_profile_photo(self, user):
        return bool(getattr(user, "profile_photo_encrypted", ""))

    def get_has_aadhaar_front(self, user):
        return bool(getattr(user, "aadhaar_front_encrypted", ""))

    def get_aadhaar_masked(self, user):
        last4 = getattr(user, "aadhaar_last_four", "")
        return f"XXXX XXXX {last4}" if last4 else None

    def get_address_preview(self, user):
        enc = getattr(user, "address_encrypted", "")
        if not enc:
            return ""
        from apps.core.encryption import decrypt_text
        try:
            text = decrypt_text(enc)
            return text if len(text) <= 80 else f"{text[:77]}…"
        except Exception:
            return "Saved (encrypted)"

    def get_has_password(self, user):
        return bool(user.has_usable_password())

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
        normalized = (email or "").strip().lower()
        if not normalized:
            return normalized
        user_model = get_user_model()
        if user_model.objects.filter(email__iexact=normalized).exclude(
            pk=self.instance.pk
        ).exists():
            raise serializers.ValidationError("This email address is already in use.")
        return normalized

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

    def validate_preferred_currency(self, currency):
        code = (currency or "INR").strip().upper()
        if code not in SUPPORTED_CURRENCIES:
            raise serializers.ValidationError(
                f"Unsupported currency. Choose one of: {', '.join(sorted(SUPPORTED_CURRENCIES))}."
            )
        return code

    def validate_preferred_timezone(self, tz):
        value = (tz or "Asia/Kolkata").strip()
        if not value or len(value) > 64:
            raise serializers.ValidationError("Enter a valid timezone name.")
        return value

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
        address = validated_data.pop("address", None)
        if pan_number:
            encrypted_pan, fingerprint, last_four = encrypt_pan(pan_number)
            validated_data.update(
                pan_encrypted=encrypted_pan,
                pan_fingerprint=fingerprint,
                pan_last_four=last_four,
            )
        if address is not None:
            from apps.core.encryption import encrypt_text
            cleaned = address.strip()
            validated_data["address_encrypted"] = encrypt_text(cleaned) if cleaned else ""
        return super().update(instance, validated_data)


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True,
        required=False,
        allow_blank=True,
        trim_whitespace=False,
    )
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        user = self.context["request"].user
        if user.has_usable_password():
            current = attrs.get("current_password") or ""
            if not current:
                raise serializers.ValidationError(
                    {"current_password": ["Your current password is required."]}
                )
            if not user.check_password(current):
                raise serializers.ValidationError(
                    {"current_password": ["Your current password is incorrect."]}
                )
        return attrs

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
        was_passwordless = not user.has_usable_password()
        user.set_password(self.validated_data["new_password"])
        update_fields = ["password"]
        if was_passwordless and getattr(user, "auth_provider", "") == "google":
            user.auth_provider = "both"
            update_fields.append("auth_provider")
        user.save(update_fields=update_fields)
        self.was_passwordless = was_passwordless
        return user


class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField()

    def validate_email(self, email):
        return email.strip().lower()


class ResetPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(min_length=6, max_length=6, trim_whitespace=True)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_email(self, email):
        return email.strip().lower()

    def validate_otp(self, otp):
        if not otp.isdigit() or len(otp) != 6:
            raise serializers.ValidationError("Enter the 6-digit numeric verification code.")
        return otp

    def validate(self, attrs):
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError(
                {"confirm_password": ["New password and confirmation do not match."]}
            )
        try:
            password_validation.validate_password(attrs["new_password"])
        except DjangoValidationError as error:
            raise serializers.ValidationError({"new_password": list(error.messages)}) from error
        return attrs


class CredentialPasswordChangeSerializer(serializers.Serializer):
    identifier = serializers.CharField(max_length=254)
    old_password = serializers.CharField(write_only=True, trim_whitespace=False)
    new_password = serializers.CharField(write_only=True, trim_whitespace=False)
    confirm_password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError(
                {"confirm_password": ["New password and confirmation do not match."]}
            )
        if attrs["old_password"] == attrs["new_password"]:
            raise serializers.ValidationError(
                {"new_password": ["New password must be different from your old password."]}
            )
        try:
            password_validation.validate_password(attrs["new_password"])
        except DjangoValidationError as error:
            raise serializers.ValidationError({"new_password": list(error.messages)}) from error
        return attrs
