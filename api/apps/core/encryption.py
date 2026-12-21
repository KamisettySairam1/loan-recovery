import base64
import hashlib
import re

from cryptography.fernet import Fernet, InvalidToken, MultiFernet
from django.conf import settings
from rest_framework.exceptions import APIException


class DataEncryptionUnavailable(APIException):
    status_code = 503
    default_detail = "Data encryption is not configured for this service."
    default_code = "data_encryption_unavailable"


def _parse_keys(raw_value: str) -> list[bytes]:
    return [item.strip().encode("ascii") for item in raw_value.split(",") if item.strip()]


def _get_cipher() -> MultiFernet:
    raw = getattr(settings, "DATA_ENCRYPTION_KEY", "") or ""
    if not raw:
        raw = getattr(settings, "PAN_ENCRYPTION_KEY", "") or ""
    if not raw:
        raise DataEncryptionUnavailable()
    keys = _parse_keys(raw)
    if not keys:
        raise DataEncryptionUnavailable()
    try:
        fernets = [Fernet(key) for key in keys]
    except (UnicodeEncodeError, ValueError, TypeError) as error:
        raise DataEncryptionUnavailable(
            "DATA_ENCRYPTION_KEY must contain valid Fernet key(s)."
        ) from error
    return MultiFernet(fernets)


def encryption_configured() -> bool:
    try:
        _get_cipher()
        return True
    except DataEncryptionUnavailable:
        return False


def encrypt_text(plaintext: str) -> str:
    if not plaintext:
        return ""
    cipher = _get_cipher()
    return cipher.encrypt(plaintext.encode("utf-8")).decode("ascii")


def decrypt_text(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    cipher = _get_cipher()
    try:
        return cipher.decrypt(ciphertext.encode("ascii")).decode("utf-8")
    except (InvalidToken, UnicodeEncodeError, ValueError) as error:
        raise DataEncryptionUnavailable(
            "Stored encrypted data could not be decrypted with the configured key."
        ) from error


def mask_email(email: str) -> str:
    if not email or "@" not in email:
        return "***"
    local, domain = email.split("@", 1)
    if len(local) <= 2:
        masked_local = local[0] + "***"
    else:
        masked_local = local[:2] + "***" + local[-1]
    return f"{masked_local}@{domain}"


def mask_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) <= 4:
        return "***"
    return f"***{digits[-4:]}"


def fingerprint_value(value: str, namespace: str) -> str:
    raw = getattr(settings, "DATA_ENCRYPTION_KEY", "") or getattr(
        settings, "PAN_ENCRYPTION_KEY", ""
    )
    if not raw:
        raise DataEncryptionUnavailable()
    first_key = _parse_keys(raw)[0]
    key_bytes = base64.urlsafe_b64decode(first_key)
    return hashlib.sha256(key_bytes + f":{namespace}:".encode("utf-8") + value.encode("utf-8")).hexdigest()
