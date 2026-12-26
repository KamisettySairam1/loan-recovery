"""Automated reminder email service (1 day before due & overdue follow-ups)."""

from __future__ import annotations

import logging
from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from apps.core.email_service import get_email_provider, is_email_configured, send_app_email
from apps.notifications.services import create_notification
from .models import Reminder

logger = logging.getLogger(__name__)


def send_due_reminder_emails() -> dict:
    """Finds open reminders due within 24 hours (1 day before) or already overdue,
    skips any emailed within the last 20 hours, sends a confirmation email asking
    whether the payment is done, and creates an in-app notification.
    """
    now = timezone.now()
    soon_window = now + timedelta(hours=24)
    cooldown_cutoff = now - timedelta(hours=20)

    candidates = (
        Reminder.objects.filter(
            is_active=True,
            is_current=True,
            is_deleted=False,
            status=Reminder.Status.OPEN,
            payment_confirmed=False,
            due_at__lte=soon_window,
        )
        .filter(Q(last_auto_sent_at__isnull=True) | Q(last_auto_sent_at__lte=cooldown_cutoff))
        .select_related("user")
    )

    email_mode = get_email_provider()
    can_email = is_email_configured()
    sent_count = 0
    notified_count = 0
    skipped_count = 0

    for reminder in candidates:
        recipient_email = (reminder.recipient_email or reminder.user.email or "").strip().lower()
        is_overdue = reminder.due_at < now
        timing_label = "Overdue" if is_overdue else "Due in ~1 day"
        due_display = reminder.due_at.strftime("%Y-%m-%d %H:%M UTC")
        subject = f"DhanSetu Reminder ({timing_label}): {reminder.title}"
        body = (
            f"Hello {reminder.recipient_name or reminder.user.get_full_name() or reminder.user.username},\n\n"
            f"This is an automated DhanSetu reminder ({timing_label}):\n"
            f"• Item: {reminder.title}\n"
            f"• Due: {due_display}\n"
            + (f"• Notes: {reminder.notes}\n" if reminder.notes else "")
            + "\nHas this payment been completed?\n"
            "Open DhanSetu → Reminders to confirm your payment and mark it done.\n\n"
            "— DhanSetu · Your money. Your trust. Your control."
        )

        # Always create an in-app notification for the owner
        create_notification(
            reminder.user,
            kind="reminder",
            title=f"{timing_label}: {reminder.title}",
            message=(
                f"Due {due_display}. Open Reminders to confirm if payment is completed."
            ),
            action_path="/reminders",
            entity_type="reminder",
            entity_display_id=str(reminder.id)[:8],
        )
        notified_count += 1

        if recipient_email and can_email:
            try:
                send_app_email(subject=subject, body=body, recipient=recipient_email)
                sent_count += 1
            except Exception as exc:
                logger.warning("Auto reminder email failed for reminder %s: %s", reminder.id, exc)
                skipped_count += 1
        else:
            skipped_count += 1

        reminder.last_auto_sent_at = now
        reminder.save(update_fields=["last_auto_sent_at", "updated_at"])

    return {
        "checked": candidates.count() if hasattr(candidates, "count") else 0,
        "emailed": sent_count,
        "notified": notified_count,
        "skipped_email": skipped_count,
        "email_mode": email_mode,
    }
