from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from .defaults import DEFAULT_FEATURES
from .models import AppFeature

User = get_user_model()


class FeatureConfigApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="feature_tester",
            email="feature_tester@example.com",
            password="StrongPassword!123",
        )
        call_command("seed_features", stdout=StringIO())

    def test_anonymous_receives_only_public_features(self):
        response = self.client.get("/api/v1/features/")
        self.assertEqual(response.status_code, 200)
        features = response.data["features"]
        self.assertIn("brand", features)
        self.assertIn("google_auth", features)
        self.assertNotIn("loans", features)
        self.assertNotIn("recovery", features)
        self.assertNotIn("settings", features)
        for item in features.values():
            self.assertTrue(item["is_public"])

    def test_authenticated_receives_all_features(self):
        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/v1/features/")
        self.assertEqual(response.status_code, 200)
        features = response.data["features"]
        self.assertEqual(len(features), len(DEFAULT_FEATURES))
        for item in DEFAULT_FEATURES:
            self.assertIn(item["feature_key"], features)

    def test_partial_db_config_overrides_while_preserving_fallbacks(self):
        loans = AppFeature.objects.get(feature_key="loans")
        loans.config = {"display_name": "Lending Book", "title": "My Lending Book"}
        loans.save(update_fields=["config", "updated_at"])

        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/v1/features/")
        self.assertEqual(response.status_code, 200)
        loans_cfg = response.data["features"]["loans"]["config"]
        self.assertEqual(loans_cfg["display_name"], "Lending Book")
        self.assertEqual(loans_cfg["title"], "My Lending Book")
        # Missing keys fall back to canonical defaults
        self.assertEqual(loans_cfg["route"], "/loans")
        self.assertEqual(loans_cfg["icon"], "▤")
        self.assertEqual(loans_cfg["eyebrow"], "YOUR COMMITMENTS")
        self.assertEqual(loans_cfg["create_label"], "Add loan")

    def test_disabled_flag_is_respected(self):
        recovery = AppFeature.objects.get(feature_key="recovery")
        recovery.is_enabled = False
        recovery.save(update_fields=["is_enabled", "updated_at"])

        self.client.force_authenticate(user=self.user)
        response = self.client.get("/api/v1/features/")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["features"]["recovery"]["is_enabled"])

    def test_db_failure_falls_back_to_defaults_safely(self):
        self.client.force_authenticate(user=self.user)
        with patch.object(AppFeature.objects, "all", side_effect=RuntimeError("db down")):
            response = self.client.get("/api/v1/features/")
        self.assertEqual(response.status_code, 200)
        features = response.data["features"]
        self.assertEqual(len(features), len(DEFAULT_FEATURES))
        self.assertEqual(features["brand"]["config"]["display_name"], "DhanSetu")
