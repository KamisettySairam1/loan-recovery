from django.db import transaction
from rest_framework import permissions, status, viewsets
from rest_framework.response import Response

from apps.core.audit import audit_snapshot
from .models import FinanceAccount, FinanceTransaction, FinancialAuditEvent
from .serializers import FinanceAccountSerializer, FinanceTransactionSerializer


class FinanceAccountViewSet(viewsets.ModelViewSet):
    serializer_class = FinanceAccountSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        return FinanceAccount.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class FinanceTransactionViewSet(viewsets.ModelViewSet):
    serializer_class = FinanceTransactionSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        return FinanceTransaction.objects.filter(user=self.request.user)

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        idempotency_key = request.data.get("idempotency_key", "")
        if idempotency_key:
            existing = FinanceTransaction.objects.filter(
                user=request.user,
                idempotency_key=idempotency_key,
            ).first()
            if existing:
                return Response(
                    FinanceTransactionSerializer(existing).data,
                    status=status.HTTP_200_OK,
                )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        record = serializer.save(user=request.user)
        FinancialAuditEvent.objects.create(
            user=request.user,
            transaction=record,
            action="created",
            new_state=audit_snapshot(FinanceTransactionSerializer(record).data),
        )
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)
