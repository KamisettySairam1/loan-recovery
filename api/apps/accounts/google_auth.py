import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError


GOOGLE_TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo"
VALID_GOOGLE_ISSUERS = {"accounts.google.com", "https://accounts.google.com"}


class GoogleAuthUnavailable(APIException):
    status_code = 503
    default_detail = (
        "Google sign-in is not configured for this service. "
        "Set GOOGLE_OAUTH_CLIENT_ID in the API environment."
    )
    default_code = "google_auth_unavailable"


def verify_google_id_token(id_token: str) -> dict:
    client_id = getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "").strip()
    if not client_id:
        raise GoogleAuthUnavailable()
    if not id_token or not isinstance(id_token, str):
        raise ValidationError({"credential": "A Google ID token is required."})

    query = urllib.parse.urlencode({"id_token": id_token})
    request = urllib.request.Request(
        f"{GOOGLE_TOKENINFO_URL}?{query}",
        headers={"Accept": "application/json"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        raise ValidationError(
            {"credential": "Google rejected this sign-in token. Please try again."}
        ) from error
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        raise APIException(
            "Could not verify Google sign-in right now. Please try again."
        ) from error

    if payload.get("aud") != client_id:
        raise ValidationError({"credential": "Google token audience mismatch."})
    if payload.get("iss") not in VALID_GOOGLE_ISSUERS:
        raise ValidationError({"credential": "Invalid Google token issuer."})
    exp = payload.get("exp")
    try:
        if int(exp) <= int(time.time()):
            raise ValidationError({"credential": "Google sign-in token has expired."})
    except (TypeError, ValueError) as error:
        raise ValidationError({"credential": "Invalid Google token expiry."}) from error

    email_verified = payload.get("email_verified")
    if str(email_verified).lower() != "true":
        raise ValidationError(
            {"credential": "Your Google account email must be verified."}
        )

    sub = (payload.get("sub") or "").strip()
    email = (payload.get("email") or "").strip().lower()
    if not sub or not email:
        raise ValidationError({"credential": "Google token is missing account details."})

    return {
        "sub": sub,
        "email": email,
        "first_name": (payload.get("given_name") or "").strip()[:150],
        "last_name": (payload.get("family_name") or "").strip()[:150],
        "avatar_url": (payload.get("picture") or "").strip()[:500],
    }


def generate_unique_username(user_model, email: str) -> str:
    local_part = email.split("@", 1)[0]
    base = re.sub(r"[^a-zA-Z0-9._-]", "", local_part)[:120] or "member"
    candidate = base
    suffix = 1
    while user_model.objects.filter(username__iexact=candidate).exists():
        suffix += 1
        candidate = f"{base[:120]}_{suffix}"
    return candidate


PROFILE_COMPLETION_FIELDS = (
    ("first_name", "First name", 8),
    ("last_name", "Last name", 7),
    ("email", "Email address", 10),
    ("mobile_number", "Mobile number", 10),
    ("annual_gross_income", "Annual gross income", 10),
    ("monthly_take_home_income", "Monthly take-home pay", 10),
    ("has_pan", "PAN verification", 15),
    ("has_profile_photo", "Profile picture", 10),
    ("has_aadhaar_front", "Aadhaar front photo", 15),
    ("address", "Residential address", 5),
)


def fetch_google_avatar_data_url(avatar_url: str) -> tuple[str, str]:
    """Safely downloads a Google account profile picture at high resolution (400px).
    Restricted strictly to HTTPS *.googleusercontent.com hosts to prevent SSRF.
    Returns (data_url, mime) or raises ValueError with a user-friendly message.
    """
    import base64
    import re
    from urllib.parse import urlparse
    from urllib.request import Request, urlopen

    url = (avatar_url or "").strip()
    if not url:
        raise ValueError("No Google profile photo is linked to this account.")

    parsed = urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or not (
        host == "googleusercontent.com" or host.endswith(".googleusercontent.com")
    ):
        raise ValueError("Linked avatar URL is not a supported Google image host.")

    high_res_url = re.sub(r"=s\d+(-[a-zA-Z0-9-]+)?$", "=s400-c", url)
    max_bytes = 2_600_000
    min_bytes = 5_000
    try:
        req = Request(high_res_url, headers={"User-Agent": "DhanSetu-KYC-Import/1.0"})
        with urlopen(req, timeout=6) as resp:
            final_host = (urlparse(resp.geturl()).hostname or "").lower()
            if not (
                final_host == "googleusercontent.com"
                or final_host.endswith(".googleusercontent.com")
            ):
                raise ValueError("Unexpected redirect while fetching Google photo.")
            binary = resp.read(max_bytes + 1)
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError(
            "Could not download your Google profile photo right now. Please upload a selfie directly."
        ) from exc

    if len(binary) > max_bytes:
        raise ValueError("Google profile photo is too large (max 2.5 MB).")
    if len(binary) < min_bytes:
        raise ValueError(
            "Your Google profile picture is too small or looks like a default icon. Please upload a clear selfie."
        )

    if binary[:3] == b"\xff\xd8\xff":
        mime = "image/jpeg"
    elif binary[:8] == b"\x89PNG\r\n\x1a\n":
        mime = "image/png"
    elif binary[:4] == b"RIFF" and binary[8:12] == b"WEBP":
        mime = "image/webp"
    else:
        raise ValueError("Google profile photo is not a supported JPEG, PNG, or WebP image.")

    encoded = base64.b64encode(binary).decode("ascii")
    return f"data:{mime};base64,{encoded}", mime


def sync_google_avatar_to_profile_photo(user) -> bool:
    """Downloads and encrypts a user's Google profile picture once if no encrypted
    profile photo is stored yet. Returns True if an encrypted photo is on file afterwards.
    """
    from apps.core.encryption import encrypt_text

    if getattr(user, "profile_photo_encrypted", ""):
        return True
    avatar_url = (getattr(user, "avatar_url", "") or "").strip()
    if not avatar_url:
        return False
    try:
        data_url, mime = fetch_google_avatar_data_url(avatar_url)
    except ValueError:
        return False
    user.profile_photo_encrypted = encrypt_text(data_url)
    user.profile_photo_mime = mime
    user.save(update_fields=["profile_photo_encrypted", "profile_photo_mime"])
    return True


def compute_profile_completion(user) -> dict:
    completed_weight = 0
    completed_count = 0
    missing_fields = []
    for key, label, weight in PROFILE_COMPLETION_FIELDS:
        if key == "has_pan":
            present = bool(getattr(user, "pan_encrypted", ""))
        elif key == "has_profile_photo":
            present = bool(getattr(user, "profile_photo_encrypted", "")) or bool(
                (getattr(user, "avatar_url", "") or "").strip()
            )
        elif key == "has_aadhaar_front":
            present = bool(getattr(user, "aadhaar_front_encrypted", ""))
        elif key == "address":
            present = bool(getattr(user, "address_encrypted", ""))
        elif key in ("annual_gross_income", "monthly_take_home_income"):
            present = getattr(user, key, None) is not None
        else:
            present = bool((getattr(user, key, "") or "").strip())
        if present:
            completed_weight += weight
            completed_count += 1
        else:
            missing_fields.append({"key": key, "label": label, "weight": weight})

    required_pct = getattr(settings, "PROFILE_ACTION_MIN_COMPLETION", 90)
    return {
        "percentage": completed_weight,
        "completed_count": completed_count,
        "total_count": len(PROFILE_COMPLETION_FIELDS),
        "missing_fields": missing_fields,
        "is_complete": completed_weight == 100,
        "meets_action_threshold": completed_weight >= required_pct,
        "required_for_actions": required_pct,
    }


def enforce_profile_completion_for_action(user, action_label: str = "this action") -> None:
    completion = compute_profile_completion(user)
    required = completion["required_for_actions"]
    if completion["percentage"] < required:
        missing = ", ".join(item["label"] for item in completion["missing_fields"][:4])
        raise PermissionDenied(
            detail=(
                f"Complete at least {required}% of your profile before {action_label} "
                f"(currently {completion['percentage']}%). Missing: {missing}."
            ),
            code="profile_incomplete",
        )
