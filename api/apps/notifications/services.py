from .models import Notification


def create_notification(
    user,
    *,
    kind: str,
    title: str,
    message: str = "",
    action_path: str = "",
    entity_type: str = "",
    entity_display_id: str = "",
) -> Notification | None:
    if user is None:
        return None
    return Notification.objects.create(
        user=user,
        kind=kind,
        title=title[:160],
        message=message[:500],
        action_path=action_path[:200],
        entity_type=entity_type[:40],
        entity_display_id=entity_display_id[:32],
    )
