from django.urls import path

from .views import (
    ActiveSessionsView,
    CsrfTokenView,
    DigiLockerInitiateView,
    DigiLockerStatusView,
    EntitlementsView,
    GoogleConfigView,
    GoogleLoginView,
    KycPhotoView,
    KycUploadView,
    LoginView,
    LogoutView,
    PasswordChangeView,
    ProfileView,
    RegisterView,
    RevokeOtherSessionsView,
    RevokeSessionView,
    SessionView,
)

app_name = "accounts"

urlpatterns = [
    path("csrf/", CsrfTokenView.as_view(), name="csrf"),
    path("session/", SessionView.as_view(), name="session"),
    path("register/", RegisterView.as_view(), name="register"),
    path("login/", LoginView.as_view(), name="login"),
    path("google/config/", GoogleConfigView.as_view(), name="google-config"),
    path("google/", GoogleLoginView.as_view(), name="google-login"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("sessions/", ActiveSessionsView.as_view(), name="sessions"),
    path("sessions/revoke-others/", RevokeOtherSessionsView.as_view(), name="sessions-revoke-others"),
    path("sessions/<uuid:session_id>/", RevokeSessionView.as_view(), name="session-revoke"),
    path("profile/", ProfileView.as_view(), name="profile"),
    path("kyc/", KycUploadView.as_view(), name="kyc-upload"),
    path("kyc/photo/", KycPhotoView.as_view(), name="kyc-photo"),
    path("digilocker/status/", DigiLockerStatusView.as_view(), name="digilocker-status"),
    path("digilocker/initiate/", DigiLockerInitiateView.as_view(), name="digilocker-initiate"),
    path("entitlements/", EntitlementsView.as_view(), name="entitlements"),
    path("password/", PasswordChangeView.as_view(), name="password-change"),
]
