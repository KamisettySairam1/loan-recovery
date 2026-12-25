from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from .defaults import DEFAULT_FEATURES, DEFAULT_FEATURE_MAP
from .models import AppFeature


def _merge_feature_row(row: AppFeature | None, fallback: dict | None) -> dict:
    base_cfg = dict((fallback or {}).get("config") or {})
    if row is not None and isinstance(row.config, dict):
        for key, value in row.config.items():
            if value is not None:
                base_cfg[key] = value
    return {
        "feature_key": row.feature_key if row else fallback["feature_key"],
        "module_key": row.module_key if row else fallback["module_key"],
        "is_enabled": row.is_enabled if row else fallback["is_enabled"],
        "is_public": row.is_public if row else fallback["is_public"],
        "sort_order": row.sort_order if row else fallback["sort_order"],
        "config": base_cfg,
    }


def get_merged_features(include_private: bool) -> dict[str, dict]:
    merged: dict[str, dict] = {}
    try:
        rows_by_key = {row.feature_key: row for row in AppFeature.objects.all()}
    except Exception:
        rows_by_key = {}

    all_keys = list(DEFAULT_FEATURE_MAP.keys()) + [
        k for k in rows_by_key.keys() if k not in DEFAULT_FEATURE_MAP
    ]
    for key in all_keys:
        row = rows_by_key.get(key)
        fallback = DEFAULT_FEATURE_MAP.get(key)
        item = _merge_feature_row(row, fallback)
        if not include_private and not item["is_public"]:
            continue
        merged[key] = item
    return dict(
        sorted(merged.items(), key=lambda pair: (pair[1]["sort_order"], pair[0]))
    )


def is_feature_enabled(feature_key: str, default: bool = False) -> bool:
    """Safely check a single feature flag from DB with fallback to defaults."""
    fallback = DEFAULT_FEATURE_MAP.get(feature_key)
    fallback_enabled = bool(fallback["is_enabled"]) if fallback else default
    try:
        row = AppFeature.objects.only("is_enabled").filter(feature_key=feature_key).first()
        if row is not None:
            return bool(row.is_enabled)
    except Exception:
        pass
    return fallback_enabled


class FeatureConfigView(APIView):
    """Serves DB-driven feature flags & UI metadata with safe code fallbacks."""

    permission_classes = [permissions.AllowAny]

    def get(self, request):
        include_private = bool(request.user and request.user.is_authenticated)
        features = get_merged_features(include_private=include_private)
        return Response(
            {
                "features": features,
                "source": "database_with_fallback",
            }
        )
