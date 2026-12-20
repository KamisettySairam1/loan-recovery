from decimal import Decimal

from rest_framework import serializers

from .models import FinancialGroup, GroupContribution, GroupMember


class GroupMemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroupMember
        fields = [
            "id", "record_id", "version_number", "is_latest_version", "display_name", "role", "is_active", "is_current",
            "is_deleted", "joined_at",
        ]
        read_only_fields = fields


class GroupSerializer(serializers.ModelSerializer):
    members = GroupMemberSerializer(many=True, read_only=True)
    member_count = serializers.IntegerField(read_only=True)
    can_manage = serializers.SerializerMethodField()
    total_contributed = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        read_only=True,
    )

    class Meta:
        model = FinancialGroup
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "name",
            "purpose",
            "settlement_due",
            "members",
            "member_count",
            "total_contributed",
            "can_manage",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "members", "member_count",
            "total_contributed", "can_manage", "is_current", "is_deleted",
            "created_at",
        ]

    def get_can_manage(self, group):
        request = self.context.get("request")
        return bool(request and group.owner_id == request.user.id)

    def create(self, validated_data):
        user = self.context["request"].user
        group = FinancialGroup.objects.create(owner=user, **validated_data)
        group.is_active = True
        group.is_current = True
        group.is_deleted = False
        group.save(update_fields=["is_active", "is_current", "is_deleted"])
        GroupMember.objects.create(
            group=group,
            user=user,
            display_name=user.get_full_name() or user.get_username(),
            role=GroupMember.Role.OWNER,
        )
        group.member_count = 1
        group.total_contributed = Decimal("0.00")
        return group


class GroupContributionSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroupContribution
        fields = [
            "id", "record_id", "version_number", "is_latest_version", "group", "member", "amount",
            "note", "is_active", "is_current", "is_deleted", "contributed_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "member", "is_current",
            "is_deleted", "contributed_at",
        ]

    def validate(self, attrs):
        group = attrs.get("group")
        if (
            self.instance
            and group is not None
            and group.id != self.instance.group_id
        ):
            raise serializers.ValidationError(
                {"group": "A contribution cannot be moved to another group."}
            )
        return attrs

    def validate_amount(self, amount):
        if amount <= 0:
            raise serializers.ValidationError("Contribution must be greater than zero.")
        return amount

    def validate_group(self, group):
        user = self.context["request"].user
        if (
            group.is_deleted
            or not group.is_active
            or not group.is_current
            or not group.members.filter(
                user=user,
                is_active=True,
                is_current=True,
                is_deleted=False,
            ).exists()
        ):
            raise serializers.ValidationError("You must be a group member.")
        return group

    def create(self, validated_data):
        membership = GroupMember.objects.get(
            group=validated_data["group"],
            user=self.context["request"].user,
            is_active=True,
            is_current=True,
            is_deleted=False,
        )
        return GroupContribution.objects.create(member=membership, **validated_data)
