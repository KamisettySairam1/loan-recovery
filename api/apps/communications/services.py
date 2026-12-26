import json
import re
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings

from apps.core.email_service import get_email_provider, is_email_configured, send_app_email
from apps.core.encryption import encrypt_text, mask_email, mask_phone
from .models import CommunicationLog


def get_channel_status() -> dict:
    email_configured = is_email_configured()
    email_mode = get_email_provider()
    whatsapp_configured = bool(
        getattr(settings, "WHATSAPP_ACCESS_TOKEN", "").strip()
        and getattr(settings, "WHATSAPP_PHONE_NUMBER_ID", "").strip()
    )
    return {
        "email_configured": email_configured,
        "email_mode": "console_dev" if email_mode == "console" else email_mode,
        "whatsapp_configured": whatsapp_configured,
        "whatsapp_mode": "whatsapp_cloud" if whatsapp_configured else "whatsapp_link",
    }


def dispatch_email(
    user,
    recipient: str,
    subject: str,
    message: str,
    entity_type: str = "general",
    entity_id: str = "",
) -> CommunicationLog:
    email_configured = is_email_configured()
    provider = get_email_provider()
    log_status = CommunicationLog.Status.SENT if email_configured else CommunicationLog.Status.LOGGED_LOCAL
    error_message = ""

    if not email_configured and not settings.DEBUG:
        log_status = CommunicationLog.Status.FAILED
        error_message = "Email provider is not configured on this server."
    else:
        try:
            provider = send_app_email(
                subject=subject,
                body=message,
                recipient=recipient,
            )
        except Exception as exc:  # pragma: no cover - network/SMTP failure path
            log_status = CommunicationLog.Status.FAILED
            error_message = str(exc)[:300]

    return CommunicationLog.objects.create(
        user=user,
        channel=CommunicationLog.Channel.EMAIL,
        recipient_encrypted=encrypt_text(recipient),
        recipient_masked=mask_email(recipient),
        subject=subject[:200],
        message_encrypted=encrypt_text(message),
        entity_type=entity_type[:32] or "general",
        entity_id=str(entity_id)[:64],
        status=log_status,
        provider=provider,
        error_message=error_message,
    )


def dispatch_whatsapp(
    user,
    phone_number: str,
    message: str,
    entity_type: str = "general",
    entity_id: str = "",
) -> tuple[CommunicationLog, str | None]:
    digits = re.sub(r"\D", "", phone_number or "")
    token = getattr(settings, "WHATSAPP_ACCESS_TOKEN", "").strip()
    phone_id = getattr(settings, "WHATSAPP_PHONE_NUMBER_ID", "").strip()
    api_version = getattr(settings, "WHATSAPP_API_VERSION", "v21.0").strip()
    wa_link = f"https://wa.me/{digits}?text={urllib.parse.quote(message)}"

    if token and phone_id:
        provider = "whatsapp_cloud"
        url = f"https://graph.facebook.com/{api_version}/{phone_id}/messages"
        body = json.dumps(
            {
                "messaging_product": "whatsapp",
                "to": digits,
                "type": "text",
                "text": {"body": message},
            }
        ).encode("utf-8")
        request = urllib.request.Request(
            url,
            data=body,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        error_message = ""
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                if 200 <= response.status < 300:
                    log_status = CommunicationLog.Status.SENT
                else:
                    log_status = CommunicationLog.Status.FAILED
                    error_message = f"WhatsApp API returned HTTP {response.status}."
        except (urllib.error.URLError, TimeoutError) as exc:
            log_status = CommunicationLog.Status.FAILED
            error_message = str(exc)[:300]
        result_link = wa_link if log_status == CommunicationLog.Status.FAILED else None
    else:
        provider = "whatsapp_link"
        log_status = CommunicationLog.Status.LINK_GENERATED
        error_message = ""
        result_link = wa_link

    log = CommunicationLog.objects.create(
        user=user,
        channel=CommunicationLog.Channel.WHATSAPP,
        recipient_encrypted=encrypt_text(digits),
        recipient_masked=mask_phone(digits),
        subject="",
        message_encrypted=encrypt_text(message),
        entity_type=entity_type[:32] or "general",
        entity_id=str(entity_id)[:64],
        status=log_status,
        provider=provider,
        error_message=error_message,
    )
    return log, result_link
