from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.finance.models import FinanceAccount, FinanceTransaction
from apps.loans.models import Loan


class FinancialSummaryTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="report-owner",
            password="Secure-test-123",
        )
        self.client.force_login(self.user)

    def test_summary_aggregates_financial_records_by_kind(self):
        FinanceAccount.objects.create(
            user=self.user,
            name="Cash",
            balance=Decimal("125.00"),
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.INCOME,
            amount=Decimal("500.00"),
            category="salary",
            description="Salary",
            transaction_date="2026-12-10",
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("100.00"),
            category="food",
            description="Groceries",
            transaction_date="2026-12-11",
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.INCOME,
            amount=Decimal("900.00"),
            category="business",
            description="Deleted income",
            transaction_date="2026-12-12",
            is_deleted=True,
        )
        Loan.objects.create(
            user=self.user,
            counterparty_name="Aarav Sharma",
            direction=Loan.Direction.LENT,
            principal=Decimal("200.00"),
            outstanding=Decimal("150.00"),
            due_date="2027-01-15",
        )

        response = self.client.get(reverse("reports:summary"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["income"], "500.00")
        self.assertEqual(response.json()["expenses"], "100.00")
        self.assertEqual(response.json()["balance"], "125.00")
        self.assertEqual(response.json()["lent"], "150.00")
        self.assertEqual(response.json()["cash_flow"], "400.00")
        self.assertEqual(response.json()["net_position"], "275.00")
        self.assertEqual(response.json()["savings_rate"], "80.00")
        self.assertEqual(
            response.json()["category_breakdown"],
            [{"category": "food", "amount": "100.00"}],
        )
        self.assertEqual(len(response.json()["monthly_cash_flow"]), 6)
