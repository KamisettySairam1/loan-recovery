from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import FinancialGroup, GroupAuditEvent, GroupContribution, GroupMember


class GroupApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="group-owner",
            password="Secure-test-123",
        )
        self.other_user = get_user_model().objects.create_user(
            username="group-other",
            password="Secure-test-123",
        )
        self.client.force_login(self.user)

    def test_group_list_is_private_to_members(self):
        FinancialGroup.objects.create(owner=self.other_user, name="Private group")
        response = self.client.get(reverse("groups:group-list"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 0)

    def test_creating_group_adds_owner_membership(self):
        response = self.client.post(
            reverse("groups:group-list"),
            {"name": "Household", "purpose": "Shared household costs"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["member_count"], 1)
        self.assertEqual(response.json()["total_contributed"], "0.00")
        group = FinancialGroup.objects.get(name="Household")
        membership = GroupMember.objects.get(group=group, user=self.user)
        self.assertEqual(membership.role, GroupMember.Role.OWNER)
        self.assertEqual(GroupAuditEvent.objects.filter(group=group).count(), 1)

    def test_contribution_creation_is_audited(self):
        group = FinancialGroup.objects.create(owner=self.user, name="Travel")
        GroupMember.objects.create(
            group=group,
            user=self.user,
            display_name="Owner",
            role=GroupMember.Role.OWNER,
        )
        response = self.client.post(
            reverse("groups:contribution-list"),
            {
                "group": str(group.id),
                "amount": "125.50",
                "note": "Transport",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(GroupContribution.objects.filter(group=group).count(), 1)
        self.assertEqual(
            GroupAuditEvent.objects.filter(
                group=group,
                action="contribution_recorded",
            ).count(),
            1,
        )

    def test_group_delete_is_soft_and_audited(self):
        group = FinancialGroup.objects.create(owner=self.user, name="Weekend trip")

        response = self.client.delete(
            reverse("groups:group-detail", args=[group.id])
        )

        self.assertEqual(response.status_code, 204)
        group.refresh_from_db()
        self.assertTrue(group.is_deleted)
        self.assertFalse(group.is_active)
        self.assertFalse(group.is_current)
        self.assertEqual(
            self.client.get(reverse("groups:group-list")).json()["count"],
            0,
        )
        self.assertTrue(
            GroupAuditEvent.objects.filter(group=group, action="deleted").exists()
        )

    def test_group_update_versions_group_members_and_contributions(self):
        group = FinancialGroup.objects.create(owner=self.user, name="Travel")
        member = GroupMember.objects.create(
            group=group,
            user=self.user,
            display_name="Owner",
            role=GroupMember.Role.OWNER,
        )
        contribution = GroupContribution.objects.create(
            group=group,
            member=member,
            amount=Decimal("100.00"),
        )

        response = self.client.patch(
            reverse("groups:group-detail", args=[group.id]),
            {"name": "Annual travel"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        updated_group = FinancialGroup.objects.get(id=response.json()["id"])
        updated_member = GroupMember.objects.get(group=updated_group)
        updated_contribution = GroupContribution.objects.get(group=updated_group)
        group.refresh_from_db()
        member.refresh_from_db()
        contribution.refresh_from_db()

        self.assertNotEqual(updated_group.id, group.id)
        self.assertEqual(updated_group.record_id, group.record_id)
        self.assertEqual(updated_group.version_number, group.version_number + 1)
        self.assertTrue(group.is_active)
        self.assertFalse(group.is_current)
        self.assertFalse(group.is_deleted)
        self.assertEqual(updated_member.record_id, member.record_id)
        self.assertEqual(updated_member.version_number, member.version_number + 1)
        self.assertEqual(updated_member.group_id, updated_group.id)
        self.assertFalse(member.is_current)
        self.assertEqual(updated_contribution.record_id, contribution.record_id)
        self.assertEqual(
            updated_contribution.version_number,
            contribution.version_number + 1,
        )
        self.assertEqual(updated_contribution.group_id, updated_group.id)
        self.assertEqual(updated_contribution.member_id, updated_member.id)
        self.assertFalse(contribution.is_current)

    def test_contribution_delete_is_soft_and_audited(self):
        group = FinancialGroup.objects.create(owner=self.user, name="Travel")
        member = GroupMember.objects.create(
            group=group,
            user=self.user,
            display_name="Owner",
            role=GroupMember.Role.OWNER,
        )
        contribution = GroupContribution.objects.create(
            group=group,
            member=member,
            amount=Decimal("100.00"),
        )

        response = self.client.delete(
            reverse("groups:contribution-detail", args=[contribution.id])
        )

        self.assertEqual(response.status_code, 204)
        contribution.refresh_from_db()
        self.assertTrue(contribution.is_deleted)
        self.assertFalse(contribution.is_active)
        self.assertFalse(contribution.is_current)
        self.assertTrue(
            GroupAuditEvent.objects.filter(
                contribution=contribution,
                action="contribution_deleted",
            ).exists()
        )

    def test_contributions_must_be_positive(self):
        group = FinancialGroup.objects.create(owner=self.user, name="Travel")
        membership = GroupMember.objects.create(
            group=group,
            user=self.user,
            display_name="Owner",
            role=GroupMember.Role.OWNER,
        )
        response = self.client.post(
            reverse("groups:contribution-list"),
            {
                "group": str(group.id),
                "member": str(membership.id),
                "amount": "0.00",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
