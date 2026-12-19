from django.db import transaction
from rest_framework import permissions, viewsets

from apps.core.audit import audit_snapshot
from .models import Loan, LoanAuditEvent
from .serializers import LoanSerializer


class LoanViewSet(viewsets.ModelViewSet):
    serializer_class = LoanSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        return Loan.objects.filter(user=self.request.user)

    @transaction.atomic
    def perform_create(self, serializer):
        loan = serializer.save(user=self.request.user)
        LoanAuditEvent.objects.create(
            user=self.request.user,
            loan=loan,
            action="created",
            new_state=audit_snapshot(self.get_serializer(loan).data),
        )
