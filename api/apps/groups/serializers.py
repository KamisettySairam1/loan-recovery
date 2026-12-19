from decimal import Decimal

from rest_framework import serializers

from .models import FinancialGroup, GroupContribution, GroupMember


class GroupMemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = GroupMember
        fields = ["id", "display_name", "role", "joined_at"]
        read_only_fields = fields


class GroupSerializer(serializers.ModelSerializer):
    members = GroupMemberSerializer(many=True, read_only=True)
    member_count = serializers.IntegerField(read_only=True)
    total_contributed = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        read_only=True,
    )

    class Meta:
        model = FinancialGroup
        fields = [
            "id",
            "name",
            "purpose",
            "settlement_due",
            "members",
            "member_count",
            "total_contributed",
            "created_at",
        ]
        read_only_fields = ["id", "members", "member_count", "total_contributed", "created_at"]

    def create(self, validated_data):
        user = self.context["request"].user
        group = FinancialGroup.objects.create(owner=user, **validated_data)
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
        fields = ["id", "group", "member", "amount", "note", "contributed_at"]
        read_only_fields = ["id", "member", "contributed_at"]

    def validate_amount(self, amount):
        if amount <= 0:
            raise serializers.ValidationError("Contribution must be greater than zero.")
        return amount

    def validate_group(self, group):
        user = self.context["request"].user
        if not group.members.filter(user=user).exists():
            raise serializers.ValidationError("You must be a group member.")
        return group

    def create(self, validated_data):
        membership = GroupMember.objects.get(
            group=validated_data["group"],
            user=self.context["request"].user,
        )
        return GroupContribution.objects.create(member=membership, **validated_data)
