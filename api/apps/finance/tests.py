from decimal import Decimal

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAsset,
    FinancialAuditEvent,
    FinancialGoal,
    MonthlyBudget,
)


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

    def test_update_creates_a_version_and_records_audit_states(self):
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
        updated_record = FinanceTransaction.objects.get(id=response.json()["id"])
        self.assertNotEqual(updated_record.id, record.id)
        self.assertEqual(updated_record.record_id, record.record_id)
        self.assertEqual(updated_record.version_number, record.version_number + 1)
        self.assertTrue(updated_record.is_active)
        self.assertTrue(updated_record.is_current)
        self.assertFalse(updated_record.is_deleted)
        record.refresh_from_db()
        self.assertEqual(record.amount, Decimal("125.50"))
        self.assertEqual(record.description, "Groceries")
        self.assertTrue(record.is_active)
        self.assertFalse(record.is_current)
        self.assertFalse(record.is_deleted)
        audit_event = FinancialAuditEvent.objects.get(transaction=updated_record)
        self.assertEqual(audit_event.action, "updated")
        self.assertEqual(audit_event.previous_state["amount"], "125.50")
        self.assertEqual(audit_event.new_state["amount"], "150.00")
        historical_update = self.client.patch(
            reverse("finance:transaction-detail", args=[record.id]),
            {"amount": "175.00"},
            format="json",
        )
        self.assertEqual(historical_update.status_code, 404)

    def test_disabled_transaction_is_reenabled_as_a_new_version(self):
        record = FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("125.50"),
            category="food",
            description="Groceries",
            transaction_date="2026-12-19",
        )
        disabled = self.client.patch(
            reverse("finance:transaction-detail", args=[record.id]),
            {"is_active": False},
            format="json",
        )

        self.assertEqual(disabled.status_code, 200)
        record.refresh_from_db()
        self.assertFalse(record.is_active)
        self.assertFalse(record.is_current)
        self.assertFalse(record.is_deleted)

        enabled = self.client.patch(
            reverse("finance:transaction-detail", args=[record.id]),
            {"is_active": True},
            format="json",
        )

        self.assertEqual(enabled.status_code, 200)
        enabled_record = FinanceTransaction.objects.get(id=enabled.json()["id"])
        self.assertNotEqual(enabled_record.id, record.id)
        self.assertEqual(enabled_record.record_id, record.record_id)
        self.assertEqual(enabled_record.version_number, record.version_number + 1)
        self.assertTrue(enabled_record.is_active)
        self.assertTrue(enabled_record.is_current)
        self.assertFalse(enabled_record.is_deleted)

    def test_lifecycle_filters_and_soft_delete_flags_are_consistent(self):
        record = FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("125.50"),
            category="food",
            description="Groceries",
            transaction_date="2026-12-19",
        )

        disabled = self.client.patch(
            reverse("finance:transaction-detail", args=[record.id]),
            {"is_active": False, "is_current": False},
            format="json",
        )

        self.assertEqual(disabled.status_code, 200)
        self.assertFalse(disabled.json()["is_active"])
        self.assertFalse(disabled.json()["is_current"])
        self.assertEqual(
            self.client.get(
                reverse("finance:transaction-list"),
                {"is_active": "false", "is_current": "false"},
            ).json()["count"],
            1,
        )

        deleted = self.client.delete(
            reverse("finance:transaction-detail", args=[record.id])
        )

        self.assertEqual(deleted.status_code, 204)
        record.refresh_from_db()
        self.assertTrue(record.is_deleted)
        self.assertFalse(record.is_active)
        self.assertFalse(record.is_current)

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
        self.assertFalse(record.is_active)
        self.assertFalse(record.is_current)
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

    def test_assets_are_scoped_audited_and_soft_deleted(self):
        response = self.client.post(
            reverse("finance:asset-list"),
            {
                "name": "Emergency savings",
                "asset_type": "bank",
                "value": "25000.00",
                "as_of_date": "2026-12-20",
                "description": "Savings account balance",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        asset = FinancialAsset.objects.get(id=response.json()["id"])
        audit_event = FinancialAuditEvent.objects.get(entity_id=asset.id)
        self.assertEqual(audit_event.action, "created")
        self.assertEqual(audit_event.new_state["value"], "25000.00")

        other_user = get_user_model().objects.create_user(
            username="finance-assets-private",
            password="Test-password-123",
        )
        self.client.force_login(other_user)
        private_detail = self.client.get(
            reverse("finance:asset-detail", args=[asset.id])
        )
        self.assertEqual(private_detail.status_code, 404)

        self.client.force_login(self.user)
        deleted = self.client.delete(
            reverse("finance:asset-detail", args=[asset.id])
        )
        self.assertEqual(deleted.status_code, 204)
        asset.refresh_from_db()
        self.assertTrue(asset.is_deleted)
        self.assertEqual(
            self.client.get(reverse("finance:asset-list")).json()["count"],
            0,
        )
        self.assertEqual(
            FinancialAuditEvent.objects.filter(entity_id=asset.id).count(),
            2,
        )

    def test_budget_requires_month_start_and_rejects_duplicate_category(self):
        payload = {
            "month": "2026-12-01",
            "category": "food",
            "limit_amount": "12000.00",
        }
        created = self.client.post(
            reverse("finance:budget-list"),
            payload,
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        self.assertEqual(MonthlyBudget.objects.filter(user=self.user).count(), 1)

        duplicate = self.client.post(
            reverse("finance:budget-list"),
            payload,
            format="json",
        )
        self.assertEqual(duplicate.status_code, 400)
        invalid_month = self.client.post(
            reverse("finance:budget-list"),
            {**payload, "category": "transport", "month": "2026-12-20"},
            format="json",
        )
        self.assertEqual(invalid_month.status_code, 400)

    def test_budget_actual_spending_uses_active_matching_expenses_only(self):
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("2500.00"),
            category="food",
            description="Groceries",
            transaction_date="2026-12-12",
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("700.00"),
            category="transport",
            description="Travel",
            transaction_date="2026-12-13",
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("3000.00"),
            category="food",
            description="Deleted groceries",
            transaction_date="2026-12-14",
            is_active=False,
            is_current=False,
            is_deleted=True,
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("500.00"),
            category="food",
            description="Disabled groceries",
            transaction_date="2026-12-15",
            is_active=False,
            is_current=False,
        )
        FinanceTransaction.objects.create(
            user=self.user,
            kind=FinanceTransaction.Kind.EXPENSE,
            amount=Decimal("750.00"),
            category="food",
            description="Previous groceries",
            transaction_date="2026-12-16",
            is_current=False,
        )
        self.client.post(
            reverse("finance:budget-list"),
            {
                "month": "2026-12-01",
                "category": "food",
                "limit_amount": "12000.00",
            },
            format="json",
        )

        response = self.client.get(reverse("finance:budget-list"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["results"][0]["actual_spending"], "2500.00")

    def test_goal_rejects_progress_above_target(self):
        response = self.client.post(
            reverse("finance:goal-list"),
            {
                "name": "Emergency fund",
                "target_amount": "10000.00",
                "current_amount": "11000.00",
                "status": "active",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_disabled_budget_cannot_be_reenabled_if_duplicate_exists(self):
        first = self.client.post(
            reverse("finance:budget-list"),
            {
                "month": "2026-12-01",
                "category": "food",
                "limit_amount": "5000.00",
            },
            format="json",
        )
        self.assertEqual(first.status_code, 201)
        first_id = first.json()["id"]

        disabled = self.client.patch(
            reverse("finance:budget-detail", args=[first_id]),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(disabled.status_code, 200)
        self.assertFalse(disabled.json()["is_active"])

        replacement = self.client.post(
            reverse("finance:budget-list"),
            {
                "month": "2026-12-01",
                "category": "food",
                "limit_amount": "7000.00",
            },
            format="json",
        )
        self.assertEqual(replacement.status_code, 201)

        reenable = self.client.patch(
            reverse("finance:budget-detail", args=[first_id]),
            {"is_active": True},
            format="json",
        )
        self.assertEqual(reenable.status_code, 400)
