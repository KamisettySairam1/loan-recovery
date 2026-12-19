from django.contrib.auth import get_user_model
from django.urls import reverse
from django.test import Client, TestCase
from rest_framework.test import APITestCase


class SessionAuthenticationTests(APITestCase):
    def test_registration_creates_a_session(self):
        response = self.client.post(
            reverse("accounts:register"),
            {
                "username": "new-member",
                "email": "member@example.test",
                "password": "Secure-test-password-412!",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["authenticated"], True)
        self.assertTrue(
            get_user_model().objects.filter(username="new-member").exists()
        )
        self.assertEqual(
            self.client.get(reverse("accounts:session")).json()["authenticated"],
            True,
        )

    def test_invalid_credentials_do_not_create_a_session(self):
        get_user_model().objects.create_user(
            username="existing-member",
            password="Secure-test-password-412!",
        )
        response = self.client.post(
            reverse("accounts:login"),
            {"username": "existing-member", "password": "incorrect"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            self.client.get(reverse("accounts:session")).json()["authenticated"],
            False,
        )


class CsrfSessionTests(TestCase):
    def test_registration_requires_a_valid_csrf_token(self):
        client = Client(enforce_csrf_checks=True)
        csrf_response = client.get(reverse("accounts:csrf"))
        csrf_token = csrf_response.json()["csrf_token"]

        rejected = client.post(
            reverse("accounts:register"),
            {
                "username": "csrf-member",
                "email": "csrf@example.test",
                "password": "Secure-test-password-412!",
            },
            content_type="application/json",
        )
        self.assertEqual(rejected.status_code, 403)

        accepted = client.post(
            reverse("accounts:register"),
            {
                "username": "csrf-member",
                "email": "csrf@example.test",
                "password": "Secure-test-password-412!",
            },
            content_type="application/json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(accepted.status_code, 201)

    def test_registration_works_after_logout_with_refreshed_csrf_token(self):
        client = Client(enforce_csrf_checks=True)
        csrf_token = client.get(reverse("accounts:csrf")).json()["csrf_token"]
        registration_data = {
            "username": "first-member",
            "email": "first@example.test",
            "password": "Secure-test-password-412!",
        }
        registered = client.post(
            reverse("accounts:register"),
            registration_data,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(registered.status_code, 201)

        authenticated_csrf_token = client.get(reverse("accounts:csrf")).json()[
            "csrf_token"
        ]
        logged_out = client.post(
            reverse("accounts:logout"),
            content_type="application/json",
            HTTP_X_CSRFTOKEN=authenticated_csrf_token,
        )
        self.assertEqual(logged_out.status_code, 204)

        next_registration = {
            "username": "second-member",
            "email": "second@example.test",
            "password": "Secure-test-password-412!",
        }
        refreshed_csrf_token = client.get(reverse("accounts:csrf")).json()[
            "csrf_token"
        ]
        accepted = client.post(
            reverse("accounts:register"),
            next_registration,
            content_type="application/json",
            HTTP_X_CSRFTOKEN=refreshed_csrf_token,
        )
        self.assertEqual(accepted.status_code, 201)
