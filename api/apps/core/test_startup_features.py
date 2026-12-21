from decimal import Decimal

from cryptography.fernet import Fernet
from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from apps.assistant.models import AssistantMessage
from apps.communications.models import CommunicationLog
from apps.finance.models import FinanceTransaction, TransactionApprovalEvent
from apps.marketplace.models import DirectMessage, MarketplacePost

TEST_KEY = Fernet.generate_key().decode("ascii")


@override_settings(
    PAN_ENCRYPTION_KEY=TEST_KEY,
    DATA_ENCRYPTION_KEY=TEST_KEY,
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    EMAIL_HOST="",
    DEBUG=True,
)
class StartupFeaturesTests(APITestCase):
    def setUp(self):
        user_model = get_user_model()
        self.alice = user_model.objects.create_user(
            username="alice",
            email="alice@example.test",
            first_name="Alice",
            password="Secure-test-password-1!",
        )
        self.bob = user_model.objects.create_user(
            username="bob",
            email="bob@example.test",
            first_name="Bob",
            password="Secure-test-password-1!",
        )
        self.client.force_login(self.alice)

    def test_profile_completion_and_google_config(self):
        session = self.client.get(reverse("accounts:session")).json()
        self.assertEqual(session["profile_completion"]["percentage"], 30)
        self.assertFalse(session["profile_completion"]["is_complete"])

        config = self.client.get(reverse("accounts:google-config")).json()
        self.assertIn("enabled", config)

    def test_two_party_transaction_approval_and_encrypted_comments(self):
        created = self.client.post(
            reverse("finance:transaction-list"),
            {
                "kind": "lent",
                "amount": "5000.00",
                "category": "other",
                "description": "Shared loan transfer",
                "transaction_date": "2026-12-21",
                "counterparty_username": "bob",
                "initiator_note": "Sent via UPI ref 12345",
            },
            format="json",
        )
        self.assertEqual(created.status_code, 201)
        tx_id = created.json()["id"]
        self.assertEqual(created.json()["approval_status"], "pending_approval")

        tx_db = FinanceTransaction.objects.get(id=tx_id)
        self.assertNotIn("UPI ref 12345", tx_db.initiator_note_encrypted)

        # Creator cannot self-approve
        self_decision = self.client.post(
            reverse("finance:transaction-decision", args=[tx_id]),
            {"decision": "approved", "comment": "self"},
            format="json",
        )
        self.assertEqual(self_decision.status_code, 403)

        # Counterparty rejects without comment -> 400
        self.client.force_login(self.bob)
        missing_comment = self.client.post(
            reverse("finance:transaction-decision", args=[tx_id]),
            {"decision": "rejected", "comment": ""},
            format="json",
        )
        self.assertEqual(missing_comment.status_code, 400)

        # Counterparty approves with comment -> 200 new version
        approved = self.client.post(
            reverse("finance:transaction-decision", args=[tx_id]),
            {"decision": "approved", "comment": "Confirmed received"},
            format="json",
        )
        self.assertEqual(approved.status_code, 200)
        self.assertEqual(approved.json()["approval_status"], "approved")
        self.assertEqual(approved.json()["decision_comment"], "Confirmed received")
        approved_db = FinanceTransaction.objects.get(id=approved.json()["id"])
        self.assertNotIn("Confirmed received", approved_db.decision_comment_encrypted)
        self.assertEqual(TransactionApprovalEvent.objects.count(), 2)

    def test_marketplace_post_and_encrypted_chat(self):
        post_resp = self.client.post(
            reverse("marketplace:post-list"),
            {
                "post_type": "lending_offer",
                "title": "Offering ₹1L at 7% p.a.",
                "description": "Flexible personal lending offer.",
                "amount": "100000.00",
                "interest_rate": "7.00",
                "tenure_months": 12,
                "risk_level": "low",
                "tags": ["7-percent"],
            },
            format="json",
        )
        self.assertEqual(post_resp.status_code, 201)
        post_id = post_resp.json()["id"]
        self.assertEqual(MarketplacePost.objects.get(id=post_id).interest_rate, Decimal("7.00"))

        self.client.force_login(self.bob)
        conv = self.client.post(
            reverse("marketplace:conversations"),
            {"recipient_username": "alice", "post_id": post_id},
            format="json",
        )
        self.assertEqual(conv.status_code, 201)
        conv_id = conv.json()["id"]

        msg = self.client.post(
            reverse("marketplace:conversation-messages", args=[conv_id]),
            {"body": "Hi Alice, interested in your 7% offer."},
            format="json",
        )
        self.assertEqual(msg.status_code, 201)
        self.assertEqual(msg.json()["body_text"], "Hi Alice, interested in your 7% offer.")
        raw_msg = DirectMessage.objects.get(id=msg.json()["id"])
        self.assertNotIn("interested", raw_msg.body_encrypted)

    def test_communications_email_and_whatsapp_are_encrypted(self):
        email_resp = self.client.post(
            reverse("communications:send-email"),
            {
                "recipient_email": "friend@example.test",
                "subject": "Payment reminder",
                "message": "Friendly reminder for ₹5000",
                "entity_type": "reminder",
            },
            format="json",
        )
        self.assertEqual(email_resp.status_code, 201)
        self.assertEqual(len(mail.outbox), 1)
        log = CommunicationLog.objects.get(id=email_resp.json()["id"])
        self.assertNotIn("friend@example.test", log.recipient_encrypted)
        self.assertNotIn("5000", log.message_encrypted)

        wa_resp = self.client.post(
            reverse("communications:send-whatsapp"),
            {
                "phone_number": "+919876543210",
                "message": "Hello from DhanSetu",
                "entity_type": "reminder",
            },
            format="json",
        )
        self.assertEqual(wa_resp.status_code, 201)
        self.assertTrue(wa_resp.json()["whatsapp_url"].startswith("https://wa.me/919876543210"))

    def test_assistant_insights_and_encrypted_qa(self):
        insights = self.client.get(reverse("assistant:insights"))
        self.assertEqual(insights.status_code, 200)
        self.assertIn("health_score", insights.json())

        ask = self.client.post(
            reverse("assistant:ask"),
            {"question": "interest on 100000 at 7 for 2 years"},
            format="json",
        )
        self.assertEqual(ask.status_code, 201)
        self.assertIn("14,000.00", ask.json()["reply"])
        stored = AssistantMessage.objects.get(id=ask.json()["id"])
        self.assertNotIn("100000", stored.prompt_encrypted)

    def test_custom_finance_categories_and_generic_post_topics(self):
        tx = self.client.post(
            reverse("finance:transaction-list"),
            {
                "kind": "expense",
                "amount": "250.00",
                "category": "subscriptions-streaming",
                "description": "Cloud plan",
                "transaction_date": "2026-12-21",
            },
            format="json",
        )
        self.assertEqual(tx.status_code, 201)
        self.assertEqual(tx.json()["category"], "subscriptions-streaming")

        asset = self.client.post(
            reverse("finance:asset-list"),
            {
                "name": "Retirement NPS",
                "asset_type": "nps_tier1",
                "value": "50000.00",
                "as_of_date": "2026-12-21",
            },
            format="json",
        )
        self.assertEqual(asset.status_code, 201)
        self.assertEqual(asset.json()["asset_type"], "nps_tier1")

        post = self.client.post(
            reverse("marketplace:post-list"),
            {
                "post_type": "tax-planning-tips",
                "title": "How I plan 80C deductions early",
                "description": "Open finance discussion for everyone.",
            },
            format="json",
        )
        self.assertEqual(post.status_code, 201)
        self.assertEqual(post.json()["post_type"], "tax-planning-tips")

    @override_settings(SESSION_MAX_DEVICES=2, SESSION_MAX_AGE_DAYS=3)
    def test_session_device_limit_remote_signout_and_suspicious_logout(self):
        from datetime import timedelta
        from django.utils import timezone
        from rest_framework.test import APIClient
        from apps.accounts.models import UserSession

        c1 = APIClient()
        c2 = APIClient()
        c3 = APIClient()

        r1 = c1.post(
            reverse("accounts:login"),
            {"username": "alice", "password": "Secure-test-password-1!"},
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (Windows NT 10.0) Chrome/120.0",
        )
        r2 = c2.post(
            reverse("accounts:login"),
            {"username": "alice", "password": "Secure-test-password-1!"},
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/605.1",
        )
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)

        # 3rd device blocked with 409 max_devices_reached
        r3 = c3.post(
            reverse("accounts:login"),
            {"username": "alice", "password": "Secure-test-password-1!"},
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (Macintosh) Firefox/121.0",
        )
        self.assertEqual(r3.status_code, 409)
        self.assertEqual(r3.json()["code"], "max_devices_reached")

        # Replacing oldest signs in device 3 and revokes oldest
        r3_replace = c3.post(
            reverse("accounts:login"),
            {
                "username": "alice",
                "password": "Secure-test-password-1!",
                "replace_oldest": True,
            },
            format="json",
            HTTP_USER_AGENT="Mozilla/5.0 (Macintosh) Firefox/121.0",
        )
        self.assertEqual(r3_replace.status_code, 200)
        self.assertFalse(c1.get(reverse("accounts:session")).json()["authenticated"])

        # Suspicious user-agent change mid-session forces logout
        hijack_check = c3.get(
            reverse("accounts:session"),
            HTTP_USER_AGENT="SuspiciousBot/9.9",
        )
        self.assertFalse(hijack_check.json()["authenticated"])
        self.assertTrue(
            UserSession.objects.filter(
                user=self.alice,
                revoked_reason="suspicious_device_mismatch",
            ).exists()
        )

        # Auto-expiry after SESSION_MAX_AGE_DAYS logs out immediately
        UserSession.objects.filter(user=self.alice, is_active=True).update(
            expires_at=timezone.now() - timedelta(minutes=1)
        )
        self.assertFalse(
            c2.get(
                reverse("accounts:session"),
                HTTP_USER_AGENT="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/605.1",
            ).json()["authenticated"]
        )
