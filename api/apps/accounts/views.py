from django.conf import settings
from django.contrib.auth import authenticate, get_user_model, login, logout, update_session_auth_hash
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.middleware.csrf import get_token
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .google_auth import (
    compute_profile_completion,
    fetch_google_avatar_data_url,
    generate_unique_username,
    sync_google_avatar_to_profile_photo,
    verify_google_id_token,
)
from .models import PasswordResetOTP, UserSession
from .serializers import (
    CredentialPasswordChangeSerializer,
    ForgotPasswordSerializer,
    PasswordChangeSerializer,
    ProfileSerializer,
    RegistrationSerializer,
    ResetPasswordSerializer,
)
from .session_service import (
    check_device_limit,
    hash_value,
    purge_expired_sessions,
    register_tracked_session,
    revoke_user_session,
    serialize_user_session,
)


def _device_limit_response(active_sessions):
    max_devices = getattr(settings, "SESSION_MAX_DEVICES", 2)
    return Response(
        {
            "code": "max_devices_reached",
            "detail": (
                f"This account is already signed in on {max_devices} device(s) "
                f"(maximum allowed: {max_devices}). Sign out from another device or "
                "replace the oldest session to continue."
            ),
            "max_devices": max_devices,
            "active_sessions": active_sessions,
        },
        status=status.HTTP_409_CONFLICT,
    )


def _session_payload(user, request=None):
    payload = {
        "authenticated": True,
        "display_id": user.display_id or f"CU{user.pk:05d}",
        "username": user.get_username(),
        "display_name": user.get_full_name() or user.get_username(),
        "auth_provider": getattr(user, "auth_provider", "password"),
        "avatar_url": getattr(user, "avatar_url", ""),
        "preferred_currency": getattr(user, "preferred_currency", "INR") or "INR",
        "preferred_timezone": getattr(user, "preferred_timezone", "Asia/Kolkata") or "Asia/Kolkata",
        "email_verified": bool(getattr(user, "email_verified", False)),
        "kyc_status": getattr(user, "kyc_status", "unverified"),
        "digilocker_verified": getattr(user, "digilocker_verified", False),
        "profile_completion": compute_profile_completion(user),
    }
    if request is not None and request.session.session_key:
        current = UserSession.objects.filter(
            session_key_hash=hash_value(request.session.session_key),
            user=user,
            is_active=True,
        ).first()
        if current is not None:
            payload["current_session"] = serialize_user_session(
                current, hash_value(request.session.session_key)
            )
    return payload


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfTokenView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        return Response({"csrf_token": get_token(request)})


@method_decorator(csrf_protect, name="dispatch")
class SessionView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        if not request.user.is_authenticated:
            payload = {"authenticated": False}
            raw_request = getattr(request, "_request", request)
            end_reason = getattr(raw_request, "ds_session_end_reason", None)
            end_message = getattr(raw_request, "ds_session_end_message", None)
            if end_reason and end_message:
                payload["session_end_reason"] = end_reason
                payload["session_end_message"] = end_message
            return Response(payload)
        if not getattr(request.user, "profile_photo_encrypted", "") and (
            getattr(request.user, "avatar_url", "") or ""
        ).strip():
            sync_google_avatar_to_profile_photo(request.user)
        return Response(_session_payload(request.user, request))


@method_decorator(csrf_protect, name="dispatch")
class SendSignupEmailOtpView(APIView):
    """Sends a 6-digit OTP to verify email ownership during signup."""

    permission_classes = [permissions.AllowAny]
    OTP_TTL_MINUTES = 10
    RESEND_COOLDOWN_SECONDS = 30

    def post(self, request):
        import hashlib
        import secrets
        from datetime import timedelta
        from django.core.validators import validate_email as django_validate_email
        from django.core.exceptions import ValidationError as DjangoValidationError
        from apps.core.email_service import get_email_provider, is_email_configured, send_app_email
        from .models import EmailVerificationOTP

        email = (request.data.get("email") or "").strip().lower()
        username = (request.data.get("username") or "").strip()
        try:
            django_validate_email(email)
        except DjangoValidationError:
            return Response(
                {"email": ["Enter a valid email address."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user_model = get_user_model()
        if user_model.objects.filter(email__iexact=email).exists():
            return Response(
                {"email": ["This email address is already registered. Please sign in instead."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if username and user_model.objects.filter(username__iexact=username).exists():
            return Response(
                {"username": ["This username is already in use."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        recent = (
            EmailVerificationOTP.objects.filter(email__iexact=email, is_used=False)
            .order_by("-created_at")
            .first()
        )
        if recent:
            elapsed = (timezone.now() - recent.created_at).total_seconds()
            if elapsed < self.RESEND_COOLDOWN_SECONDS:
                wait_s = int(self.RESEND_COOLDOWN_SECONDS - elapsed)
                return Response(
                    {
                        "detail": f"Please wait {wait_s}s before requesting a new code.",
                        "retry_after": wait_s,
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        otp_code = f"{secrets.randbelow(1_000_000):06d}"
        otp_hash = hashlib.sha256(f"{email}:{otp_code}".encode("utf-8")).hexdigest()
        EmailVerificationOTP.objects.filter(email__iexact=email, is_used=False).update(
            is_used=True
        )
        otp_record = EmailVerificationOTP.objects.create(
            email=email,
            otp_hash=otp_hash,
            expires_at=timezone.now() + timedelta(minutes=self.OTP_TTL_MINUTES),
        )

        mode = get_email_provider()
        if not is_email_configured() and not settings.DEBUG:
            return Response(
                {
                    "detail": (
                        f"Email verification code generated (valid for {self.OTP_TTL_MINUTES} minutes). "
                        "Email provider is not configured on this environment — ask admin to set SMTP/Brevo."
                    ),
                    "email_mode": mode,
                }
            )

        try:
            send_app_email(
                subject="DhanSetu — Verify your email address",
                body=(
                    f"Welcome to DhanSetu!\n\n"
                    f"Your 6-digit email verification code is: {otp_code}\n\n"
                    f"This code expires in {self.OTP_TTL_MINUTES} minutes. "
                    f"If you didn't request this, you can safely ignore this email."
                ),
                recipient=email,
            )
        except Exception as exc:
            otp_record.is_used = True
            otp_record.save(update_fields=["is_used"])
            return Response(
                {"detail": f"Could not send verification email right now: {exc}"},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        return Response(
            {
                "detail": f"A 6-digit verification code was sent to {email} (valid for {self.OTP_TTL_MINUTES} minutes).",
                "email_mode": mode,
            }
        )


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    @transaction.atomic
    def post(self, request):
        import hashlib
        from .models import EmailVerificationOTP

        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = (serializer.validated_data.get("email") or "").strip().lower()
        otp_input = (serializer.validated_data.get("email_otp") or "").strip()
        email_verified = False

        if email and otp_input:
            otp_record = (
                EmailVerificationOTP.objects.select_for_update()
                .filter(email__iexact=email, is_used=False)
                .order_by("-created_at")
                .first()
            )
            if not otp_record or otp_record.expires_at < timezone.now():
                return Response(
                    {"email_otp": ["Verification code has expired. Please request a new OTP."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if otp_record.attempts >= 5:
                otp_record.is_used = True
                otp_record.save(update_fields=["is_used"])
                return Response(
                    {"email_otp": ["Too many invalid attempts. Please request a new OTP."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            expected_hash = hashlib.sha256(f"{email}:{otp_input}".encode("utf-8")).hexdigest()
            if expected_hash != otp_record.otp_hash:
                otp_record.attempts += 1
                otp_record.save(update_fields=["attempts"])
                return Response(
                    {"email_otp": ["Invalid 6-digit verification code."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            otp_record.is_used = True
            otp_record.save(update_fields=["is_used"])
            email_verified = True

        user = serializer.save()
        if email_verified:
            user.email_verified = True
            user.save(update_fields=["email_verified"])
        login(request, user)
        register_tracked_session(request, user)
        if not getattr(user, "profile_photo_encrypted", "") and (
            getattr(user, "avatar_url", "") or ""
        ).strip():
            sync_google_avatar_to_profile_photo(user)
        return Response(_session_payload(user, request), status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        username_input = (request.data.get("username") or "").strip()
        password_input = request.data.get("password") or ""
        recovered = False

        user = authenticate(
            request=request,
            username=username_input,
            password=password_input,
        )
        if user is None:
            user_model = get_user_model()
            candidate = (
                user_model.objects.filter(username__iexact=username_input).first()
                or user_model.objects.filter(email__iexact=username_input).first()
            )
            if (
                candidate is not None
                and candidate.is_deleted
                and candidate.is_current
                and candidate.has_usable_password()
                and candidate.check_password(password_input)
            ):
                candidate.is_deleted = False
                candidate.is_active = True
                candidate.deleted_at = None
                candidate.save(update_fields=["is_deleted", "is_active", "deleted_at"])
                user = candidate
                recovered = True

        if user is None:
            return Response(
                {"detail": "The username or password is incorrect."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        replace_oldest = bool(request.data.get("replace_oldest", False))
        allowed, active_sessions = check_device_limit(
            user,
            current_session_key=request.session.session_key or "",
            replace_oldest=replace_oldest,
        )
        if not allowed:
            return _device_limit_response(active_sessions)
        login(request, user)
        register_tracked_session(request, user)
        if not getattr(user, "profile_photo_encrypted", "") and (
            getattr(user, "avatar_url", "") or ""
        ).strip():
            sync_google_avatar_to_profile_photo(user)
        payload = _session_payload(user, request)
        if recovered:
            payload["account_recovered"] = True
            payload["recovered_message"] = (
                "Welcome back! Your previously deleted account has been recovered with all your data intact."
            )
        return Response(payload)


class GoogleConfigView(APIView):
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        client_id = getattr(settings, "GOOGLE_OAUTH_CLIENT_ID", "").strip()
        return Response({"enabled": bool(client_id), "client_id": client_id})


@method_decorator(csrf_protect, name="dispatch")
class GoogleLoginView(APIView):
    permission_classes = [permissions.AllowAny]

    @transaction.atomic
    def post(self, request):
        token_data = verify_google_id_token(request.data.get("credential", ""))
        user_model = get_user_model()
        user = user_model.objects.filter(google_sub=token_data["sub"]).first()

        if user is None:
            existing = user_model.objects.filter(
                email__iexact=token_data["email"]
            ).first()
            if existing is not None:
                user = existing
                user.google_sub = token_data["sub"]
                if user.auth_provider == user_model.AuthProvider.PASSWORD:
                    user.auth_provider = user_model.AuthProvider.BOTH
                if not user.first_name and token_data["first_name"]:
                    user.first_name = token_data["first_name"]
                if not user.last_name and token_data["last_name"]:
                    user.last_name = token_data["last_name"]
                if not user.avatar_url and token_data["avatar_url"]:
                    user.avatar_url = token_data["avatar_url"]
                user.save(
                    update_fields=[
                        "google_sub",
                        "auth_provider",
                        "first_name",
                        "last_name",
                        "avatar_url",
                    ]
                )
            else:
                user = user_model.objects.create(
                    username=generate_unique_username(user_model, token_data["email"]),
                    email=token_data["email"],
                    first_name=token_data["first_name"],
                    last_name=token_data["last_name"],
                    google_sub=token_data["sub"],
                    auth_provider=user_model.AuthProvider.GOOGLE,
                    avatar_url=token_data["avatar_url"],
                )
                user.set_unusable_password()
                user.save(update_fields=["password"])

        recovered = False
        if user.is_deleted and user.is_current:
            user.is_deleted = False
            user.is_active = True
            user.deleted_at = None
            user.save(update_fields=["is_deleted", "is_active", "deleted_at"])
            recovered = True
        elif not user.is_active or not user.is_current:
            return Response(
                {"detail": "This account is currently disabled."},
                status=status.HTTP_403_FORBIDDEN,
            )

        replace_oldest = bool(request.data.get("replace_oldest", False))
        allowed, active_sessions = check_device_limit(
            user,
            current_session_key=request.session.session_key or "",
            replace_oldest=replace_oldest,
        )
        if not allowed:
            return _device_limit_response(active_sessions)

        login(request, user)
        register_tracked_session(request, user)
        if not getattr(user, "profile_photo_encrypted", "") and (
            getattr(user, "avatar_url", "") or ""
        ).strip():
            sync_google_avatar_to_profile_photo(user)
        payload = _session_payload(user, request)
        if recovered:
            payload["account_recovered"] = True
            payload["recovered_message"] = (
                "Welcome back! Your previously deleted account has been recovered with all your data intact."
            )
        return Response(payload)


@method_decorator(csrf_protect, name="dispatch")
class DeleteAccountView(APIView):
    """Soft-deletes (disables) the authenticated user's account and ends all sessions.
    Signing back in later with valid credentials or Google automatically restores it.
    """

    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        user = request.user
        UserSession.objects.filter(user=user, is_active=True).update(
            is_active=False,
            revoked_at=timezone.now(),
            revoked_reason="account_deleted",
        )
        user.is_deleted = True
        user.deleted_at = timezone.now()
        user.save(update_fields=["is_deleted", "deleted_at"])
        logout(request)
        return Response(
            {
                "detail": (
                    "Your account has been disabled and signed out on all devices. "
                    "Sign in again anytime to recover your account with all your data."
                )
            }
        )


@method_decorator(csrf_protect, name="dispatch")
class LogoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        if request.session.session_key:
            record = UserSession.objects.filter(
                user=request.user,
                session_key_hash=hash_value(request.session.session_key),
                is_active=True,
            ).first()
            if record is not None:
                revoke_user_session(record, reason="user_logout")
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ActiveSessionsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        purge_expired_sessions(request.user)
        current_key = request.session.session_key or ""
        current_hash = hash_value(current_key) if current_key else ""
        if current_key and not UserSession.objects.filter(
            user=request.user,
            session_key_hash=current_hash,
            is_active=True,
        ).exists():
            register_tracked_session(request, request.user)

        active = UserSession.objects.filter(user=request.user, is_active=True).order_by(
            "-last_seen_at"
        )
        history = UserSession.objects.filter(user=request.user, is_active=False).order_by(
            "-revoked_at", "-last_seen_at"
        )[:15]
        return Response(
            {
                "max_devices": getattr(settings, "SESSION_MAX_DEVICES", 2),
                "max_age_days": getattr(settings, "SESSION_MAX_AGE_DAYS", 3),
                "strict_ip": getattr(settings, "SESSION_STRICT_IP", False),
                "active_count": active.count(),
                "active_sessions": [
                    serialize_user_session(item, current_hash) for item in active
                ],
                "recent_history": [
                    serialize_user_session(item, current_hash) for item in history
                ],
            }
        )


class RevokeSessionView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, session_id):
        record = get_object_or_404(
            UserSession,
            id=session_id,
            user=request.user,
        )
        current_key = request.session.session_key or ""
        is_current = bool(current_key and record.session_key_hash == hash_value(current_key))
        if record.is_active:
            revoke_user_session(
                record,
                reason="user_logout" if is_current else "remote_signout",
            )
        if is_current:
            logout(request)
        return Response({"revoked": True, "signed_out_current": is_current})


class RevokeOtherSessionsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        current_key = request.session.session_key or ""
        current_hash = hash_value(current_key) if current_key else ""
        others = UserSession.objects.filter(user=request.user, is_active=True)
        if current_hash:
            others = others.exclude(session_key_hash=current_hash)
        count = 0
        for record in others:
            revoke_user_session(record, reason="signout_all")
            count += 1
        return Response({"revoked_count": count})


class EntitlementsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.core.entitlements import get_user_entitlements
        return Response(get_user_entitlements(request.user))


class KycUploadView(APIView):
    """Upload encrypted profile photo (selfie), ID front image, last 4 digits, & address."""

    permission_classes = [permissions.IsAuthenticated]
    MAX_BASE64_LEN = 3_500_000  # ~2.5 MB binary image cap
    ALLOWED_MIMES = {"image/jpeg", "image/png", "image/webp"}
    MIN_PROFILE_BYTES = 5_000
    MIN_AADHAAR_BYTES = 10_000

    def _validate_image_payload(self, data_url: str, mime: str, min_bytes: int, label: str) -> str | None:
        import base64

        if not isinstance(data_url, str) or len(data_url) > self.MAX_BASE64_LEN:
            return f"{label} must be a valid image under 2.5 MB."
        if mime not in self.ALLOWED_MIMES:
            return f"{label} must be JPEG, PNG, or WebP (no GIF/SVG/PDF)."

        raw_b64 = data_url.split(",", 1)[1] if "," in data_url else data_url
        try:
            binary = base64.b64decode(raw_b64, validate=True)
        except Exception:
            return f"{label} contains corrupted image data."

        if len(binary) < min_bytes:
            return (
                f"{label} looks too small or blank. Upload a clear, real photo "
                f"(minimum {min_bytes // 1000} KB)."
            )

        is_jpeg = binary[:3] == b"\xff\xd8\xff"
        is_png = binary[:8] == b"\x89PNG\r\n\x1a\n"
        is_webp = binary[:4] == b"RIFF" and binary[8:12] == b"WEBP"
        if not (is_jpeg or is_png or is_webp):
            return f"{label} file content does not match a valid JPEG, PNG, or WebP image."
        return None

    @transaction.atomic
    def patch(self, request):
        import re
        from apps.core.encryption import encrypt_text, fingerprint_value
        from apps.notifications.services import create_notification

        user = request.user
        update_fields = []
        human_confirmed = bool(request.data.get("human_photo_confirmed", False))

        photo_data = request.data.get("profile_photo_data")
        photo_mime = (request.data.get("profile_photo_mime") or "image/jpeg").strip().lower()[:40]
        if photo_data:
            if not human_confirmed:
                return Response(
                    {
                        "profile_photo_data": [
                            "Please confirm that this is a clear selfie of yourself."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            err = self._validate_image_payload(
                photo_data, photo_mime, self.MIN_PROFILE_BYTES, "Profile photo"
            )
            if err:
                return Response({"profile_photo_data": [err]}, status=status.HTTP_400_BAD_REQUEST)
            user.profile_photo_encrypted = encrypt_text(photo_data)
            user.profile_photo_mime = photo_mime
            update_fields.extend(["profile_photo_encrypted", "profile_photo_mime"])

        aadhaar_data = request.data.get("aadhaar_front_data")
        aadhaar_mime = (request.data.get("aadhaar_front_mime") or "image/jpeg").strip().lower()[:40]
        if aadhaar_data:
            if not human_confirmed:
                return Response(
                    {
                        "aadhaar_front_data": [
                            "Please confirm that this is the front side of your original ID document with your photo clearly visible."
                        ]
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            err = self._validate_image_payload(
                aadhaar_data, aadhaar_mime, self.MIN_AADHAAR_BYTES, "Aadhaar front photo"
            )
            if err:
                return Response({"aadhaar_front_data": [err]}, status=status.HTTP_400_BAD_REQUEST)
            user.aadhaar_front_encrypted = encrypt_text(aadhaar_data)
            user.aadhaar_front_mime = aadhaar_mime
            update_fields.extend(["aadhaar_front_encrypted", "aadhaar_front_mime"])

        aadhaar_number = (request.data.get("aadhaar_number") or "").strip()
        if aadhaar_number:
            digits = re.sub(r"\D", "", aadhaar_number)
            if len(digits) != 12:
                return Response(
                    {"aadhaar_number": ["Enter a valid 12-digit Aadhaar number."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            fp = fingerprint_value(digits, "aadhaar")
            if (
                get_user_model()
                .objects.filter(aadhaar_fingerprint=fp)
                .exclude(pk=user.pk)
                .exists()
            ):
                return Response(
                    {"aadhaar_number": ["This Aadhaar number is already linked to another account."]},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user.aadhaar_fingerprint = fp
            user.aadhaar_last_four = digits[-4:]
            update_fields.extend(["aadhaar_fingerprint", "aadhaar_last_four"])

        address = request.data.get("address")
        if address is not None:
            cleaned_address = str(address).strip()[:500]
            if cleaned_address:
                user.address_encrypted = encrypt_text(cleaned_address)
                update_fields.append("address_encrypted")

        for field_name, max_len in (("city", 100), ("postal_code", 20), ("country", 100)):
            if field_name in request.data and request.data.get(field_name) is not None:
                cleaned_val = str(request.data.get(field_name)).strip()[:max_len]
                if cleaned_val != (getattr(user, field_name) or ""):
                    setattr(user, field_name, cleaned_val)
                    update_fields.append(field_name)

        if not update_fields:
            return Response(
                {"detail": "No changes detected. Update at least one field or upload a document before saving."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if (
            user.aadhaar_front_encrypted
            and user.profile_photo_encrypted
            and user.kyc_status == user.KycStatus.UNVERIFIED
        ):
            user.kyc_status = user.KycStatus.PENDING
            update_fields.append("kyc_status")
        user.save(update_fields=list(set(update_fields)))
        create_notification(
            user,
            kind="kyc",
            title="Verification documents updated",
            message=f"Your profile is now {compute_profile_completion(user)['percentage']}% complete (pending verification).",
            action_path="/settings",
            entity_type="user",
            entity_display_id=user.display_id,
        )

        return Response(ProfileSerializer(user).data)


class KycPhotoView(APIView):
    """Returns decrypted profile photo ONLY to the authenticated owner."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.core.encryption import decrypt_text
        user = request.user
        if not user.profile_photo_encrypted:
            return Response({"has_photo": False, "data_url": None})
        raw = decrypt_text(user.profile_photo_encrypted)
        if not raw.startswith("data:"):
            raw = f"data:{user.profile_photo_mime or 'image/jpeg'};base64,{raw}"
        return Response({"has_photo": True, "data_url": raw})


class GoogleAvatarImportView(APIView):
    """Safely fetches the authenticated user's own Google profile picture at higher
    resolution so the client can run human-face validation before encrypting it for KYC.
    """

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        avatar_url = (getattr(request.user, "avatar_url", "") or "").strip()
        if not avatar_url:
            return Response(
                {"detail": "No Google profile photo is linked to this account."},
                status=status.HTTP_404_NOT_FOUND,
            )
        try:
            data_url, mime = fetch_google_avatar_data_url(avatar_url)
        except ValueError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"data_url": data_url, "mime": mime})


class DigiLockerStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        from apps.features.views import is_feature_enabled

        if not is_feature_enabled("digilocker", default=False):
            return Response(
                {"detail": "DigiLocker verification is currently disabled.", "code": "feature_disabled"},
                status=status.HTTP_403_FORBIDDEN,
            )
        configured = bool(
            getattr(settings, "DIGILOCKER_CLIENT_ID", "").strip()
            and getattr(settings, "DIGILOCKER_CLIENT_SECRET", "").strip()
        )
        return Response(
            {
                "configured": configured,
                "verified": request.user.digilocker_verified,
                "connected_at": request.user.digilocker_connected_at,
                "note": (
                    "DigiLocker OAuth is ready to verify your identity."
                    if configured
                    else "DigiLocker integration activates once DIGILOCKER_CLIENT_ID and DIGILOCKER_CLIENT_SECRET are configured."
                ),
            }
        )


class DigiLockerInitiateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        from apps.features.views import is_feature_enabled

        if not is_feature_enabled("digilocker", default=False):
            return Response(
                {"detail": "DigiLocker verification is currently disabled.", "code": "feature_disabled"},
                status=status.HTTP_403_FORBIDDEN,
            )
        client_id = getattr(settings, "DIGILOCKER_CLIENT_ID", "").strip()
        client_secret = getattr(settings, "DIGILOCKER_CLIENT_SECRET", "").strip()
        redirect_uri = getattr(settings, "DIGILOCKER_REDIRECT_URI", "").strip()
        if not client_id or not client_secret:
            return Response(
                {
                    "detail": (
                        "DigiLocker is not configured on this server yet. "
                        "You can upload your Aadhaar front photo in Profile Verification instead."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        import secrets
        import urllib.parse
        state = secrets.token_urlsafe(24)
        request.session["digilocker_oauth_state"] = state
        params = urllib.parse.urlencode(
            {
                "response_type": "code",
                "client_id": client_id,
                "redirect_uri": redirect_uri,
                "state": state,
                "code_challenge_method": "S256",
            }
        )
        return Response(
            {
                "authorize_url": f"https://digilocker.meripehchaan.gov.in/public/oauth2/1/authorize?{params}",
            }
        )


class ProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = ProfileSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return self.request.user


class PasswordChangeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        serializer = PasswordChangeSerializer(
            data=request.data,
            context={"request": request},
        )
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        update_session_auth_hash(request, user)
        if getattr(serializer, "was_passwordless", False):
            return Response(
                {
                    "detail": "Password set successfully. You can now sign in with your username/email or Google.",
                    "has_password": True,
                    "auth_provider": getattr(user, "auth_provider", "both"),
                }
            )
        return Response(
            {
                "detail": "Password updated successfully.",
                "has_password": True,
                "auth_provider": getattr(user, "auth_provider", "password"),
            }
        )


@method_decorator(csrf_protect, name="dispatch")
class ForgotPasswordView(APIView):
    """Generates a 10-minute hashed 6-digit OTP and emails it for password reset."""

    permission_classes = [permissions.AllowAny]
    OTP_TTL_MINUTES = 10
    RESEND_COOLDOWN_SECONDS = 30

    def post(self, request):
        import secrets
        from datetime import timedelta
        from django.utils import timezone
        from apps.core.email_service import is_email_configured, send_app_email

        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]

        user = get_user_model().objects.filter(
            email__iexact=email,
            is_active=True,
            is_current=True,
            is_deleted=False,
        ).first()
        if user is None:
            return Response(
                {"email": ["No active account is registered with this email address."]},
                status=status.HTTP_404_NOT_FOUND,
            )

        email_configured = is_email_configured()
        if not email_configured and not settings.DEBUG:
            return Response(
                {"detail": "Email delivery is not configured on this server yet. Please contact support or use Change password if you know your old password."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        now = timezone.now()
        recent = (
            PasswordResetOTP.objects.filter(user=user, is_used=False)
            .order_by("-created_at")
            .first()
        )
        if recent is not None:
            elapsed = (now - recent.created_at).total_seconds()
            if elapsed < self.RESEND_COOLDOWN_SECONDS:
                wait_seconds = max(1, int(self.RESEND_COOLDOWN_SECONDS - elapsed))
                return Response(
                    {
                        "detail": f"Please wait {wait_seconds} seconds before regenerating a new code.",
                        "retry_after": wait_seconds,
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )

        # Invalidate previous unused OTPs for this user
        PasswordResetOTP.objects.filter(user=user, is_used=False).update(is_used=True)

        otp_code = f"{secrets.randbelow(900000) + 100000}"
        PasswordResetOTP.objects.create(
            user=user,
            email=email,
            otp_hash=hash_value(f"{email}:{otp_code}"),
            expires_at=now + timedelta(minutes=self.OTP_TTL_MINUTES),
        )

        subject = "DhanSetu — Password Reset Verification Code"
        body = (
            f"Hello {user.first_name or user.username},\n\n"
            f"Your 6-digit verification code to reset your DhanSetu password is: {otp_code}\n\n"
            f"This code expires in {self.OTP_TTL_MINUTES} minutes. "
            "If you did not request a password reset, you can safely ignore this email."
        )
        try:
            provider = send_app_email(subject=subject, body=body, recipient=email)
        except Exception:
            PasswordResetOTP.objects.filter(user=user, is_used=False).update(is_used=True)
            return Response(
                {
                    "detail": (
                        "We couldn't send the verification email right now. "
                        "If running on Render Free, use BREVO_API_KEY or RESEND_API_KEY "
                        "(SMTP ports 25/465/587 are blocked on Render Free)."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        if provider == "console" and settings.DEBUG:
            return Response(
                {
                    "detail": (
                        "Verification code generated (valid for "
                        f"{self.OTP_TTL_MINUTES} minutes). Email provider is not configured locally, "
                        "so check your Django backend terminal for the code."
                    ),
                    "dev_delivery": "console",
                }
            )

        return Response(
            {
                "detail": (
                    f"A 6-digit verification code has been sent to {email} "
                    f"(valid for {self.OTP_TTL_MINUTES} minutes)."
                )
            }
        )


@method_decorator(csrf_protect, name="dispatch")
class ResetPasswordView(APIView):
    """Verifies the hashed email OTP and updates the user's password."""

    permission_classes = [permissions.AllowAny]
    MAX_ATTEMPTS = 5

    def post(self, request):
        import hmac
        from django.utils import timezone

        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        otp = serializer.validated_data["otp"]
        new_password = serializer.validated_data["new_password"]

        now = timezone.now()
        record = (
            PasswordResetOTP.objects.select_related("user")
            .filter(email__iexact=email, is_used=False)
            .order_by("-created_at")
            .first()
        )
        if record is None or record.expires_at <= now:
            return Response(
                {"otp": ["Verification code is invalid or expired. Please request a new code."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if record.attempts >= self.MAX_ATTEMPTS:
            record.is_used = True
            record.save(update_fields=["is_used"])
            return Response(
                {"otp": ["Too many incorrect attempts. Please request a new verification code."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        expected_hash = hash_value(f"{email}:{otp}")
        if not hmac.compare_digest(record.otp_hash, expected_hash):
            record.attempts += 1
            if record.attempts >= self.MAX_ATTEMPTS:
                record.is_used = True
                record.save(update_fields=["attempts", "is_used"])
            else:
                record.save(update_fields=["attempts"])
            return Response(
                {"otp": ["Incorrect verification code. Please check your email and try again."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user = record.user
        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password"])
            record.is_used = True
            record.save(update_fields=["is_used"])
            UserSession.objects.filter(user=user, is_active=True).update(
                is_active=False,
                revoked_at=now,
                revoked_reason="password_reset",
            )
        return Response(
            {"detail": "Password reset successfully. You can now sign in with your new password."}
        )


@method_decorator(csrf_protect, name="dispatch")
class CredentialPasswordChangeView(APIView):
    """Allows changing password directly from the login screen using old password."""

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        from django.utils import timezone

        serializer = CredentialPasswordChangeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        identifier = serializer.validated_data["identifier"].strip()
        old_password = serializer.validated_data["old_password"]
        new_password = serializer.validated_data["new_password"]

        User = get_user_model()
        user = (
            User.objects.filter(username__iexact=identifier, is_active=True).first()
            or User.objects.filter(email__iexact=identifier, is_active=True).first()
        )
        if user is None or not user.check_password(old_password):
            return Response(
                {"old_password": ["Username/email or old password is incorrect."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            user.set_password(new_password)
            user.save(update_fields=["password"])
            UserSession.objects.filter(user=user, is_active=True).update(
                is_active=False,
                revoked_at=timezone.now(),
                revoked_reason="password_changed",
            )
        return Response(
            {"detail": "Password changed successfully. Please sign in with your new password."}
        )
