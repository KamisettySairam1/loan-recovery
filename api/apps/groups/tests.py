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
