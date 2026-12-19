from decimal import Decimal

from django.db import transaction
from django.db.models import Count, DecimalField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import permissions, viewsets

from apps.core.audit import audit_snapshot
from .models import FinancialGroup, GroupAuditEvent, GroupContribution
from .serializers import GroupContributionSerializer, GroupSerializer


class GroupViewSet(viewsets.ModelViewSet):
    serializer_class = GroupSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        contribution_total = (
            GroupContribution.objects.filter(group_id=OuterRef("pk"))
            .values("group_id")
            .annotate(total=Sum("amount"))
            .values("total")
        )
        return FinancialGroup.objects.filter(
            Q(owner=user) | Q(members__user=user)
        ).distinct().annotate(
            member_count=Count("members", distinct=True),
            total_contributed=Coalesce(
                Subquery(contribution_total, output_field=DecimalField(max_digits=14, decimal_places=2)),
                Value(Decimal("0.00")),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            ),
        ).prefetch_related("members").order_by("name", "pk")

    @transaction.atomic
    def perform_create(self, serializer):
        group = serializer.save()
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=group,
            action="created",
            new_state=audit_snapshot(self.get_serializer(group).data),
        )


class GroupContributionViewSet(viewsets.ModelViewSet):
    serializer_class = GroupContributionSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "head", "options"]

    def get_queryset(self):
        return GroupContribution.objects.filter(
            group__members__user=self.request.user
        ).select_related("group", "member")

    @transaction.atomic
    def perform_create(self, serializer):
        contribution = serializer.save()
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=contribution.group,
            contribution=contribution,
            action="contribution_recorded",
            new_state=audit_snapshot(GroupContributionSerializer(contribution).data),
        )
