from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import FinanceAccount, FinanceTransaction, FinancialAuditEvent


class FinanceTransactionTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="finance-user",
            password="Test-password-123",
        )
        self.client.force_login(self.user)

    def test_transaction_is_scoped_to_authenticated_user(self):
        other_user = get_user_model().objects.create_user(
            username="finance-private",
            password="Test-password-123",
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.INCOME,
            amount=Decimal("30000.00"),
            category="salary",
            description="Salary",
            transaction_date="2026-12-01",
        )
        FinanceTransaction.objects.create(
            user=other_user,
            kind=FinanceTransaction.Kind.INCOME,
            amount=Decimal("90000.00"),
            category="salary",
            description="Private salary",
            transaction_date="2026-12-01",
        )
        response = self.client.get(
            reverse("finance:transaction-list"),
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 1)

    def test_rejects_non_positive_amount(self):
        response = self.client.post(
            reverse("finance:transaction-list"),
            {
                "kind": "expense",
                "amount": "0",
                "category": "food",
                "description": "Invalid",
                "transaction_date": "2026-12-19",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_create_is_idempotent_and_appends_audit_event(self):
        payload = {
            "kind": "expense",
            "amount": "125.50",
            "category": "food",
            "description": "Groceries",
            "transaction_date": "2026-12-19",
            "idempotency_key": "groceries-1",
        }
        first = self.client.post(
            reverse("finance:transaction-list"),
            payload,
            format="json",
        )
        second = self.client.post(
            reverse("finance:transaction-list"),
            payload,
            format="json",
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(FinanceTransaction.objects.filter(user=self.user).count(), 1)
        self.assertEqual(FinancialAuditEvent.objects.filter(user=self.user).count(), 1)

    def test_update_changes_owned_transaction_and_records_audit_states(self):
        record = FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("125.50"),
            category="food",
            description="Groceries",
            transaction_date="2026-12-19",
        )

        response = self.client.patch(
            reverse("finance:transaction-detail", args=[record.id]),
            {"amount": "150.00", "description": "Weekly groceries"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        record.refresh_from_db()
        self.assertEqual(record.amount, Decimal("150.00"))
        self.assertEqual(record.description, "Weekly groceries")
        audit_event = FinancialAuditEvent.objects.get(transaction=record)
        self.assertEqual(audit_event.action, "updated")
        self.assertEqual(audit_event.previous_state["amount"], "125.50")
        self.assertEqual(audit_event.new_state["amount"], "150.00")

    def test_delete_hides_transaction_and_preserves_audit_history(self):
        record = FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("125.50"),
            category="food",
            description="Groceries",
            transaction_date="2026-12-19",
        )
        other_user = get_user_model().objects.create_user(
            username="finance-delete-private",
            password="Test-password-123",
        )
        private_record = FinanceTransaction.objects.create(
            user=other_user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("90.00"),
            category="food",
            description="Private groceries",
            transaction_date="2026-12-19",
        )

        response = self.client.delete(
            reverse("finance:transaction-detail", args=[record.id])
        )

        self.assertEqual(response.status_code, 204)
        record.refresh_from_db()
        self.assertTrue(record.is_deleted)
        audit_event = FinancialAuditEvent.objects.get(transaction=record)
        self.assertEqual(audit_event.action, "deleted")
        self.assertEqual(audit_event.previous_state["description"], "Groceries")
        self.assertEqual(
            self.client.get(reverse("finance:transaction-list")).json()["count"],
            0,
        )
        private_delete = self.client.delete(
            reverse("finance:transaction-detail", args=[private_record.id])
        )
        self.assertEqual(private_delete.status_code, 404)

    def test_account_records_are_scoped_to_current_user(self):
        other_user = get_user_model().objects.create_user(
            username="finance-other",
            password="Test-password-123",
        )
        FinanceAccount.objects.create(user=self.user, name="Cash", balance=Decimal("10.00"))
        FinanceAccount.objects.create(user=other_user, name="Private", balance=Decimal("90.00"))
        response = self.client.get(reverse("finance:account-list"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["count"], 1)
