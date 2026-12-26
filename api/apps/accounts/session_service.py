import hashlib
from datetime import timedelta

from django.conf import settings
from django.contrib.sessions.models import Session
from django.utils import timezone

from apps.core.encryption import encrypt_text
from .models import UserSession


def hash_value(raw: str) -> str:
    return hashlib.sha256((raw or "").encode("utf-8")).hexdigest()


def get_client_ip(request) -> str:
    if getattr(settings, "SECURE_PROXY_SSL_HEADER", None):
        forwarded = (request.META.get("HTTP_X_FORWARDED_FOR") or "").split(",")[0].strip()
        if forwarded:
            return forwarded
    return (request.META.get("REMOTE_ADDR") or "").strip()


def mask_ip(ip: str) -> str:
    if not ip:
        return "Unknown"
    if ":" in ip:
        parts = ip.split(":")
        return ":".join(parts[:3]) + ":*"
    parts = ip.split(".")
    if len(parts) == 4:
        return f"{parts[0]}.{parts[1]}.{parts[2]}.*"
    return "Masked"


def ip_subnet(ip: str) -> str:
    if not ip:
        return ""
    if ":" in ip:
        return ":".join(ip.split(":")[:3])
    parts = ip.split(".")
    if len(parts) == 4:
        return ".".join(parts[:3])
    return ip


def parse_user_agent(ua: str) -> tuple[str, str, str, str]:
    text = ua or ""
    lower = text.lower()

    if "edg/" in lower or "edge/" in lower:
        browser = "Edge"
    elif "opr/" in lower or "opera" in lower:
        browser = "Opera"
    elif "firefox/" in lower:
        browser = "Firefox"
    elif "chrome/" in lower and "chromium" not in lower:
        browser = "Chrome"
    elif "safari/" in lower:
        browser = "Safari"
    else:
        browser = "Browser"

    if "ipad" in lower or "tablet" in lower:
        device_type = UserSession.DeviceType.TABLET
    elif "mobile" in lower or "android" in lower or "iphone" in lower:
        device_type = UserSession.DeviceType.MOBILE
    else:
        device_type = UserSession.DeviceType.DESKTOP

    if "windows" in lower:
        os_name = "Windows"
    elif "iphone" in lower or "ipad" in lower or "ios" in lower:
        os_name = "iOS"
    elif "mac os x" in lower or "macintosh" in lower:
        os_name = "macOS"
    elif "android" in lower:
        os_name = "Android"
    elif "linux" in lower:
        os_name = "Linux"
    else:
        os_name = "Unknown OS"

    label = f"{browser} on {os_name}"
    return label, browser, os_name, device_type


def delete_django_session_by_key_hash(key_hash: str) -> None:
    for session in Session.objects.filter(expire_date__gte=timezone.now()):
        if hash_value(session.session_key) == key_hash:
            session.delete()
            return


def revoke_user_session(session_record: UserSession, reason: str, suspicious_note: str = "") -> None:
    now = timezone.now()
    session_record.is_active = False
    session_record.revoked_reason = reason[:64]
    session_record.revoked_at = now
    update_fields = ["is_active", "revoked_reason", "revoked_at"]
    if suspicious_note:
        session_record.suspicious_flag = True
        session_record.suspicious_note = suspicious_note[:200]
        update_fields.extend(["suspicious_flag", "suspicious_note"])
    session_record.save(update_fields=update_fields)
    delete_django_session_by_key_hash(session_record.session_key_hash)


def purge_expired_sessions(user) -> None:
    now = timezone.now()
    expired = UserSession.objects.filter(
        user=user,
        is_active=True,
        expires_at__lte=now,
    )
    expired.update(
        is_active=False,
        revoked_reason="expired",
        revoked_at=now,
    )
    active_keys = {
        hash_value(key)
        for key in Session.objects.filter(expire_date__gte=now).values_list("session_key", flat=True)
    }
    orphaned = [
        record.id
        for record in UserSession.objects.filter(user=user, is_active=True)
        if record.session_key_hash not in active_keys
    ]
    if orphaned:
        UserSession.objects.filter(id__in=orphaned).update(
            is_active=False,
            revoked_reason="expired",
            revoked_at=now,
        )


def serialize_user_session(record: UserSession, current_key_hash: str = "") -> dict:
    return {
        "id": str(record.id),
        "device_label": record.device_label,
        "browser": record.browser,
        "os_name": record.os_name,
        "device_type": record.device_type,
        "ip_masked": record.ip_masked,
        "is_active": record.is_active,
        "is_current_session": bool(current_key_hash and record.session_key_hash == current_key_hash),
        "suspicious_flag": record.suspicious_flag,
        "suspicious_note": record.suspicious_note,
        "revoked_reason": record.revoked_reason,
        "created_at": record.created_at,
        "last_seen_at": record.last_seen_at,
        "expires_at": record.expires_at,
        "revoked_at": record.revoked_at,
    }


def check_device_limit(user, current_session_key: str = "", replace_oldest: bool = False) -> tuple[bool, list[dict]]:
    purge_expired_sessions(user)
    max_devices = getattr(settings, "SESSION_MAX_DEVICES", 2)
    current_hash = hash_value(current_session_key) if current_session_key else ""
    active_qs = UserSession.objects.filter(user=user, is_active=True).order_by("last_seen_at", "created_at")
    active_list = list(active_qs)

    if current_hash and any(item.session_key_hash == current_hash for item in active_list):
        return True, []

    if len(active_list) < max_devices:
        return True, []

    if replace_oldest:
        to_revoke_count = len(active_list) - max_devices + 1
        for oldest in active_list[:to_revoke_count]:
            revoke_user_session(oldest, reason="replaced_limit")
        return True, []

    return False, [serialize_user_session(item, current_hash) for item in active_list]


def register_tracked_session(request, user) -> UserSession:
    if not request.session.session_key:
        request.session.save()
    max_age_days = getattr(settings, "SESSION_MAX_AGE_DAYS", 3)
    request.session.set_expiry(max_age_days * 24 * 60 * 60)

    key_hash = hash_value(request.session.session_key)
    ua = request.META.get("HTTP_USER_AGENT") or ""
    label, browser, os_name, device_type = parse_user_agent(ua)
    ip = get_client_ip(request)
    now = timezone.now()
    expires_at = now + timedelta(days=max_age_days)

    record, _ = UserSession.objects.update_or_create(
        session_key_hash=key_hash,
        defaults={
            "user": user,
            "device_label": label,
            "browser": browser,
            "os_name": os_name,
            "device_type": device_type,
            "ip_address_encrypted": encrypt_text(ip) if ip else "",
            "ip_masked": mask_ip(ip),
            "ip_subnet": ip_subnet(ip),
            "user_agent_hash": hash_value(ua),
            "is_active": True,
            "suspicious_flag": False,
            "suspicious_note": "",
            "revoked_reason": "",
            "revoked_at": None,
            "last_seen_at": now,
            "expires_at": expires_at,
        },
    )
    return record
