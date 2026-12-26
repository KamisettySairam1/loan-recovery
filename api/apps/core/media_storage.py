"""Storage abstraction for user-uploaded images & receipts.

Currently stores validated images encrypted with Fernet directly in PostgreSQL
so zero files are ever lost on ephemeral cloud containers (like Render Free).
When scaling to Azure Blob Storage or AWS S3 later, swap the backend here without
touching callers or API contracts.
"""

from __future__ import annotations

import base64

from apps.core.encryption import decrypt_text, encrypt_text

ALLOWED_RECEIPT_MIMES = {"image/jpeg", "image/png", "image/webp"}
MAX_RECEIPT_BYTES = 2_600_000  # ~2.5 MB
MIN_RECEIPT_BYTES = 1_000


def validate_receipt_payload(data_url: str, mime: str) -> str | None:
    """Returns an error message if invalid, or None if safe to store."""
    normalized_mime = (mime or "").strip().lower()
    if normalized_mime not in ALLOWED_RECEIPT_MIMES:
        return "Receipt image must be JPEG, PNG, or WebP."
    if not data_url:
        return "Receipt image data is required."
    raw_b64 = data_url.split(",", 1)[1] if "," in data_url else data_url
    try:
        binary = base64.b64decode(raw_b64, validate=True)
    except Exception:
        return "Receipt contains corrupted image data."
    if len(binary) < MIN_RECEIPT_BYTES:
        return "Receipt image looks too small or blank."
    if len(binary) > MAX_RECEIPT_BYTES:
        return "Receipt image must be smaller than 2.5 MB."
    is_jpeg = binary[:3] == b"\xff\xd8\xff"
    is_png = binary[:8] == b"\x89PNG\r\n\x1a\n"
    is_webp = binary[:4] == b"RIFF" and binary[8:12] == b"WEBP"
    if not (is_jpeg or is_png or is_webp):
        return "Receipt file content does not match a valid JPEG, PNG, or WebP image."
    return None


def encrypt_receipt(data_url: str) -> str:
    return encrypt_text(data_url)


def decrypt_receipt(encrypted_value: str, fallback_mime: str = "image/jpeg") -> str:
    raw = decrypt_text(encrypted_value)
    if not raw.startswith("data:"):
        raw = f"data:{fallback_mime or 'image/jpeg'};base64,{raw}"
    return raw
