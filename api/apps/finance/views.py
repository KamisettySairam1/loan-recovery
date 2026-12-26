from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.audit import audit_snapshot
from apps.core.encryption import encrypt_text
from apps.core.lifecycle import versioned_queryset
from apps.core.versioning import clone_version_row, lock_editable_version, soft_delete_record, update_version
from .models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialGoal,
    FinancialLiability,
    FinancialAuditEvent,
    MonthlyBudget,
    TransactionApprovalEvent,
)
from .serializers import (
    FinanceAccountSerializer,
    FinanceTransactionSerializer,
    FinancialAssetSerializer,
    FinancialGoalSerializer,
    FinancialLiabilitySerializer,
    MonthlyBudgetSerializer,
    TransactionApprovalEventSerializer,
    TransactionDecisionSerializer,
)
from .audit import audit_financial_record

COUNTED_APPROVAL_STATUSES = (
    FinanceTransaction.ApprovalStatus.NOT_REQUIRED,
    FinanceTransaction.ApprovalStatus.APPROVED,
)


class FinanceAccountViewSet(viewsets.ModelViewSet):
    serializer_class = FinanceAccountSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return versioned_queryset(
            FinanceAccount.objects.filter(user=self.request.user),
            self.request.query_params,
            self.action,
        )

    @transaction.atomic
    def perform_create(self, serializer):
        account = serializer.save(
            user=self.request.user,
            is_active=True,
            is_current=True,
            is_deleted=False,
        )
        audit_financial_record(
            user=self.request.user,
            action="created",
            entity_type="account",
            instance=account,
            new_state=audit_snapshot(self.get_serializer(account).data),
        )

    @transaction.atomic
    def perform_update(self, serializer):
        previous_state = audit_snapshot(
            self.get_serializer(serializer.instance).data
        )
        previous, account, action = update_version(serializer)
        if action == "unchanged":
            return
        audit_financial_record(
            user=self.request.user,
            action=action,
            entity_type="account",
            instance=account,
            previous_state=previous_state,
            new_state=audit_snapshot(self.get_serializer(account).data),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        previous_state = audit_snapshot(self.get_serializer(instance).data)
        instance = soft_delete_record(instance)
        audit_financial_record(
            user=self.request.user,
            action="deleted",
            entity_type="account",
            instance=instance,
            previous_state=previous_state,
            new_state={
                "is_active": False,
                "is_current": False,
                "is_deleted": True,
            },
        )


class FinanceTransactionViewSet(viewsets.ModelViewSet):
    serializer_class = FinanceTransactionSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return versioned_queryset(
            FinanceTransaction.objects.filter(
                Q(user=self.request.user) | Q(counterparty_user=self.request.user)
            ).select_related("user", "counterparty_user", "decided_by"),
            self.request.query_params,
            self.action,
        )

    def _safe_audit_snapshot(self, record):
        return audit_snapshot(
            FinanceTransactionSerializer(record, context={"request": self.request}).data
        )

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        raw_key = request.data.get("idempotency_key", "")
        idempotency_key = raw_key.strip() if isinstance(raw_key, str) else ""
        if idempotency_key:
            existing = FinanceTransaction.objects.filter(
                user=request.user,
                idempotency_key=idempotency_key,
            ).order_by("-version_number").first()
            if existing:
                if existing.is_deleted or not (
                    existing.is_active and existing.is_current
                ):
                    return Response(
                        {"detail": "This transaction key belongs to a non-active record."},
                        status=status.HTTP_409_CONFLICT,
                    )
                return Response(
                    FinanceTransactionSerializer(
                        existing, context={"request": request}
                    ).data,
                    status=status.HTTP_200_OK,
                )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                record = serializer.save(
                    user=request.user,
                    is_active=True,
                    is_current=True,
                    is_deleted=False,
                )
        except IntegrityError:
            if idempotency_key:
                existing = FinanceTransaction.objects.filter(
                    user=request.user,
                    idempotency_key=idempotency_key,
                ).order_by("-version_number").first()
                if existing:
                    if existing.is_deleted or not (
                        existing.is_active and existing.is_current
                    ):
                        return Response(
                            {"detail": "This transaction key belongs to a non-active record."},
                            status=status.HTTP_409_CONFLICT,
                        )
                    return Response(
                        FinanceTransactionSerializer(
                            existing, context={"request": request}
                        ).data,
                        status=status.HTTP_200_OK,
                    )
            return Response(
                {"detail": "This transaction conflicts with an existing record."},
                status=status.HTTP_409_CONFLICT,
            )
        if record.counterparty_user_id:
            from apps.notifications.services import create_notification
            TransactionApprovalEvent.objects.create(
                transaction=record,
                actor=request.user,
                action=TransactionApprovalEvent.Action.PROPOSED,
                comment_encrypted=record.initiator_note_encrypted,
            )
            create_notification(
                record.counterparty_user,
                kind="approval",
                title=f"Approval requested: {record.display_id}",
                message=f"{request.user.get_full_name() or request.user.username} recorded {record.currency} {record.amount} ({record.description}). Review and approve or reject.",
                action_path="/transactions",
                entity_type="transaction",
                entity_display_id=record.display_id,
            )
        FinancialAuditEvent.objects.create(
            user=request.user,
            transaction=record,
            action="created",
            new_state=self._safe_audit_snapshot(record),
        )
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    @transaction.atomic
    def perform_update(self, serializer):
        if serializer.instance.user_id != self.request.user.id:
            raise PermissionDenied(
                "Only the creator can edit this transaction. Use approve or reject to respond."
            )
        content_edited = bool(set(serializer.validated_data) - {"is_active", "change_reason"})
        was_approved_shared = (
            serializer.instance.approval_status == FinanceTransaction.ApprovalStatus.APPROVED
            and serializer.instance.counterparty_user_id is not None
            and content_edited
        )
        previous_state = self._safe_audit_snapshot(serializer.instance)
        previous, record, action_name = update_version(serializer)
        if action_name == "unchanged":
            return
        if was_approved_shared:
            # Editing an approved two-party record re-opens confirmation so neither party is surprised.
            record.approval_status = FinanceTransaction.ApprovalStatus.PENDING
            record.decided_by = None
            record.decided_at = None
            record.decision_comment_encrypted = ""
            record.save(
                update_fields=[
                    "approval_status",
                    "decided_by",
                    "decided_at",
                    "decision_comment_encrypted",
                    "updated_at",
                ]
            )
            TransactionApprovalEvent.objects.create(
                transaction=record,
                actor=self.request.user,
                action=TransactionApprovalEvent.Action.PROPOSED,
                comment_encrypted=encrypt_text(f"Edited: {record.change_reason}"),
            )
            from apps.notifications.services import create_notification
            create_notification(
                record.counterparty_user,
                kind="approval",
                title=f"Re-approval needed: {record.display_id}",
                message=(
                    f"{self.request.user.get_full_name() or self.request.user.username} edited "
                    f"{record.description} ({record.change_reason}). Please review and confirm."
                ),
                action_path="/transactions",
                entity_type="transaction",
                entity_display_id=record.display_id,
            )
        FinancialAuditEvent.objects.create(
            user=self.request.user,
            transaction=record,
            action=action_name,
            previous_state=previous_state,
            new_state=self._safe_audit_snapshot(record),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        if instance.user_id != self.request.user.id:
            raise PermissionDenied("Only the creator can remove this transaction.")
        previous_state = self._safe_audit_snapshot(instance)
        instance = soft_delete_record(instance)
        FinancialAuditEvent.objects.create(
            user=self.request.user,
            transaction=instance,
            action="deleted",
            previous_state=previous_state,
            new_state={
                "is_active": False,
                "is_current": False,
                "is_deleted": True,
            },
        )

    @action(detail=True, methods=["post"], url_path="decision")
    @transaction.atomic
    def decision(self, request, pk=None):
        instance = self.get_object()
        record = lock_editable_version(instance)
        if record.counterparty_user_id != request.user.id:
            raise PermissionDenied(
                "Only the designated counterparty can approve or reject this transaction."
            )
        if record.approval_status != FinanceTransaction.ApprovalStatus.PENDING:
            raise ValidationError("This transaction is not awaiting approval.")
        serializer = TransactionDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        decision_value = serializer.validated_data["decision"]
        comment = serializer.validated_data["comment"]
        previous_state = self._safe_audit_snapshot(record)

        record.is_current = False
        record.save(update_fields=["is_current", "updated_at"])

        next_record = clone_version_row(
            record,
            approval_status=decision_value,
            decision_comment_encrypted=encrypt_text(comment) if comment else "",
            decided_by=request.user,
            decided_at=timezone.now(),
        )
        next_record.save(force_insert=True)

        TransactionApprovalEvent.objects.create(
            transaction=next_record,
            actor=request.user,
            action=decision_value,
            comment_encrypted=next_record.decision_comment_encrypted,
        )
        from apps.notifications.services import create_notification
        create_notification(
            next_record.user,
            kind="approval",
            title=f"Transaction {next_record.display_id} {decision_value}",
            message=comment or f"{request.user.get_full_name() or request.user.username} {decision_value} your transaction.",
            action_path="/transactions",
            entity_type="transaction",
            entity_display_id=next_record.display_id,
        )
        FinancialAuditEvent.objects.create(
            user=request.user,
            transaction=next_record,
            action=f"counterparty_{decision_value}",
            previous_state=previous_state,
            new_state=self._safe_audit_snapshot(next_record),
        )
        return Response(
            FinanceTransactionSerializer(
                next_record, context={"request": request}
            ).data
        )

    @action(detail=True, methods=["get"], url_path="receipt")
    def receipt(self, request, pk=None):
        from apps.core.media_storage import decrypt_receipt

        instance = self.get_object()
        if (
            instance.user_id != request.user.id
            and instance.counterparty_user_id != request.user.id
        ):
            raise PermissionDenied("You do not have access to this receipt.")
        if not instance.receipt_image_encrypted:
            return Response({"has_receipt": False, "data_url": None, "filename": ""})
        try:
            data_url = decrypt_receipt(instance.receipt_image_encrypted, instance.receipt_mime)
        except Exception:
            return Response(
                {"detail": "Receipt could not be decrypted."},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )
        return Response(
            {
                "has_receipt": True,
                "data_url": data_url,
                "mime": instance.receipt_mime or "image/jpeg",
                "filename": instance.receipt_filename or "receipt",
            }
        )

    @action(detail=True, methods=["get"], url_path="approval-history")
    def approval_history(self, request, pk=None):
        instance = self.get_object()
        version_ids = FinanceTransaction.objects.filter(
            record_id=instance.record_id
        ).values_list("id", flat=True)
        events = TransactionApprovalEvent.objects.filter(
            transaction_id__in=version_ids
        ).select_related("actor")
        return Response(TransactionApprovalEventSerializer(events, many=True).data)

    @action(detail=False, methods=["get"], url_path="approvals")
    def approvals(self, request):
        base = FinanceTransaction.objects.filter(
            is_deleted=False,
            is_active=True,
            is_current=True,
        ).select_related("user", "counterparty_user", "decided_by")
        incoming = base.filter(
            counterparty_user=request.user,
            approval_status=FinanceTransaction.ApprovalStatus.PENDING,
        )
        outgoing = base.filter(
            user=request.user,
            approval_status=FinanceTransaction.ApprovalStatus.PENDING,
        )
        recent = base.filter(
            Q(user=request.user) | Q(counterparty_user=request.user),
            approval_status__in=[
                FinanceTransaction.ApprovalStatus.APPROVED,
                FinanceTransaction.ApprovalStatus.REJECTED,
            ],
        ).order_by("-decided_at")[:20]
        ctx = {"request": request}
        return Response(
            {
                "incoming_pending": FinanceTransactionSerializer(incoming, many=True, context=ctx).data,
                "outgoing_pending": FinanceTransactionSerializer(outgoing, many=True, context=ctx).data,
                "recent_decisions": FinanceTransactionSerializer(recent, many=True, context=ctx).data,
            }
        )


class CounterpartySearchView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        query = (request.query_params.get("q") or "").strip()
        if len(query) < 2:
            return Response([])
        users = (
            get_user_model()
            .objects.filter(
                is_active=True,
                is_current=True,
                is_deleted=False,
            )
            .exclude(pk=request.user.pk)
            .filter(
                Q(username__icontains=query)
                | Q(first_name__icontains=query)
                | Q(last_name__icontains=query)
            )
            .order_by("username")[:10]
        )
        return Response(
            [
                {
                    "username": user.username,
                    "display_name": user.get_full_name() or user.username,
                }
                for user in users
            ]
        )


class OwnedAuditedModelViewSet(viewsets.ModelViewSet):
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    model = None
    entity_type = ""

    def get_queryset(self):
        return versioned_queryset(
            self.model.objects.filter(user=self.request.user),
            self.request.query_params,
            self.action,
        )

    @transaction.atomic
    def perform_create(self, serializer):
        record = serializer.save(
            user=self.request.user,
            is_active=True,
            is_current=True,
            is_deleted=False,
        )
        audit_financial_record(
            user=self.request.user,
            action="created",
            entity_type=self.entity_type,
            instance=record,
            new_state=audit_snapshot(self.get_serializer(record).data),
        )

    @transaction.atomic
    def perform_update(self, serializer):
        previous_state = audit_snapshot(
            self.get_serializer(serializer.instance).data
        )
        previous, record, action = update_version(serializer)
        if action == "unchanged":
            return
        audit_financial_record(
            user=self.request.user,
            action=action,
            entity_type=self.entity_type,
            instance=record,
            previous_state=previous_state,
            new_state=audit_snapshot(self.get_serializer(record).data),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        previous_state = audit_snapshot(self.get_serializer(instance).data)
        instance = soft_delete_record(instance)
        audit_financial_record(
            user=self.request.user,
            action="deleted",
            entity_type=self.entity_type,
            instance=instance,
            previous_state=previous_state,
            new_state={
                "is_active": False,
                "is_current": False,
                "is_deleted": True,
            },
        )


class FinancialAssetViewSet(OwnedAuditedModelViewSet):
    model = FinancialAsset
    serializer_class = FinancialAssetSerializer
    entity_type = "asset"


class FinancialLiabilityViewSet(OwnedAuditedModelViewSet):
    model = FinancialLiability
    serializer_class = FinancialLiabilitySerializer
    entity_type = "liability"


class MonthlyBudgetViewSet(OwnedAuditedModelViewSet):
    model = MonthlyBudget
    serializer_class = MonthlyBudgetSerializer
    entity_type = "budget"

    def get_queryset(self):
        return super().get_queryset().annotate(
            actual_spending=Sum(
                "user__finance_transactions__amount",
                filter=Q(
                    user__finance_transactions__is_deleted=False,
                    user__finance_transactions__is_active=True,
                    user__finance_transactions__is_current=True,
                    user__finance_transactions__approval_status__in=COUNTED_APPROVAL_STATUSES,
                    user__finance_transactions__kind=FinanceTransaction.Kind.EXPENSE,
                    user__finance_transactions__category=F("category"),
                    user__finance_transactions__transaction_date__year=F("month__year"),
                    user__finance_transactions__transaction_date__month=F(
                        "month__month"
                    ),
                ),
            )
        ).order_by("-month", "category", "id")

    def _actual_spending(self, budget):
        return (
            FinanceTransaction.objects.filter(
                user=budget.user,
                is_deleted=False,
                is_active=True,
                is_current=True,
                approval_status__in=COUNTED_APPROVAL_STATUSES,
                kind=FinanceTransaction.Kind.EXPENSE,
                category=budget.category,
                transaction_date__year=budget.month.year,
                transaction_date__month=budget.month.month,
            ).aggregate(total=Sum("amount"))["total"]
            or 0
        )

    @transaction.atomic
    def perform_create(self, serializer):
        super().perform_create(serializer)
        serializer.instance.actual_spending = self._actual_spending(
            serializer.instance
        )

    @transaction.atomic
    def perform_update(self, serializer):
        super().perform_update(serializer)
        serializer.instance.actual_spending = self._actual_spending(
            serializer.instance
        )


class FinancialGoalViewSet(OwnedAuditedModelViewSet):
    model = FinancialGoal
    serializer_class = FinancialGoalSerializer
    entity_type = "goal"
