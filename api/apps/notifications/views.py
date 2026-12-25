from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = [
            "id",
            "seq_id",
            "display_id",
            "kind",
            "title",
            "message",
            "action_path",
            "entity_type",
            "entity_display_id",
            "is_read",
            "read_at",
            "created_at",
        ]


class NotificationListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        queryset = Notification.objects.filter(user=request.user)
        unread_count = queryset.filter(is_read=False).count()
        unread_only = (request.query_params.get("unread") or "").lower() == "true"
        if unread_only:
            queryset = queryset.filter(is_read=False)
        items = queryset[:50]
        return Response(
            {
                "unread_count": unread_count,
                "results": NotificationSerializer(items, many=True).data,
            }
        )


class NotificationMarkReadView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, notification_id):
        record = get_object_or_404(Notification, id=notification_id, user=request.user)
        if not record.is_read:
            record.is_read = True
            record.read_at = timezone.now()
            record.save(update_fields=["is_read", "read_at"])
        unread_count = Notification.objects.filter(user=request.user, is_read=False).count()
        return Response(
            {
                "notification": NotificationSerializer(record).data,
                "unread_count": unread_count,
            }
        )


class NotificationMarkAllReadView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        now = timezone.now()
        updated = Notification.objects.filter(
            user=request.user, is_read=False
        ).update(is_read=True, read_at=now)
        return Response({"marked_count": updated, "unread_count": 0})
