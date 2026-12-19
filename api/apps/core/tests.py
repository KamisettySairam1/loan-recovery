from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db.models import Sum
from django.test import TestCase
from django.test import override_settings
from django.urls import reverse

from apps.finance.models import FinanceAccount, FinanceTransaction
from apps.groups.models import FinancialGroup, GroupContribution
from apps.loans.models import Loan


class HealthCheckTests(TestCase):
    def test_health_check_returns_ok(self):
        response = self.client.get(reverse("core:health"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    def test_health_check_rejects_non_get_methods(self):
        response = self.client.post(reverse("core:health"))

        self.assertEqual(response.status_code, 405)


class LocalSampleDataCommandTests(TestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="sample-data-user",
            password="Secure-test-123",
        )

    @override_settings(DEBUG=True)
    def test_command_seeds_user_scoped_data_idempotently(self):
        call_command("load_local_sample_data", username=self.user.username)
        call_command("load_local_sample_data", username=self.user.username)

        self.assertEqual(FinanceAccount.objects.filter(user=self.user).count(), 2)
        self.assertEqual(
            FinanceTransaction.objects.filter(user=self.user).count(),
            24,
        )
        self.assertEqual(Loan.objects.filter(user=self.user).count(), 2)
        self.assertEqual(FinancialGroup.objects.filter(owner=self.user).count(), 1)
        self.assertEqual(GroupContribution.objects.count(), 3)
        self.assertEqual(
            FinanceTransaction.objects.filter(
                user=self.user,
                kind=FinanceTransaction.Kind.INCOME,
            ).aggregate(total=Sum("amount"))["total"],
            Decimal("495000.00"),
        )
        self.client.force_login(self.user)
        summary = self.client.get(reverse("reports:summary")).json()
        self.assertEqual(summary["income"], "82500.00")
        self.assertEqual(summary["expenses"], "42000.00")
        self.assertEqual(summary["balance"], "126700.00")
        self.assertEqual(summary["lent"], "18000.00")
        self.assertEqual(summary["borrowed"], "7500.00")
        self.assertEqual(summary["net_position"], "137200.00")
        self.assertEqual(summary["savings_rate"], "49.09")
        self.assertEqual(len(summary["monthly_cash_flow"]), 6)

    @override_settings(DEBUG=False)
    def test_command_refuses_to_run_without_debug(self):
        with self.assertRaises(CommandError):
            call_command("load_local_sample_data", username=self.user.username)
