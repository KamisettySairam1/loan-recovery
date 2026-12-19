from rest_framework import serializers

from .models import FinanceAccount, FinanceTransaction


class FinanceAccountSerializer(serializers.ModelSerializer):
    class Meta:
        model = FinanceAccount
        fields = ["id", "name", "account_type", "balance", "currency", "created_at"]
        read_only_fields = ["id", "currency", "created_at"]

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
            "kind",
            "amount",
            "currency",
            "category",
            "description",
            "transaction_date",
            "idempotency_key",
            "created_at",
        ]
        read_only_fields = ["id", "currency", "created_at"]

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value
