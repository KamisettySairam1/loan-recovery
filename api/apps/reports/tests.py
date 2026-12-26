from datetime import date
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.finance.models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialLiability,
)
from apps.loans.models import Loan


class FinancialSummaryTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="report-owner",
            password="Secure-test-123",
        )
        self.client.force_login(self.user)
        self.user.annual_gross_income = Decimal("1000000.00")
        self.user.monthly_take_home_income = Decimal("80000.00")
        self.user.save(update_fields=["annual_gross_income", "monthly_take_home_income"])

    def test_estimated_surplus_uses_take_home_pay_minus_monthly_expenses(self):
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("35000.00"),
            category="housing",
            description="Monthly housing payment",
            transaction_date=date.today(),
        )

        response = self.client.get(reverse("reports:summary"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["monthly_take_home_income"], "80000.00")
        self.assertEqual(response.json()["expenses"], "35000.00")
        self.assertEqual(response.json()["estimated_monthly_surplus"], "45000.00")

    def test_summary_aggregates_financial_records_by_kind(self):
        FinanceAccount.objects.create(
            user=self.user,
            name="Cash",
            balance=Decimal("125.00"),
        )
        FinanceAccount.objects.create(
            user=self.user,
            name="Disabled account",
            balance=Decimal("900.00"),
            is_active=False,
            is_current=False,
        )
        FinancialAsset.objects.create(
            user=self.user,
            name="Fixed deposit",
            asset_type="fixed_deposit",
            value=Decimal("300.00"),
            as_of_date="2026-12-01",
        )
        FinancialAsset.objects.create(
            user=self.user,
            name="Previous asset value",
            asset_type="other",
            value=Decimal("900.00"),
            as_of_date="2026-11-01",
            is_current=False,
        )
        FinancialLiability.objects.create(
            user=self.user,
            name="Card balance",
            liability_type="credit_card",
            outstanding_amount=Decimal("75.00"),
        )
        FinancialLiability.objects.create(
            user=self.user,
            name="Disabled liability",
            liability_type="other",
            outstanding_amount=Decimal("900.00"),
            is_active=False,
            is_current=False,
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
            is_active=False,
            is_current=False,
            is_deleted=True,
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.INCOME,
            amount=Decimal("900.00"),
            category="business",
            description="Disabled income",
            transaction_date="2026-12-13",
            is_active=False,
            is_current=False,
        )
        Loan.objects.create(
            user=self.user,
            counterparty_name="Aarav Sharma",
            direction=Loan.Direction.LENT,
            principal=Decimal("200.00"),
            outstanding=Decimal("150.00"),
            due_date="2027-01-15",
        )
        Loan.objects.create(
            user=self.user,
            counterparty_name="Historical loan",
            direction=Loan.Direction.LENT,
            principal=Decimal("900.00"),
            outstanding=Decimal("900.00"),
            due_date="2027-01-15",
            is_current=False,
        )

        response = self.client.get(reverse("reports:summary"))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["income"], "500.00")
        self.assertEqual(response.json()["expenses"], "100.00")
        self.assertEqual(response.json()["balance"], "125.00")
        self.assertEqual(response.json()["assets"], "300.00")
        self.assertEqual(response.json()["liabilities"], "75.00")
        self.assertEqual(response.json()["lent"], "150.00")
        self.assertEqual(response.json()["cash_flow"], "400.00")
        self.assertEqual(response.json()["net_position"], "500.00")
        self.assertEqual(response.json()["savings_rate"], "80.00")
        self.assertEqual(response.json()["annual_gross_income"], "1000000.00")
        self.assertEqual(response.json()["monthly_take_home_income"], "80000.00")
        self.assertEqual(response.json()["estimated_monthly_surplus"], "79900.00")
        self.assertEqual(
            response.json()["category_breakdown"],
            [{"category": "food", "amount": "100.00"}],
        )
        self.assertEqual(len(response.json()["monthly_cash_flow"]), 6)
