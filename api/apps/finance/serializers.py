from django.contrib.auth import get_user_model
from rest_framework import serializers

from apps.core.encryption import decrypt_text, encrypt_text
from .models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialGoal,
    FinancialLiability,
    MonthlyBudget,
    TransactionApprovalEvent,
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


class TransactionApprovalEventSerializer(serializers.ModelSerializer):
    actor_username = serializers.CharField(source="actor.username", read_only=True)
    actor_display_name = serializers.SerializerMethodField()
    comment = serializers.SerializerMethodField()

    class Meta:
        model = TransactionApprovalEvent
        fields = [
            "id",
            "actor_username",
            "actor_display_name",
            "action",
            "comment",
            "created_at",
        ]

    def get_actor_display_name(self, event):
        return event.actor.get_full_name() or event.actor.get_username()

    def get_comment(self, event):
        return decrypt_text(event.comment_encrypted) if event.comment_encrypted else ""


class FinanceTransactionSerializer(serializers.ModelSerializer):
    idempotency_key = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=64,
        write_only=True,
    )
    counterparty_username = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        max_length=150,
        write_only=True,
    )
    initiator_note = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=500,
    )
    owner_username = serializers.CharField(source="user.username", read_only=True)
    owner_display_name = serializers.SerializerMethodField()
    counterparty_name = serializers.SerializerMethodField()
    counterparty_username_display = serializers.SerializerMethodField()
    decided_by_username = serializers.SerializerMethodField()
    decision_comment = serializers.SerializerMethodField()
    can_decide = serializers.SerializerMethodField()
    is_owner = serializers.SerializerMethodField()
    has_receipt = serializers.SerializerMethodField()
    receipt_image_data = serializers.CharField(
        required=False,
        allow_blank=True,
        write_only=True,
    )
    receipt_mime_input = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=40,
        write_only=True,
    )
    receipt_filename_input = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=160,
        write_only=True,
    )
    clear_receipt = serializers.BooleanField(required=False, default=False, write_only=True)

    class Meta:
        model = FinanceTransaction
        fields = [
            "id",
            "seq_id",
            "display_id",
            "record_id",
            "version_number",
            "is_latest_version",
            "kind",
            "amount",
            "currency",
            "category",
            "description",
            "frequency",
            "change_reason",
            "transaction_date",
            "idempotency_key",
            "counterparty_username",
            "counterparty_username_display",
            "counterparty_name",
            "owner_username",
            "owner_display_name",
            "approval_status",
            "initiator_note",
            "decision_comment",
            "decided_by_username",
            "decided_at",
            "can_decide",
            "is_owner",
            "has_receipt",
            "receipt_filename",
            "receipt_image_data",
            "receipt_mime_input",
            "receipt_filename_input",
            "clear_receipt",
            "is_active",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "seq_id",
            "display_id",
            "record_id",
            "version_number",
            "currency",
            "owner_username",
            "owner_display_name",
            "counterparty_username_display",
            "counterparty_name",
            "approval_status",
            "decision_comment",
            "decided_by_username",
            "decided_at",
            "can_decide",
            "is_owner",
            "is_current",
            "is_deleted",
            "created_at",
            "updated_at",
        ]

    def get_owner_display_name(self, tx):
        return tx.user.get_full_name() or tx.user.get_username()

    def get_counterparty_username_display(self, tx):
        return tx.counterparty_user.username if tx.counterparty_user_id else None

    def get_counterparty_name(self, tx):
        if not tx.counterparty_user_id:
            return None
        return tx.counterparty_user.get_full_name() or tx.counterparty_user.get_username()

    def get_decided_by_username(self, tx):
        return tx.decided_by.username if tx.decided_by_id else None

    def get_decision_comment(self, tx):
        return decrypt_text(tx.decision_comment_encrypted) if tx.decision_comment_encrypted else ""

    def get_can_decide(self, tx):
        request = self.context.get("request")
        if not request or not request.user.is_authenticated:
            return False
        return (
            tx.is_active
            and tx.is_current
            and not tx.is_deleted
            and tx.approval_status == FinanceTransaction.ApprovalStatus.PENDING
            and tx.counterparty_user_id == request.user.id
        )

    def get_is_owner(self, tx):
        request = self.context.get("request")
        return bool(request and request.user.is_authenticated and tx.user_id == request.user.id)

    def get_has_receipt(self, tx):
        return bool(getattr(tx, "receipt_image_encrypted", ""))

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["initiator_note"] = (
            decrypt_text(instance.initiator_note_encrypted)
            if instance.initiator_note_encrypted
            else ""
        )
        return data

    def validate_amount(self, value):
        if value <= 0:
            raise serializers.ValidationError("Amount must be greater than zero.")
        return value

    def validate_counterparty_username(self, value):
        if not value:
            return None
        username = value.strip()
        if not username:
            return None
        request = self.context.get("request")
        target = (
            get_user_model()
            .objects.filter(
                username__iexact=username,
                is_active=True,
                is_current=True,
                is_deleted=False,
            )
            .first()
        )
        if target is None:
            raise serializers.ValidationError(
                "No active DhanSetu user was found with that username."
            )
        if request and target.id == request.user.id:
            raise serializers.ValidationError(
                "Choose a different user as counterparty. Self-approval is not allowed."
            )
        return target

    def validate_change_reason(self, value):
        return (value or "").strip()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if self.instance is not None:
            content_fields = {
                "kind",
                "amount",
                "category",
                "description",
                "frequency",
                "transaction_date",
            }
            changed = any(
                field in attrs and attrs[field] != getattr(self.instance, field)
                for field in content_fields
            )
            if changed and not (attrs.get("change_reason") or "").strip():
                raise serializers.ValidationError(
                    {"change_reason": "Please tell us why you are changing this transaction."}
                )
        return attrs

    def create(self, validated_data):
        from apps.core.media_storage import encrypt_receipt, validate_receipt_payload

        counterparty = validated_data.pop("counterparty_username", None)
        initiator_note = (validated_data.pop("initiator_note", "") or "").strip()
        receipt_data = validated_data.pop("receipt_image_data", "") or ""
        receipt_mime = (validated_data.pop("receipt_mime_input", "") or "image/jpeg").strip().lower()
        receipt_filename = (validated_data.pop("receipt_filename_input", "") or "").strip()[:160]
        validated_data.pop("clear_receipt", None)
        validated_data.pop("change_reason", None)
        if receipt_data:
            err = validate_receipt_payload(receipt_data, receipt_mime)
            if err:
                raise serializers.ValidationError({"receipt_image_data": err})
            validated_data["receipt_image_encrypted"] = encrypt_receipt(receipt_data)
            validated_data["receipt_mime"] = receipt_mime
            validated_data["receipt_filename"] = receipt_filename or "receipt"
        if counterparty is not None:
            validated_data["counterparty_user"] = counterparty
            validated_data["approval_status"] = FinanceTransaction.ApprovalStatus.PENDING
        if initiator_note:
            validated_data["initiator_note_encrypted"] = encrypt_text(initiator_note)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        from apps.core.media_storage import encrypt_receipt, validate_receipt_payload

        validated_data.pop("counterparty_username", None)
        initiator_note = validated_data.pop("initiator_note", None)
        receipt_data = validated_data.pop("receipt_image_data", None)
        receipt_mime = (validated_data.pop("receipt_mime_input", "") or "image/jpeg").strip().lower()
        receipt_filename = (validated_data.pop("receipt_filename_input", "") or "").strip()[:160]
        clear_receipt = validated_data.pop("clear_receipt", False)
        if clear_receipt:
            validated_data["receipt_image_encrypted"] = ""
            validated_data["receipt_mime"] = ""
            validated_data["receipt_filename"] = ""
        elif receipt_data:
            err = validate_receipt_payload(receipt_data, receipt_mime)
            if err:
                raise serializers.ValidationError({"receipt_image_data": err})
            validated_data["receipt_image_encrypted"] = encrypt_receipt(receipt_data)
            validated_data["receipt_mime"] = receipt_mime
            validated_data["receipt_filename"] = receipt_filename or "receipt"
        if initiator_note is not None:
            validated_data["initiator_note_encrypted"] = encrypt_text(initiator_note.strip())
        return super().update(instance, validated_data)


class TransactionDecisionSerializer(serializers.Serializer):
    decision = serializers.ChoiceField(
        choices=[
            FinanceTransaction.ApprovalStatus.APPROVED,
            FinanceTransaction.ApprovalStatus.REJECTED,
        ]
    )
    comment = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=500,
    )

    def validate(self, attrs):
        comment = (attrs.get("comment") or "").strip()
        if attrs["decision"] == FinanceTransaction.ApprovalStatus.REJECTED and not comment:
            raise serializers.ValidationError(
                {"comment": "Please add a comment explaining why this transaction is rejected."}
            )
        attrs["comment"] = comment
        return attrs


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
