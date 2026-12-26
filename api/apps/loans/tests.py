from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Loan, LoanAuditEvent


class LoanApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="loan-owner",
            password="Secure-test-123",
        )
        self.other_user = get_user_model().objects.create_user(
            username="other-owner",
            password="Secure-test-123",
        )
        self.client.force_login(self.user)

    def test_list_is_scoped_to_current_user(self):
        Loan.objects.create(
            user=self.user,
            counterparty_name="Aarav Sharma",
            direction=Loan.Direction.LENT,
            principal=Decimal("1000.00"),
            outstanding=Decimal("1000.00"),
            due_date="2027-01-15",
        )
        Loan.objects.create(
            user=self.other_user,
            counterparty_name="Meera Patel",
            direction=Loan.Direction.BORROWED,
            principal=Decimal("2000.00"),
            outstanding=Decimal("2000.00"),
            due_date="2027-02-15",
        )
        response = self.client.get(reverse("loans:loan-list"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 1)

    def test_create_initializes_outstanding_principal(self):
        response = self.client.post(
            reverse("loans:loan-list"),
            {
                "counterparty_name": "Aarav Sharma",
                "direction": "lent",
                "principal": "1000.00",
                "due_date": "2027-01-15",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["outstanding"], "1000.00")
        self.assertEqual(LoanAuditEvent.objects.filter(user=self.user).count(), 1)

    def test_lifecycle_updates_and_delete_are_audited(self):
        loan = Loan.objects.create(
            user=self.user,
            counterparty_name="Aarav Sharma",
            direction=Loan.Direction.LENT,
            principal=Decimal("1000.00"),
            outstanding=Decimal("1000.00"),
            due_date="2027-01-15",
        )

        disabled = self.client.patch(
            reverse("loans:loan-detail", args=[loan.id]),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(disabled.status_code, 200)
        self.assertFalse(disabled.json()["is_active"])
        self.assertEqual(
            self.client.get(reverse("loans:loan-list"), {"is_active": "false"}).json()["count"],
            1,
        )

        deleted = self.client.delete(reverse("loans:loan-detail", args=[loan.id]))
        self.assertEqual(deleted.status_code, 204)
        loan.refresh_from_db()
        self.assertTrue(loan.is_deleted)
        self.assertFalse(loan.is_active)
        self.assertFalse(loan.is_current)
        self.assertEqual(
            list(LoanAuditEvent.objects.filter(loan=loan).values_list("action", flat=True)),
            ["disabled", "deleted"],
        )

    def test_update_versions_loan_with_same_reference_and_skips_duplicate_disable(self):
        created = self.client.post(
            reverse("loans:loan-list"),
            {
                "counterparty_name": "Aarav Sharma",
                "direction": "lent",
                "principal": "1000.00",
                "due_date": "2027-01-15",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        original_id = created.json()["id"]
        reference = created.json()["reference"]

        updated = self.client.patch(
            reverse("loans:loan-detail", args=[original_id]),
            {"counterparty_name": "Aarav S."},
            format="json",
        )
        self.assertEqual(updated.status_code, 200)
        self.assertNotEqual(updated.json()["id"], original_id)
        self.assertEqual(updated.json()["reference"], reference)
        self.assertEqual(updated.json()["version_number"], 2)

        updated_id = updated.json()["id"]
        first_disable = self.client.patch(
            reverse("loans:loan-detail", args=[updated_id]),
            {"is_active": False},
            format="json",
        )
        second_disable = self.client.patch(
            reverse("loans:loan-detail", args=[updated_id]),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(first_disable.status_code, 200)
        self.assertEqual(second_disable.status_code, 200)
        self.assertEqual(
            LoanAuditEvent.objects.filter(loan_id=updated_id, action="disabled").count(),
            1,
        )
