from django.db import IntegrityError, transaction
from django.db.models import F, Q, Sum
from rest_framework import permissions, status, viewsets
from rest_framework.response import Response

from apps.core.audit import audit_snapshot
from apps.core.lifecycle import versioned_queryset
from apps.core.versioning import soft_delete_record, update_version
from .models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialGoal,
    FinancialLiability,
    FinancialAuditEvent,
    MonthlyBudget,
)
from .serializers import (
    FinanceAccountSerializer,
    FinanceTransactionSerializer,
    FinancialAssetSerializer,
    FinancialGoalSerializer,
    FinancialLiabilitySerializer,
    MonthlyBudgetSerializer,
)
from .audit import audit_financial_record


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
            FinanceTransaction.objects.filter(user=self.request.user),
            self.request.query_params,
            self.action,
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
                    FinanceTransactionSerializer(existing).data,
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
                        FinanceTransactionSerializer(existing).data,
                        status=status.HTTP_200_OK,
                    )
            return Response(
                {"detail": "This transaction conflicts with an existing record."},
                status=status.HTTP_409_CONFLICT,
            )
        FinancialAuditEvent.objects.create(
            user=request.user,
            transaction=record,
            action="created",
            new_state=audit_snapshot(FinanceTransactionSerializer(record).data),
        )
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    @transaction.atomic
    def perform_update(self, serializer):
        previous_state = audit_snapshot(
            FinanceTransactionSerializer(serializer.instance).data
        )
        previous, record, action = update_version(serializer)
        if action == "unchanged":
            return
        FinancialAuditEvent.objects.create(
            user=self.request.user,
            transaction=record,
            action=action,
            previous_state=previous_state,
            new_state=audit_snapshot(FinanceTransactionSerializer(record).data),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        previous_state = audit_snapshot(FinanceTransactionSerializer(instance).data)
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
