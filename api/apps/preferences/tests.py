from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import UserPreference


class UserPreferenceTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="preference-owner",
            password="Secure-test-123",
        )
        self.client.force_login(self.user)

    def test_theme_defaults_to_light_and_can_be_updated(self):
        endpoint = reverse("preferences:theme")
        initial = self.client.get(endpoint)
        self.assertEqual(initial.status_code, 200)
        self.assertEqual(initial.json()["theme"], UserPreference.Theme.LIGHT)

        updated = self.client.patch(endpoint, {"theme": "dark"}, format="json")
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["theme"], UserPreference.Theme.DARK)
