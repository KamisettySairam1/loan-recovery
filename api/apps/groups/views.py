from decimal import Decimal

from django.db import transaction
from django.db.models import Count, DecimalField, OuterRef, Prefetch, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework import permissions, viewsets
from rest_framework.exceptions import PermissionDenied

from apps.core.audit import audit_snapshot
from apps.core.lifecycle import versioned_queryset
from apps.core.versioning import (
    clone_version_row,
    lock_editable_version,
    soft_delete_record,
    update_version,
)
from .models import FinancialGroup, GroupAuditEvent, GroupContribution, GroupMember
from .serializers import GroupContributionSerializer, GroupSerializer


class GroupViewSet(viewsets.ModelViewSet):
    serializer_class = GroupSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        user = self.request.user
        contribution_total = (
            GroupContribution.objects.filter(
                group_id=OuterRef("pk"),
                is_active=True,
                is_current=True,
                is_deleted=False,
            )
            .values("group_id")
            .annotate(total=Sum("amount"))
            .values("total")
        )
        groups = FinancialGroup.objects.filter(
            Q(owner=user)
            | Q(
                members__user=user,
                members__is_active=True,
                members__is_current=True,
                members__is_deleted=False,
            )
        ).distinct().annotate(
            member_count=Count(
                "members",
                filter=Q(
                    members__is_active=True,
                    members__is_current=True,
                    members__is_deleted=False,
                ),
                distinct=True,
            ),
            total_contributed=Coalesce(
                Subquery(contribution_total, output_field=DecimalField(max_digits=14, decimal_places=2)),
                Value(Decimal("0.00")),
                output_field=DecimalField(max_digits=14, decimal_places=2),
            ),
        ).prefetch_related(
            Prefetch(
                "members",
                queryset=GroupMember.objects.filter(
                    is_active=True,
                    is_current=True,
                    is_deleted=False,
                ).order_by("joined_at", "pk"),
            )
        ).order_by("name", "pk")
        return versioned_queryset(groups, self.request.query_params, self.action)

    @transaction.atomic
    def perform_create(self, serializer):
        group = serializer.save()
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=group,
            action="created",
            new_state=audit_snapshot(self.get_serializer(group).data),
        )

    @transaction.atomic
    def perform_update(self, serializer):
        group = self.get_queryset().select_for_update().get(
            pk=serializer.instance.pk
        )
        if group.owner_id != self.request.user.id:
            raise PermissionDenied("Only the group owner can update this group.")
        serializer.instance = group
        previous_state = audit_snapshot(self.get_serializer(group).data)
        members = list(
            GroupMember.objects.select_for_update().filter(
                group=group,
                is_active=True,
                is_current=True,
                is_deleted=False,
            )
        )
        contributions = list(
            GroupContribution.objects.select_for_update().filter(
                group=group,
                member__is_active=True,
                member__is_current=True,
                member__is_deleted=False,
                is_active=True,
                is_current=True,
                is_deleted=False,
            )
        )
        previous, group, action = update_version(serializer)
        if action == "unchanged":
            return
        if action == "updated" and group.id != previous.id:
            member_versions = {}
            for member in members:
                member.is_current = False
                member.save(update_fields=["is_current"])
                new_member = clone_version_row(member, group=group)
                new_member.save(force_insert=True)
                member_versions[member.id] = new_member
            for contribution in contributions:
                new_member = member_versions.get(contribution.member_id)
                if new_member is None:
                    continue
                contribution.is_current = False
                contribution.save(update_fields=["is_current"])
                new_contribution = clone_version_row(
                    contribution,
                    group=group,
                    member=new_member,
                )
                new_contribution.save(force_insert=True)
        group = self.get_queryset().get(pk=group.pk)
        serializer.instance = group
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=group,
            action=action,
            previous_state=previous_state,
            new_state=audit_snapshot(self.get_serializer(group).data),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        if instance.owner_id != self.request.user.id:
            raise PermissionDenied("Only the group owner can remove this group.")
        previous_state = audit_snapshot(self.get_serializer(instance).data)
        instance = soft_delete_record(instance)
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=instance,
            action="deleted",
            previous_state=previous_state,
            new_state={"is_active": False, "is_current": False, "is_deleted": True},
        )


class GroupContributionViewSet(viewsets.ModelViewSet):
    serializer_class = GroupContributionSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        contributions = GroupContribution.objects.filter(
            group__members__user=self.request.user,
            group__members__is_active=True,
            group__members__is_current=True,
            group__members__is_deleted=False,
            group__is_active=True,
            group__is_current=True,
            group__is_deleted=False,
        ).select_related("group", "member").distinct()
        return versioned_queryset(
            contributions,
            self.request.query_params,
            self.action,
        )

    @transaction.atomic
    def perform_create(self, serializer):
        contribution = serializer.save(
            is_active=True,
            is_current=True,
            is_deleted=False,
        )
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=contribution.group,
            contribution=contribution,
            action="contribution_recorded",
            new_state=audit_snapshot(GroupContributionSerializer(contribution).data),
        )

    @transaction.atomic
    def perform_update(self, serializer):
        contribution = lock_editable_version(serializer.instance)
        self._check_contribution_access(contribution)
        previous_state = audit_snapshot(
            GroupContributionSerializer(contribution).data
        )
        previous, contribution, action = update_version(serializer)
        if action == "unchanged":
            return
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=contribution.group,
            contribution=contribution,
            action=f"contribution_{action}",
            previous_state=previous_state,
            new_state=audit_snapshot(GroupContributionSerializer(contribution).data),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        self._check_contribution_access(instance)
        previous_state = audit_snapshot(GroupContributionSerializer(instance).data)
        instance = soft_delete_record(instance)
        GroupAuditEvent.objects.create(
            user=self.request.user,
            group=instance.group,
            contribution=instance,
            action="contribution_deleted",
            previous_state=previous_state,
            new_state={"is_active": False, "is_current": False, "is_deleted": True},
        )

    def _check_contribution_access(self, contribution):
        if (
            contribution.member.user_id != self.request.user.id
            and contribution.group.owner_id != self.request.user.id
        ):
            raise PermissionDenied(
                "Only the contributor or group owner can update this contribution."
            )
