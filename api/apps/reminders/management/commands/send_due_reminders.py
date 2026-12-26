from django.core.management.base import BaseCommand

from apps.reminders.services import send_due_reminder_emails


class Command(BaseCommand):
    help = "Send automated 1-day-before and overdue reminder emails with payment confirmation prompt."

    def handle(self, *args, **options):
        result = send_due_reminder_emails()
        self.stdout.write(
            self.style.SUCCESS(
                f"Reminders processed — emailed: {result['emailed']}, "
                f"notified: {result['notified']}, skipped_email: {result['skipped_email']} "
                f"(mode: {result['email_mode']})"
            )
        )
