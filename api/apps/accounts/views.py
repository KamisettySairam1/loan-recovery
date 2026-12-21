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
    generate_unique_username,
    verify_google_id_token,
)
from .models import UserSession
from .serializers import (
    PasswordChangeSerializer,
    ProfileSerializer,
    RegistrationSerializer,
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
        "username": user.get_username(),
        "display_name": user.get_full_name() or user.get_username(),
        "auth_provider": getattr(user, "auth_provider", "password"),
        "avatar_url": getattr(user, "avatar_url", ""),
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
            return Response({"authenticated": False})
        return Response(_session_payload(request.user, request))


@method_decorator(csrf_protect, name="dispatch")
class RegisterView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = RegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        login(request, user)
        register_tracked_session(request, user)
        return Response(_session_payload(user, request), status=status.HTTP_201_CREATED)


@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        user = authenticate(
            request=request,
            username=request.data.get("username", ""),
            password=request.data.get("password", ""),
        )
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
        return Response(_session_payload(user, request))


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

        if not user.is_active or user.is_deleted or not user.is_current:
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
        return Response(_session_payload(user, request))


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
        return Response({"detail": "Password updated successfully."})
