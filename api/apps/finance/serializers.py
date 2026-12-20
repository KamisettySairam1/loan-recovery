from rest_framework import serializers

from .models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialGoal,
    FinancialLiability,
    MonthlyBudget,
)


class FinanceAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = FinanceAccount
        fields = [
            "id", "record_id", "version_number", "is_latest_version", "name", "account_type", "balance",
            "currency", "is_active", "is_current", "is_deleted", "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "currency", "is_current",
            "is_deleted", "created_at", "updated_at",
        ]

    def validate_balance(self, balance):
        if balance < 0:
            raise serializers.ValidationError("Account balance cannot be negative.")
        return balance


class FinanceTransactionSerializer(serializers.ModelSerializer):
    idempotency_key = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=64,
        write_only=True,
    )

    class Meta:
        model = FinanceTransaction
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "kind",
            "amount",
            "currency",
            "category",
            "description",
            "transaction_date",
            "idempotency_key",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "currency", "is_current",
            "is_deleted", "created_at", "updated_at",
        ]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value


class FinancialAssetSerializer(serializers.ModelSerializer):
    class Meta:
        model = FinancialAsset
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "name",
            "asset_type",
            "value",
            "currency",
            "as_of_date",
            "description",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "currency", "is_current",
            "is_deleted", "created_at", "updated_at",
        ]

    def validate_value(self, value):
        if value <= 0:
            raise serializers.ValidationError("Asset value must be greater than zero.")
        return value


class FinancialLiabilitySerializer(serializers.ModelSerializer):
    class Meta:
        model = FinancialLiability
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "name",
            "liability_type",
            "outstanding_amount",
            "currency",
            "due_date",
            "description",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "currency", "is_current",
            "is_deleted", "created_at", "updated_at",
        ]

    def validate_outstanding_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError(
                "Outstanding amount must be greater than zero."
            )
        return value


class MonthlyBudgetSerializer(serializers.ModelSerializer):
    actual_spending = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        read_only=True,
        default=0,
    )

    class Meta:
        model = MonthlyBudget
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "month",
            "category",
            "limit_amount",
            "actual_spending",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "is_current", "is_deleted",
            "created_at", "updated_at",
        ]

    def validate_month(self, value):
        if value.day != 1:
            raise serializers.ValidationError(
                "Budget month must use the first day of the month."
            )
        return value

    def validate_limit_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Budget limit must be greater than zero.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        will_be_active = attrs.get(
            "is_active",
            getattr(self.instance, "is_active", True) if self.instance else True,
        )
        month = attrs.get("month", getattr(self.instance, "month", None))
        category = attrs.get("category", getattr(self.instance, "category", None))
        request = self.context.get("request")
        if will_be_active and month and category and request:
            budgets = MonthlyBudget.objects.filter(
                user=request.user,
                month=month,
                category=category,
                is_deleted=False,
                is_current=True,
            )
            if self.instance:
                budgets = budgets.exclude(pk=self.instance.pk)
            if budgets.exists():
                raise serializers.ValidationError(
                    {"category": "A budget already exists for this category and month."}
                )
        return attrs


class FinancialGoalSerializer(serializers.ModelSerializer):
    class Meta:
        model = FinancialGoal
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "name",
            "target_amount",
            "current_amount",
            "currency",
            "target_date",
            "status",
            "description",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "currency", "is_current",
            "is_deleted", "created_at", "updated_at",
        ]

    def validate(self, attrs):
        attrs = super().validate(attrs)
        target_amount = attrs.get(
            "target_amount",
            getattr(self.instance, "target_amount", None),
        )
        current_amount = attrs.get(
            "current_amount",
            getattr(self.instance, "current_amount", None),
        )
        if target_amount is not None and target_amount <= 0:
            raise serializers.ValidationError(
                {"target_amount": "Target must be greater than zero."}
            )
        if current_amount is not None and current_amount < 0:
            raise serializers.ValidationError(
                {"current_amount": "Current amount cannot be negative."}
            )
        if (
            target_amount is not None
            and current_amount is not None
            and current_amount > target_amount
        ):
            raise serializers.ValidationError(
                {"current_amount": "Progress cannot exceed the goal target."}
            )
        return attrs
