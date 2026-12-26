from rest_framework import serializers


class MonthlyCashFlowSerializer(serializers.Serializer):
    month = serializers.CharField()
    income = serializers.DecimalField(max_digits=16, decimal_places=2)
    expenses = serializers.DecimalField(max_digits=16, decimal_places=2)


class SpendingCategorySerializer(serializers.Serializer):
    category = serializers.CharField()
    amount = serializers.DecimalField(max_digits=16, decimal_places=2)


class FinancialSummarySerializer(serializers.Serializer):
    period = serializers.CharField(default="month")
    period_label = serializers.CharField(default="")
    period_months = serializers.IntegerField(default=1)
    annual_gross_income = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        allow_null=True,
    )
    monthly_take_home_income = serializers.DecimalField(
        max_digits=14,
        decimal_places=2,
        allow_null=True,
    )
    estimated_monthly_surplus = serializers.DecimalField(
        max_digits=20,
        decimal_places=2,
        allow_null=True,
    )
    income = serializers.DecimalField(max_digits=20, decimal_places=2)
    base_monthly_income = serializers.DecimalField(max_digits=20, decimal_places=2)
    base_period_income = serializers.DecimalField(max_digits=20, decimal_places=2)
    additional_income = serializers.DecimalField(max_digits=20, decimal_places=2)
    expenses = serializers.DecimalField(max_digits=20, decimal_places=2)
    balance = serializers.DecimalField(max_digits=20, decimal_places=2)
    assets = serializers.DecimalField(max_digits=20, decimal_places=2)
    liabilities = serializers.DecimalField(max_digits=20, decimal_places=2)
    lent = serializers.DecimalField(max_digits=20, decimal_places=2)
    borrowed = serializers.DecimalField(max_digits=20, decimal_places=2)
    total_owned = serializers.DecimalField(max_digits=20, decimal_places=2)
    total_owed = serializers.DecimalField(max_digits=20, decimal_places=2)
    cash_flow = serializers.DecimalField(max_digits=20, decimal_places=2)
    net_position = serializers.DecimalField(max_digits=20, decimal_places=2)
    savings_rate = serializers.DecimalField(max_digits=20, decimal_places=2)
    monthly_cash_flow = MonthlyCashFlowSerializer(many=True)
    category_breakdown = SpendingCategorySerializer(many=True)
