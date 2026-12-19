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
