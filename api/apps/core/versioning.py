import copy

from rest_framework.exceptions import ValidationError


def lock_editable_version(instance):
    versions = instance.__class__.objects.filter(record_id=instance.record_id)
    list(versions.select_for_update().order_by("version_number"))
    latest = versions.select_for_update().order_by("-version_number").first()
    if latest is None or latest.pk != instance.pk:
        raise ValidationError("Only the latest record version can be changed.")
    record = latest
    if record.is_deleted or record.is_active != record.is_current:
        raise ValidationError("Only a current or disabled record can be changed.")
    return record


def _disable_locked_record(record):
    if record.is_active or record.is_current:
        record.is_active = False
        record.is_current = False
        update_fields = ["is_active", "is_current"]
        if hasattr(record, "updated_at"):
            update_fields.append("updated_at")
        record.save(update_fields=update_fields)
    return record


def disable_record(instance):
    record = lock_editable_version(instance)
    return _disable_locked_record(record)


def update_version(serializer):
    previous = lock_editable_version(serializer.instance)
    changes = serializer.validated_data

    if not changes:
        serializer.instance = previous
        return previous, previous, "unchanged"

    if set(changes) <= {"is_active"}:
        active = changes.get("is_active")
        if active is False:
            if not previous.is_active and not previous.is_current:
                serializer.instance = previous
                return previous, previous, "unchanged"
            previous = _disable_locked_record(previous)
            serializer.instance = previous
            return previous, previous, "disabled"
        if active is True and previous.is_current:
            serializer.instance = previous
            return previous, previous, "unchanged"

    active = changes.get("is_active", True)
    record = create_next_version(serializer, previous, active=active)
    return previous, record, "updated"


def soft_delete_record(instance):
    record = lock_editable_version(instance)
    record.is_active = False
    record.is_current = False
    record.is_deleted = True
    update_fields = ["is_active", "is_current", "is_deleted"]
    if hasattr(record, "updated_at"):
        update_fields.append("updated_at")
    record.save(update_fields=update_fields)
    return record


def create_next_version(serializer, previous, active=True):
    previous.is_current = False
    update_fields = ["is_current"]
    if hasattr(previous, "updated_at"):
        update_fields.append("updated_at")
    previous.save(update_fields=update_fields)

    next_record = clone_version_row(
        previous,
        is_active=active,
        is_current=active,
    )

    serializer.instance = next_record
    return serializer.save(
        is_active=active,
        is_current=active,
        is_deleted=False,
    )


def clone_version_row(instance, **changes):
    next_record = copy.copy(instance)
    next_record.pk = instance._meta.pk.get_default()
    next_record._state.adding = True
    next_record._state.db = None
    next_record.record_id = instance.record_id
    next_record.version_number = instance.version_number + 1
    if hasattr(next_record, "seq_id") and next_record.version_number > 1:
        next_record.seq_id = None
    next_record.is_active = True
    next_record.is_current = True
    next_record.is_deleted = False
    for field, value in changes.items():
        setattr(next_record, field, value)
    return next_record
