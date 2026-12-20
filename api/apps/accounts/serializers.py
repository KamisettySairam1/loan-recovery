from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers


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
    class Meta:
        model = get_user_model()
        fields = [
            "username",
            "email",
            "first_name",
            "last_name",
            "mobile_number",
            "is_active",
            "is_current",
            "is_deleted",
        ]
        read_only_fields = ["is_active", "is_current", "is_deleted"]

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
