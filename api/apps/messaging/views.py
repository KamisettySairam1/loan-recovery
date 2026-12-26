from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, serializers, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.encryption import decrypt_text, encrypt_text
from apps.core.entitlements import has_feature_access
from apps.notifications.services import create_notification
from .broker import get_broker_status, publish_chat_event
from .models import ChatMessage, ChatThread


class ChatMessageSerializer(serializers.ModelSerializer):
    sender_username = serializers.CharField(source="sender.username", read_only=True)
    sender_display_id = serializers.CharField(source="sender.display_id", read_only=True)
    sender_display_name = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()
    body = serializers.CharField(max_length=2000, write_only=True)
    text = serializers.SerializerMethodField()

    class Meta:
        model = ChatMessage
        fields = [
            "id",
            "seq_id",
            "display_id",
            "thread",
            "sender_username",
            "sender_display_id",
            "sender_display_name",
            "is_mine",
            "body",
            "text",
            "created_at",
            "read_at",
        ]
        read_only_fields = [
            "id",
            "seq_id",
            "display_id",
            "thread",
            "sender_username",
            "sender_display_id",
            "sender_display_name",
            "is_mine",
            "text",
            "created_at",
            "read_at",
        ]

    def get_sender_display_name(self, msg):
        return msg.sender.get_full_name() or msg.sender.get_username()

    def get_is_mine(self, msg):
        req = self.context.get("request")
        return bool(req and msg.sender_id == req.user.id)

    def get_text(self, msg):
        return decrypt_text(msg.body_encrypted)

    def validate_body(self, value):
        cleaned = (value or "").strip()
        if not cleaned:
            raise serializers.ValidationError("Message text cannot be empty.")
        return cleaned

    def create(self, validated_data):
        plaintext = validated_data.pop("body")
        return ChatMessage.objects.create(
            body_encrypted=encrypt_text(plaintext),
            **validated_data,
        )


class ChatThreadSerializer(serializers.ModelSerializer):
    partner_username = serializers.SerializerMethodField()
    partner_display_id = serializers.SerializerMethodField()
    partner_display_name = serializers.SerializerMethodField()
    last_message = serializers.SerializerMethodField()
    unread_count = serializers.SerializerMethodField()

    class Meta:
        model = ChatThread
        fields = [
            "id",
            "seq_id",
            "display_id",
            "partner_username",
            "partner_display_id",
            "partner_display_name",
            "context_label",
            "last_message",
            "unread_count",
            "created_at",
            "updated_at",
        ]

    def _partner(self, thread):
        user = self.context["request"].user
        return thread.participant_two if thread.participant_one_id == user.id else thread.participant_one

    def get_partner_username(self, thread):
        return self._partner(thread).username

    def get_partner_display_id(self, thread):
        return self._partner(thread).display_id

    def get_partner_display_name(self, thread):
        partner = self._partner(thread)
        return partner.get_full_name() or partner.get_username()

    def get_last_message(self, thread):
        last = thread.messages.order_by("-created_at").first()
        if not last:
            return None
        return {
            "preview": decrypt_text(last.body_encrypted)[:120],
            "sender_username": last.sender.username,
            "created_at": last.created_at,
        }

    def get_unread_count(self, thread):
        user = self.context["request"].user
        return thread.messages.filter(read_at__isnull=True).exclude(sender=user).count()


class MessagingStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(
            {
                "enabled": has_feature_access(request.user, "messaging"),
                "encryption": "fernet_at_rest",
                **get_broker_status(),
            }
        )


class ChatThreadListCreateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        threads = ChatThread.objects.filter(
            Q(participant_one=request.user) | Q(participant_two=request.user)
        ).select_related("participant_one", "participant_two")
        return Response(
            ChatThreadSerializer(threads, many=True, context={"request": request}).data
        )

    @transaction.atomic
    def post(self, request):
        if not has_feature_access(request.user, "messaging"):
            return Response(
                {"detail": "Messaging is not included in your current plan."},
                status=status.HTTP_403_FORBIDDEN,
            )
        username = (request.data.get("recipient_username") or "").strip()
        context_label = (request.data.get("context_label") or "").strip()[:120]
        if not username:
            raise ValidationError({"recipient_username": "Enter a recipient username."})
        recipient = get_user_model().objects.filter(
            username__iexact=username,
            is_active=True,
            is_current=True,
            is_deleted=False,
        ).first()
        if recipient is None:
            raise ValidationError({"recipient_username": "Member not found."})
        if recipient.id == request.user.id:
            raise ValidationError({"recipient_username": "You cannot message yourself."})

        first, second = sorted([request.user, recipient], key=lambda u: u.id)
        thread, created = ChatThread.objects.get_or_create(
            participant_one=first,
            participant_two=second,
            defaults={"context_label": context_label},
        )
        if context_label and not thread.context_label:
            thread.context_label = context_label
            thread.save(update_fields=["context_label", "updated_at"])
        return Response(
            ChatThreadSerializer(thread, context={"request": request}).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ChatThreadMessagesView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _get_thread(self, request, thread_id):
        thread = get_object_or_404(
            ChatThread.objects.select_related("participant_one", "participant_two"),
            id=thread_id,
        )
        if request.user.id not in (thread.participant_one_id, thread.participant_two_id):
            raise PermissionDenied("You are not a participant in this thread.")
        return thread

    def get(self, request, thread_id):
        thread = self._get_thread(request, thread_id)
        thread.messages.filter(read_at__isnull=True).exclude(sender=request.user).update(
            read_at=timezone.now()
        )
        qs = thread.messages.select_related("sender").order_by("created_at")
        return Response(
            ChatMessageSerializer(qs, many=True, context={"request": request}).data
        )

    @transaction.atomic
    def post(self, request, thread_id):
        if not has_feature_access(request.user, "messaging"):
            return Response(
                {"detail": "Messaging is not included in your current plan."},
                status=status.HTTP_403_FORBIDDEN,
            )
        thread = self._get_thread(request, thread_id)
        serializer = ChatMessageSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        msg = serializer.save(thread=thread, sender=request.user)
        thread.updated_at = timezone.now()
        thread.save(update_fields=["updated_at"])

        other = (
            thread.participant_two
            if thread.participant_one_id == request.user.id
            else thread.participant_one
        )
        data = ChatMessageSerializer(msg, context={"request": request}).data
        publish_chat_event(
            str(thread.id),
            {"type": "new_message", "display_id": msg.display_id, "sender": request.user.username},
        )
        create_notification(
            other,
            kind="message",
            title=f"New message from {request.user.get_full_name() or request.user.username}",
            message=data["text"][:140],
            action_path="/messages",
            entity_type="chat_thread",
            entity_display_id=thread.display_id,
        )
        return Response(data, status=status.HTTP_201_CREATED)
