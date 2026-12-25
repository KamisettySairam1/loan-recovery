"""Unified email transport supporting HTTPS APIs (Render-safe) and SMTP fallback.

Render Free Web Services block outbound SMTP ports (25/465/587), so production
should set BREVO_API_KEY (300/day free, works with any verified Gmail sender)
or RESEND_API_KEY (3,000/mo free) to send over HTTPS port 443.
Local development can continue using Gmail SMTP with EMAIL_TIMEOUT safety.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request

from django.conf import settings
from django.core.mail import send_mail


def get_email_provider() -> str:
    if getattr(settings, "BREVO_API_KEY", "").strip():
        return "brevo_api"
    if getattr(settings, "RESEND_API_KEY", "").strip():
        return "resend_api"
    if getattr(settings, "EMAIL_HOST", "").strip():
        return "smtp"
    return "console"


def is_email_configured() -> bool:
    return get_email_provider() != "console"


def send_app_email(
    *,
    subject: str,
    body: str,
    recipient: str,
    from_email: str | None = None,
    timeout: int | None = None,
) -> str:
    """Send an email using the highest-priority configured provider.

    Returns provider name ('brevo_api', 'resend_api', 'smtp', or 'console').
    Raises RuntimeError on delivery failure.
    """
    provider = get_email_provider()
    sender = (from_email or getattr(settings, "DEFAULT_FROM_EMAIL", "") or "no-reply@dhansetu.local").strip()
    req_timeout = timeout or int(getattr(settings, "EMAIL_TIMEOUT", 10))

    if provider == "brevo_api":
        api_key = getattr(settings, "BREVO_API_KEY", "").strip()
        payload = json.dumps(
            {
                "sender": {"email": sender, "name": "DhanSetu"},
                "to": [{"email": recipient}],
                "subject": subject,
                "textContent": body,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://api.brevo.com/v3/smtp/email",
            data=payload,
            headers={
                "api-key": api_key,
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=req_timeout) as resp:
                if not (200 <= resp.status < 300):
                    raise RuntimeError(f"Brevo API returned HTTP {resp.status}.")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")[:240]
            raise RuntimeError(f"Brevo API error ({exc.code}): {detail}") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            raise RuntimeError(f"Brevo API network error: {exc}") from exc
        return provider

    if provider == "resend_api":
        api_key = getattr(settings, "RESEND_API_KEY", "").strip()
        payload = json.dumps(
            {
                "from": sender,
                "to": [recipient],
                "subject": subject,
                "text": body,
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://api.resend.com/emails",
            data=payload,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=req_timeout) as resp:
                if not (200 <= resp.status < 300):
                    raise RuntimeError(f"Resend API returned HTTP {resp.status}.")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")[:240]
            raise RuntimeError(f"Resend API error ({exc.code}): {detail}") from exc
        except (urllib.error.URLError, TimeoutError) as exc:
            raise RuntimeError(f"Resend API network error: {exc}") from exc
        return provider

    if provider == "console" and not settings.DEBUG:
        raise RuntimeError("Email provider is not configured on this server.")

    send_mail(
        subject=subject,
        message=body,
        from_email=sender,
        recipient_list=[recipient],
        fail_silently=False,
    )
    return provider
