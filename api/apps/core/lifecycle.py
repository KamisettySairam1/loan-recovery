from django.db.models import Exists, OuterRef, Q


def filter_lifecycle(queryset, query_params):
    queryset = queryset.filter(is_deleted=False)
    for field in ("is_active", "is_current"):
        value = query_params.get(field)
        if value is not None and value.lower() in {"true", "false"}:
            queryset = queryset.filter(**{field: value.lower() == "true"})
    return queryset


def versioned_queryset(queryset, query_params, action):
    newer_versions = queryset.model.objects.filter(
        record_id=OuterRef("record_id"),
        version_number__gt=OuterRef("version_number"),
    )
    queryset = queryset.annotate(has_newer_version=Exists(newer_versions))
    if action in (None, "list"):
        return filter_lifecycle(queryset, query_params)
    return queryset.filter(is_deleted=False).filter(
        Q(is_current=True) | Q(is_active=False)
    )
