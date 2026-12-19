from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import FinanceTransaction, FinancialAuditEvent


class FinanceTransactionTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="finance-user",
            password="Test-password-123",
        )
        self.client.force_login(self.user)

    def test_transaction_is_scoped_to_authenticated_user(self):
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.INCOME,
            amount=Decimal("30000.00"),
            category="salary",
            description="Salary",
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
