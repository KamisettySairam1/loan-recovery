from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.lifecycle import versioned_queryset
from apps.core.versioning import soft_delete_record, update_version
from .models import Reminder
from .serializers import ReminderSerializer
from .services import send_due_reminder_emails


class ReminderViewSet(viewsets.ModelViewSet):
    serializer_class = ReminderSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return versioned_queryset(
            Reminder.objects.filter(user=self.request.user),
            self.request.query_params,
            self.action,
        )

    def perform_create(self, serializer):
        serializer.save(
            user=self.request.user,
            is_active=True,
            is_current=True,
            is_deleted=False,
        )

    @transaction.atomic
    def perform_update(self, serializer):
        update_version(serializer)

    @transaction.atomic
    def perform_destroy(self, instance):
        soft_delete_record(instance)

    @action(detail=True, methods=["post"], url_path="confirm-payment")
    @transaction.atomic
    def confirm_payment(self, request, pk=None):
        """One-click confirmation that a due/overdue reminder payment has been completed."""
        reminder = self.get_object()
        reminder.payment_confirmed = True
        reminder.payment_confirmed_at = timezone.now()
        reminder.status = Reminder.Status.COMPLETED
        reminder.save(
            update_fields=["payment_confirmed", "payment_confirmed_at", "status", "updated_at"]
        )
        return Response(self.get_serializer(reminder).data)


class AutoReminderTriggerView(APIView):
    """Secret-protected endpoint so a free external cron (e.g. cron-job.org) can trigger
    1-day-before & overdue reminder emails automatically on Render Free.
    """

    permission_classes = [permissions.AllowAny]

    def post(self, request):
        expected = getattr(settings, "REMINDER_CRON_SECRET", "").strip()
        provided = (request.headers.get("X-Cron-Secret") or "").strip()
        authorized_staff = bool(request.user and request.user.is_authenticated and request.user.is_staff)
        if not authorized_staff:
            if not expected or provided != expected:
                return Response(
                    {"detail": "Unauthorized cron trigger."},
                    status=status.HTTP_403_FORBIDDEN,
                )
        result = send_due_reminder_emails()
        return Response(result)
