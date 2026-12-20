from django.db import transaction
from rest_framework import permissions, viewsets

from apps.core.lifecycle import versioned_queryset
from apps.core.versioning import soft_delete_record, update_version
from .models import Reminder
from .serializers import ReminderSerializer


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
