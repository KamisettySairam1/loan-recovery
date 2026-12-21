from datetime import timedelta

from django.conf import settings
from django.contrib.auth import logout
from django.utils import timezone

from .models import UserSession
from .session_service import get_client_ip, hash_value, ip_subnet, revoke_user_session


class SessionSecurityMiddleware:
    """Enforces tracked session expiry, remote sign-out, and suspicious-activity logout."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, "user", None)
        session_key = getattr(request, "session", None) and request.session.session_key
        if user and user.is_authenticated and session_key:
            key_hash = hash_value(session_key)
            record = UserSession.objects.filter(
                session_key_hash=key_hash,
                user=user,
            ).first()
            if record is not None:
                now = timezone.now()
                if not record.is_active:
                    logout(request)
                elif record.expires_at <= now:
                    revoke_user_session(record, reason="expired")
                    logout(request)
                else:
                    ua = request.META.get("HTTP_USER_AGENT") or ""
                    if record.user_agent_hash != hash_value(ua):
                        revoke_user_session(
                            record,
                            reason="suspicious_device_mismatch",
                            suspicious_note="Browser or device signature changed mid-session.",
                        )
                        logout(request)
                    else:
                        current_ip = get_client_ip(request)
                        current_subnet = ip_subnet(current_ip)
                        update_fields = []
                        if (
                            record.ip_subnet
                            and current_subnet
                            and current_subnet != record.ip_subnet
                        ):
                            if getattr(settings, "SESSION_STRICT_IP", False):
                                revoke_user_session(
                                    record,
                                    reason="suspicious_ip_change",
                                    suspicious_note="Network IP subnet changed during strict session mode.",
                                )
                                logout(request)
                                return self.get_response(request)
                            if not record.suspicious_flag:
                                record.suspicious_flag = True
                                record.suspicious_note = (
                                    "Network location changed since sign-in. Verify this device."
                                )
                                update_fields.extend(["suspicious_flag", "suspicious_note"])
                        if (now - record.last_seen_at) >= timedelta(seconds=60):
                            record.last_seen_at = now
                            update_fields.append("last_seen_at")
                        if update_fields:
                            record.save(update_fields=update_fields)

        return self.get_response(request)
