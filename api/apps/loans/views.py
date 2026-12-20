from django.db import transaction
from rest_framework import permissions, viewsets

from apps.core.audit import audit_snapshot
from apps.core.lifecycle import versioned_queryset
from apps.core.versioning import soft_delete_record, update_version
from .models import Loan, LoanAuditEvent
from .serializers import LoanSerializer


class LoanViewSet(viewsets.ModelViewSet):
    serializer_class = LoanSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return versioned_queryset(
            Loan.objects.filter(user=self.request.user),
            self.request.query_params,
            self.action,
        )

    @transaction.atomic
    def perform_create(self, serializer):
        loan = serializer.save(
            user=self.request.user,
            is_active=True,
            is_current=True,
            is_deleted=False,
        )
        LoanAuditEvent.objects.create(
            user=self.request.user,
            loan=loan,
            action="created",
            new_state=audit_snapshot(self.get_serializer(loan).data),
        )

    @transaction.atomic
    def perform_update(self, serializer):
        previous_state = audit_snapshot(self.get_serializer(serializer.instance).data)
        previous, loan, action = update_version(serializer)
        if action == "unchanged":
            return
        LoanAuditEvent.objects.create(
            user=self.request.user,
            loan=loan,
            action=action,
            previous_state=previous_state,
            new_state=audit_snapshot(self.get_serializer(loan).data),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        previous_state = audit_snapshot(self.get_serializer(instance).data)
        instance = soft_delete_record(instance)
        LoanAuditEvent.objects.create(
            user=self.request.user,
            loan=instance,
            action="deleted",
            previous_state=previous_state,
            new_state={"is_active": False, "is_current": False, "is_deleted": True},
        )
