from django.contrib.auth import get_user_model
from django.urls import reverse
from django.test import Client, TestCase
from django.test import override_settings
from rest_framework.test import APITestCase
from cryptography.fernet import Fernet


@override_settings(PAN_ENCRYPTION_KEY=Fernet.generate_key().decode("ascii"))
class SessionAuthenticationTests(APITestCase):
    def test_deleted_or_historical_users_are_deactivated(self):
        user = get_user_model().objects.create_user(
            username="lifecycle-member",
            password="Secure-test-password-412!",
        )

        user.is_deleted = True
        user.save(update_fields=["is_deleted"])

        user.refresh_from_db()
        self.assertFalse(user.is_active)
        self.assertTrue(user.is_deleted)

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

    def test_profile_update_and_password_change_require_authenticated_user(self):
        user = get_user_model().objects.create_user(
            username="profile-member",
            email="profile@example.test",
            password="Secure-test-password-412!",
        )
        self.client.force_login(user)

        updated_profile = self.client.patch(
            reverse("accounts:profile"),
            {
                "username": "profile-member",
                "email": "updated@example.test",
                "first_name": "Sample",
                "last_name": "Member",
                "mobile_number": "+15555550123",
                "annual_gross_income": "1000000.00",
                "monthly_take_home_income": "80000.00",
                "pan_number": "ABCDE1234F",
            },
            format="json",
        )
        self.assertEqual(updated_profile.status_code, 200)
        user.refresh_from_db()
        self.assertEqual(user.mobile_number, "+15555550123")
        self.assertEqual(user.annual_gross_income, 1000000)
        self.assertEqual(user.monthly_take_home_income, 80000)
        self.assertNotIn("ABCDE1234F", user.pan_encrypted)
        self.assertEqual(updated_profile.json()["pan_masked"], "******234F")
        self.assertTrue(updated_profile.json()["has_pan"])
        self.assertNotIn("pan_number", updated_profile.json())
        self.assertNotIn("pan_encrypted", updated_profile.json())

        changed_password = self.client.post(
            reverse("accounts:password-change"),
            {
                "current_password": "Secure-test-password-412!",
                "new_password": "Another-secure-test-password-98!",
            },
            format="json",
        )
        self.assertEqual(changed_password.status_code, 200)
        user.refresh_from_db()
        self.assertTrue(user.check_password("Another-secure-test-password-98!"))
        self.assertTrue(
            self.client.get(reverse("accounts:session")).json()["authenticated"]
        )

    def test_profile_requires_valid_unique_pan_without_returning_it(self):
        first_user = get_user_model().objects.create_user(
            username="pan-first",
            password="Secure-test-password-412!",
        )
        second_user = get_user_model().objects.create_user(
            username="pan-second",
            password="Secure-test-password-412!",
        )
        self.client.force_login(first_user)
        missing = self.client.patch(
            reverse("accounts:profile"),
            {"first_name": "Needs PAN"},
            format="json",
        )
        self.assertEqual(missing.status_code, 400)

        invalid = self.client.patch(
            reverse("accounts:profile"),
            {"pan_number": "not-a-pan"},
            format="json",
        )
        self.assertEqual(invalid.status_code, 400)

        saved = self.client.patch(
            reverse("accounts:profile"),
            {"pan_number": "ABCDE1234F"},
            format="json",
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["pan_masked"], "******234F")
        self.assertNotIn("ABCDE1234F", str(saved.json()))

        self.client.force_login(second_user)
        duplicate = self.client.patch(
            reverse("accounts:profile"),
            {"pan_number": "ABCDE1234F"},
            format="json",
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertEqual(second_user.pan_encrypted, "")

    @override_settings(PAN_ENCRYPTION_KEY="")
    def test_profile_rejects_pan_when_encryption_is_not_configured(self):
        user = get_user_model().objects.create_user(
            username="pan-key-missing",
            password="Secure-test-password-412!",
        )
        self.client.force_login(user)

        response = self.client.patch(
            reverse("accounts:profile"),
            {"pan_number": "ABCDE1234F"},
            format="json",
        )

        self.assertEqual(response.status_code, 503)
        user.refresh_from_db()
        self.assertEqual(user.pan_encrypted, "")

    def test_password_change_rejects_an_incorrect_current_password(self):
        user = get_user_model().objects.create_user(
            username="profile-password-member",
            password="Secure-test-password-412!",
        )
        self.client.force_login(user)

        response = self.client.post(
            reverse("accounts:password-change"),
            {
                "current_password": "wrong-password",
                "new_password": "Another-secure-test-password-98!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)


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
