import calendar
from datetime import date, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.finance.models import (
    FinanceAccount,
    FinanceTransaction,
    FinancialAuditEvent,
)
from apps.groups.models import (
    FinancialGroup,
    GroupAuditEvent,
    GroupContribution,
    GroupMember,
)
from apps.loans.models import Loan, LoanAuditEvent


def shift_month(value: date, months: int) -> date:
    month_index = value.year * 12 + value.month - 1 + months
    year, month = divmod(month_index, 12)
    month += 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


class Command(BaseCommand):
    help = "Load synthetic financial records for a local development account."

    def add_arguments(self, parser):
        parser.add_argument("--username", required=True)

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError(
                "Local sample data can only be loaded when DEBUG is enabled."
            )

        username = options["username"]
        try:
            user = get_user_model().objects.get(username=username)
        except get_user_model().DoesNotExist as error:
            raise CommandError(
                f"No account exists for username '{username}'."
            ) from error

        self._create_accounts(user)
        self._create_transactions(user)
        self._create_loans(user)
        self._create_group(user)
        self.stdout.write(
            self.style.SUCCESS(f"Local sample data is ready for '{username}'.")
        )

    def _create_accounts(self, user):
        accounts = (
            ("Sample everyday account", FinanceAccount.AccountType.BANK, "118250.00"),
            ("Sample cash", FinanceAccount.AccountType.CASH, "8450.00"),
        )
        for name, account_type, balance in accounts:
            FinanceAccount.objects.get_or_create(
                user=user,
                name=name,
                defaults={
                    "account_type": account_type,
                    "balance": Decimal(balance),
                },
            )

    def _create_transactions(self, user):
        today = timezone.localdate()
        monthly_entries = (
            (FinanceTransaction.Kind.INCOME, "Salary", "Monthly salary", "82500.00"),
            (FinanceTransaction.Kind.EXPENSE, "Housing", "Rent", "25000.00"),
            (FinanceTransaction.Kind.EXPENSE, "Food", "Groceries", "12800.00"),
            (FinanceTransaction.Kind.EXPENSE, "Utilities", "Utilities", "4200.00"),
        )

        for months_ago in range(5, -1, -1):
            month = shift_month(today.replace(day=1), -months_ago)
            for index, (kind, category, label, amount) in enumerate(monthly_entries):
                transaction_date = min(month.replace(day=3 + index * 5), today)
                key = (
                    f"local-sample-{kind}-{label.lower()}-"
                    f"{month.year}-{month.month:02d}"
                )
                record, created = FinanceTransaction.objects.get_or_create(
                    user=user,
                    idempotency_key=key,
                    defaults={
                        "kind": kind,
                        "amount": Decimal(amount),
                        "category": category,
                        "description": f"[Sample] {label}",
                        "transaction_date": transaction_date,
                    },
                )
                if created:
                    FinancialAuditEvent.objects.create(
                        user=user,
                        transaction=record,
                        action="created",
                        new_state={
                            "description": record.description,
                            "amount": str(record.amount),
                            "transaction_date": record.transaction_date.isoformat(),
                        },
                    )

    def _create_loans(self, user):
        today = timezone.localdate()
        loans = (
            ("Sample borrower", Loan.Direction.LENT, "25000.00", "18000.00", 30),
            ("Sample lender", Loan.Direction.BORROWED, "12000.00", "7500.00", 60),
        )
        for name, direction, principal, outstanding, due_in_days in loans:
            loan, created = Loan.objects.get_or_create(
                user=user,
                counterparty_name=name,
                direction=direction,
                defaults={
                    "principal": Decimal(principal),
                    "outstanding": Decimal(outstanding),
                    "due_date": today + timedelta(days=due_in_days),
                },
            )
            if created:
                LoanAuditEvent.objects.create(
                    user=user,
                    loan=loan,
                    action="created",
                    new_state={
                        "counterparty_name": loan.counterparty_name,
                        "principal": str(loan.principal),
                        "outstanding": str(loan.outstanding),
                        "direction": loan.direction,
                    },
                )

    def _create_group(self, user):
        group, group_created = FinancialGroup.objects.get_or_create(
            owner=user,
            name="[Sample] Household fund",
            defaults={
                "purpose": "Shared household expenses",
                "settlement_due": timezone.localdate() + timedelta(days=14),
            },
        )
        member, _ = GroupMember.objects.get_or_create(
            group=group,
            user=user,
            defaults={
                "display_name": user.get_full_name() or user.get_username(),
                "role": GroupMember.Role.OWNER,
            },
        )
        if group_created:
            GroupAuditEvent.objects.create(
                user=user,
                group=group,
                action="created",
                new_state={"name": group.name, "purpose": group.purpose},
            )

        contributions = (
            ("3500.00", "Shared utilities"),
            ("6200.00", "Household groceries"),
            ("2800.00", "Home supplies"),
        )
        for amount, note in contributions:
            contribution, created = GroupContribution.objects.get_or_create(
                group=group,
                member=member,
                note=f"[Sample] {note}",
                defaults={"amount": Decimal(amount)},
            )
            if created:
                GroupAuditEvent.objects.create(
                    user=user,
                    group=group,
                    contribution=contribution,
                    action="contribution_recorded",
                    new_state={
                        "note": contribution.note,
                        "amount": str(contribution.amount),
                    },
                )
