"""Subscription-ready feature entitlements foundation.

All features are currently FREE and unlocked for every authenticated user.
In future, connect `get_user_entitlements` to a persisted Subscription/Plan table
to gate features and limits cleanly without changing callers across apps.
"""

from django.conf import settings


DEFAULT_FREE_ENTITLEMENTS = {
    "plan": "free_early_access",
    "plan_label": "Free Early Access",
    "billing_enabled": False,
    "features": {
        "messaging": True,
        "recovery_agent": True,
        "community_posting": True,
        "ai_assistant": True,
        "email_whatsapp": True,
        "two_party_approvals": True,
        "reports_complaints": True,
        "digilocker_kyc": True,
    },
    "limits": {
        "max_devices": getattr(settings, "SESSION_MAX_DEVICES", 2),
        "session_max_age_days": getattr(settings, "SESSION_MAX_AGE_DAYS", 3),
        "profile_completion_for_actions": getattr(
            settings, "PROFILE_ACTION_MIN_COMPLETION", 90
        ),
    },
}


def get_user_entitlements(_user) -> dict:
    return {
        **DEFAULT_FREE_ENTITLEMENTS,
        "limits": {
            "max_devices": getattr(settings, "SESSION_MAX_DEVICES", 2),
            "session_max_age_days": getattr(settings, "SESSION_MAX_AGE_DAYS", 3),
            "profile_completion_for_actions": getattr(
                settings, "PROFILE_ACTION_MIN_COMPLETION", 90
            ),
        },
    }


def has_feature_access(user, feature_key: str) -> bool:
    return bool(get_user_entitlements(user)["features"].get(feature_key, False))
