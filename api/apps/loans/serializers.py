from rest_framework import serializers

from .calculations import summarize_loan
from .models import Loan


class LoanSerializer(serializers.ModelSerializer):
    loan_summary = serializers.SerializerMethodField()

    class Meta:
        model = Loan
        fields = [
            "id",
            "record_id",
            "version_number",
            "is_latest_version",
            "reference",
            "counterparty_name",
            "loan_category",
            "lender_institution",
            "direction",
            "principal",
            "outstanding",
            "currency",
            "interest_rate_type",
            "annual_interest_rate",
            "benchmark_name",
            "rate_spread",
            "frequency",
            "has_monthly_repayment",
            "tenure_months",
            "start_date",
            "monthly_emi",
            "processing_fee",
            "last_rate_reset_date",
            "notes",
            "due_date",
            "status",
            "change_reason",
            "loan_summary",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
        ]
        read_only_fields = [
            "id", "record_id", "version_number", "reference",
            "currency", "loan_summary", "is_current", "is_deleted", "created_at",
        ]
        extra_kwargs = {
            "outstanding": {"required": False},
            "change_reason": {"required": False, "allow_blank": True},
            "annual_interest_rate": {"required": False, "allow_null": True},
            "rate_spread": {"required": False, "allow_null": True},
            "tenure_months": {"required": False, "allow_null": True},
            "start_date": {"required": False, "allow_null": True},
            "monthly_emi": {"required": False, "allow_null": True},
            "last_rate_reset_date": {"required": False, "allow_null": True},
            "processing_fee": {"required": False},
        }

    def get_loan_summary(self, obj):
        return summarize_loan(obj)

    def validate_principal(self, value):
        if value <= 0:
            raise serializers.ValidationError("Principal must be greater than zero.")
        return value

    def validate_annual_interest_rate(self, value):
        if value is not None and (value < 0 or value > 100):
            raise serializers.ValidationError("Annual interest rate must be between 0% and 100%.")
        return value

    def validate_tenure_months(self, value):
        if value is not None and (value < 1 or value > 600):
            raise serializers.ValidationError("Tenure must be between 1 and 600 months (50 years).")
        return value

    def validate_processing_fee(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError("Processing fee cannot be negative.")
        return value

    def validate_monthly_emi(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError("Monthly EMI override must be greater than zero.")
        return value

    def validate_change_reason(self, value):
        return (value or "").strip()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        principal = attrs.get("principal", getattr(self.instance, "principal", None))
        outstanding = attrs.get("outstanding")
        rate_type = attrs.get(
            "interest_rate_type",
            getattr(self.instance, "interest_rate_type", Loan.InterestRateType.FIXED),
        )
        if rate_type == Loan.InterestRateType.INTEREST_FREE:
            attrs["annual_interest_rate"] = 0

        if self.instance is None:
            if outstanding is None:
                attrs["outstanding"] = principal
            elif outstanding < 0 or (principal is not None and outstanding > principal):
                raise serializers.ValidationError(
                    {"outstanding": "Outstanding amount must be between 0 and the principal amount."}
                )
        else:
            effective_outstanding = (
                outstanding if outstanding is not None else self.instance.outstanding
            )
            if (
                "principal" in attrs
                and outstanding is None
                and self.instance.outstanding == self.instance.principal
            ):
                effective_outstanding = principal
                attrs["outstanding"] = principal
            elif principal is not None and effective_outstanding > principal:
                if outstanding is None:
                    attrs["outstanding"] = principal
                else:
                    raise serializers.ValidationError(
                        {"outstanding": "Outstanding amount cannot exceed the principal amount."}
                    )
            if effective_outstanding < 0:
                raise serializers.ValidationError(
                    {"outstanding": "Outstanding amount cannot be negative."}
                )
            content_fields = {
                "counterparty_name",
                "loan_category",
                "lender_institution",
                "direction",
                "principal",
                "outstanding",
                "interest_rate_type",
                "annual_interest_rate",
                "benchmark_name",
                "rate_spread",
                "frequency",
                "has_monthly_repayment",
                "tenure_months",
                "start_date",
                "monthly_emi",
                "processing_fee",
                "last_rate_reset_date",
                "notes",
                "due_date",
                "status",
            }
            changed = any(
                field in attrs and attrs[field] != getattr(self.instance, field)
                for field in content_fields
            )
            if changed and not (attrs.get("change_reason") or "").strip():
                raise serializers.ValidationError(
                    {"change_reason": "Please tell us why you are changing this loan record."}
                )
        return attrs

    def create(self, validated_data):
        if validated_data.get("outstanding") is None:
            validated_data["outstanding"] = validated_data["principal"]
        validated_data.pop("change_reason", None)
        return super().create(validated_data)
