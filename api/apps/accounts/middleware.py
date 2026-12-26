import json
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import logout
from django.utils import timezone

from .models import UserSession
from .session_service import get_client_ip, hash_value, ip_subnet, revoke_user_session

SESSION_END_MESSAGES = {
    "remote_signout": (
        "This device was signed out from another device. "
        "Please sign in again to continue."
    ),
    "signout_all": (
        "All other devices were signed out from another session. "
        "Please sign in again to continue."
    ),
    "replaced_limit": (
        "This device was signed out because your account reached its active device limit. "
        "Please sign in again to continue."
    ),
    "password_reset": (
        "Your password was reset, so this session was signed out for security. "
        "Please sign in with your new password."
    ),
    "password_changed": (
        "Your password was changed, so this session was signed out for security. "
        "Please sign in with your new password."
    ),
    "expired": (
        "Your session has expired for security. Please sign in again to continue."
    ),
    "suspicious_device_mismatch": (
        "This session was signed out automatically because your browser or device "
        "signature changed. Please sign in again."
    ),
    "suspicious_ip_change": (
        "This session was signed out automatically due to a network change. "
        "Please sign in again."
    ),
    "user_logout": "You have signed out. Please sign in again to continue.",
    "default": "Your session has expired or was signed out from another device. Please sign in again.",
}

_DRF_DEFAULT_AUTH_MESSAGES = {
    "Authentication credentials were not provided.",
    "Invalid username/password.",
}


def get_session_end_message(reason: str) -> str:
    return SESSION_END_MESSAGES.get(reason, SESSION_END_MESSAGES["default"])


class SessionSecurityMiddleware:
    """Enforces tracked session expiry, remote sign-out, and suspicious-activity logout."""

    def __init__(self, get_response):
        self.get_response = get_response

    def _rewrite_auth_error(self, response, reason: str, message: str):
        if response.status_code not in (401, 403):
            return response
        content_type = response.get("Content-Type", "")
        if "application/json" not in content_type:
            return response
        try:
            payload = json.loads(response.content.decode("utf-8"))
        except Exception:
            return response
        if not isinstance(payload, dict):
            return response
        detail = payload.get("detail")
        if detail not in _DRF_DEFAULT_AUTH_MESSAGES:
            return response
        payload["detail"] = message
        payload["code"] = "session_ended"
        payload["session_end_reason"] = reason
        if hasattr(response, "data"):
            response.data = payload
        encoded = json.dumps(payload).encode("utf-8")
        response.content = encoded
        response["Content-Length"] = str(len(encoded))
        return response

    def __call__(self, request):
        user = getattr(request, "user", None)
        session_obj = getattr(request, "session", None)
        session_key = session_obj.session_key if session_obj else None
        end_reason = None

        if user and user.is_authenticated and session_key:
            key_hash = hash_value(session_key)
            record = UserSession.objects.filter(
                session_key_hash=key_hash,
                user=user,
            ).first()
            if record is not None:
                now = timezone.now()
                if not record.is_active:
                    end_reason = record.revoked_reason or "remote_signout"
                    logout(request)
                elif record.expires_at <= now:
                    end_reason = "expired"
                    revoke_user_session(record, reason="expired")
                    logout(request)
                else:
                    ua = request.META.get("HTTP_USER_AGENT") or ""
                    if record.user_agent_hash != hash_value(ua):
                        end_reason = "suspicious_device_mismatch"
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
                                end_reason = "suspicious_ip_change"
                                revoke_user_session(
                                    record,
                                    reason="suspicious_ip_change",
                                    suspicious_note="Network IP subnet changed during strict session mode.",
                                )
                                logout(request)
                            elif not record.suspicious_flag:
                                record.suspicious_flag = True
                                record.suspicious_note = (
                                    "Network location changed since sign-in. Verify this device."
                                )
                                update_fields.extend(["suspicious_flag", "suspicious_note"])
                        if end_reason is None and (now - record.last_seen_at) >= timedelta(seconds=60):
                            record.last_seen_at = now
                            update_fields.append("last_seen_at")
                        if update_fields:
                            record.save(update_fields=update_fields)
        elif not (user and user.is_authenticated):
            # When another device revokes this session, its Django Session row is
            # deleted immediately, so Django treats the cookie as anonymous. Look up
            # the hashed cookie key in UserSession to explain why they were signed out.
            raw_cookie_key = request.COOKIES.get(settings.SESSION_COOKIE_NAME)
            if raw_cookie_key:
                record = (
                    UserSession.objects.filter(
                        session_key_hash=hash_value(raw_cookie_key),
                        is_active=False,
                    )
                    .only("revoked_reason")
                    .first()
                )
                if record is not None:
                    end_reason = record.revoked_reason or "remote_signout"

        if end_reason:
            end_message = get_session_end_message(end_reason)
            request.ds_session_end_reason = end_reason
            request.ds_session_end_message = end_message

        response = self.get_response(request)

        if end_reason:
            return self._rewrite_auth_error(response, end_reason, get_session_end_message(end_reason))
        # Even without a matching UserSession row, never leak raw DRF jargon.
        return self._rewrite_auth_error(
            response,
            "expired",
            get_session_end_message("default"),
        )
