import base64
import hashlib
import hmac
import re

from cryptography.fernet import Fernet
from django.conf import settings
from rest_framework.exceptions import APIException


PAN_PATTERN = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")


class PANEncryptionUnavailable(APIException):
    status_code = 503
    default_detail = "PAN encryption is not configured for this service."
    default_code = "pan_encryption_unavailable"


def _pan_cryptography():
    configured_key = settings.PAN_ENCRYPTION_KEY
    if not configured_key:
        raise PANEncryptionUnavailable()
    try:
        key = configured_key.encode("ascii")
        fernet = Fernet(key)
        key_bytes = base64.urlsafe_b64decode(key)
    except (UnicodeEncodeError, ValueError, TypeError) as error:
        raise PANEncryptionUnavailable(
            "PAN_ENCRYPTION_KEY must be a valid Fernet key."
        ) from error
    fingerprint_key = hmac.new(
        key_bytes,
        b"dhansetu-pan-fingerprint",
        hashlib.sha256,
    ).digest()
    return fernet, fingerprint_key


def pan_fingerprint(pan_number):
    _, fingerprint_key = _pan_cryptography()
    return hmac.new(
        fingerprint_key,
        pan_number.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()


def encrypt_pan(pan_number):
    fernet, fingerprint_key = _pan_cryptography()
    normalized_pan = pan_number.upper()
    fingerprint = hmac.new(
        fingerprint_key,
        normalized_pan.encode("ascii"),
        hashlib.sha256,
    ).hexdigest()
    encrypted_pan = fernet.encrypt(normalized_pan.encode("ascii")).decode("ascii")
    return encrypted_pan, fingerprint, normalized_pan[-4:]
