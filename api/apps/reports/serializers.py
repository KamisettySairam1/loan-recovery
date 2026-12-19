from rest_framework import serializers


class MonthlyCashFlowSerializer(serializers.Serializer):
    month = serializers.CharField()
    income = serializers.DecimalField(max_digits=16, decimal_places=2)
    expenses = serializers.DecimalField(max_digits=16, decimal_places=2)


class FinancialSummarySerializer(serializers.Serializer):
    income = serializers.DecimalField(max_digits=16, decimal_places=2)
    expenses = serializers.DecimalField(max_digits=16, decimal_places=2)
    balance = serializers.DecimalField(max_digits=16, decimal_places=2)
    lent = serializers.DecimalField(max_digits=16, decimal_places=2)
    borrowed = serializers.DecimalField(max_digits=16, decimal_places=2)
    cash_flow = serializers.DecimalField(max_digits=16, decimal_places=2)
    monthly_cash_flow = MonthlyCashFlowSerializer(many=True)
