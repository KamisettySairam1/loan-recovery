from rest_framework import serializers

from .models import UserPreference


class UserPreferenceSerializer(serializers.ModelSerializer):
    class Meta:
        model = UserPreference
        fields = ["theme", "is_active", "is_current", "is_deleted"]
        read_only_fields = ["is_active", "is_current", "is_deleted"]
