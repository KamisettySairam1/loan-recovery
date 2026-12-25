from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.audit import audit_snapshot
from apps.core.lifecycle import versioned_queryset
from apps.core.versioning import soft_delete_record, update_version
from .models import (
    DirectConversation,
    DirectMessage,
    MarketplaceAuditEvent,
    MarketplacePost,
    PortfolioProfile,
)
from .serializers import (
    DirectConversationSerializer,
    DirectMessageSerializer,
    MarketplacePostSerializer,
    PortfolioProfileSerializer,
)


class MarketplacePostViewSet(viewsets.ModelViewSet):
    serializer_class = MarketplacePostSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        queryset = MarketplacePost.objects.select_related(
            "author", "author__portfolio_profile"
        )
        mine = (self.request.query_params.get("mine") or "").lower() == "true"
        if self.action == "list":
            if mine:
                queryset = queryset.filter(author=self.request.user)
            else:
                queryset = queryset.filter(
                    is_active=True,
                    is_current=True,
                    is_deleted=False,
                )
            post_type = (self.request.query_params.get("post_type") or "").strip()
            if post_type:
                queryset = queryset.filter(post_type=post_type)
            post_status = (self.request.query_params.get("post_status") or "").strip()
            if post_status:
                queryset = queryset.filter(post_status=post_status)
            search = (self.request.query_params.get("q") or "").strip()
            if search:
                queryset = queryset.filter(
                    Q(title__icontains=search)
                    | Q(summary__icontains=search)
                    | Q(description__icontains=search)
                    | Q(author__username__icontains=search)
                )
            if mine:
                return versioned_queryset(queryset, self.request.query_params, self.action)
            return queryset.order_by("-created_at")
        return versioned_queryset(queryset, self.request.query_params, self.action)

    def _snapshot(self, post):
        return audit_snapshot(
            MarketplacePostSerializer(post, context={"request": self.request}).data
        )

    @transaction.atomic
    def perform_create(self, serializer):
        from apps.accounts.google_auth import enforce_profile_completion_for_action
        enforce_profile_completion_for_action(self.request.user, "publishing a community post")
        post = serializer.save(
            author=self.request.user,
            is_active=True,
            is_current=True,
            is_deleted=False,
        )
        MarketplaceAuditEvent.objects.create(
            user=self.request.user,
            post=post,
            action="created",
            new_state=self._snapshot(post),
        )

    @action(detail=True, methods=["post"], url_path="react")
    @transaction.atomic
    def react(self, request, pk=None):
        from django.db.models import F
        from apps.notifications.services import create_notification

        post = self.get_object()
        MarketplacePost.objects.filter(pk=post.pk).update(
            reaction_count=F("reaction_count") + 1
        )
        post.refresh_from_db(fields=["reaction_count"])
        if post.author_id != request.user.id:
            create_notification(
                post.author,
                kind="post_reaction",
                title=f"New interest on {post.display_id}",
                message=f"{request.user.get_full_name() or request.user.username} reacted to \"{post.title}\".",
                action_path="/community",
                entity_type="post",
                entity_display_id=post.display_id,
            )
        return Response({"id": str(post.id), "display_id": post.display_id, "reaction_count": post.reaction_count})

    @transaction.atomic
    def perform_update(self, serializer):
        if serializer.instance.author_id != self.request.user.id:
            raise PermissionDenied("Only the post author can edit this post.")
        previous_state = self._snapshot(serializer.instance)
        previous, post, action_name = update_version(serializer)
        if action_name == "unchanged":
            return
        MarketplaceAuditEvent.objects.create(
            user=self.request.user,
            post=post,
            action=action_name,
            previous_state=previous_state,
            new_state=self._snapshot(post),
        )

    @transaction.atomic
    def perform_destroy(self, instance):
        if instance.author_id != self.request.user.id:
            raise PermissionDenied("Only the post author can remove this post.")
        previous_state = self._snapshot(instance)
        instance = soft_delete_record(instance)
        MarketplaceAuditEvent.objects.create(
            user=self.request.user,
            post=instance,
            action="deleted",
            previous_state=previous_state,
            new_state={"is_active": False, "is_current": False, "is_deleted": True},
        )


class MyPortfolioView(generics.RetrieveUpdateAPIView):
    serializer_class = PortfolioProfileSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        profile, _ = PortfolioProfile.objects.get_or_create(user=self.request.user)
        return profile


class PublicPortfolioView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, username):
        target = get_object_or_404(
            get_user_model(),
            username__iexact=username,
            is_active=True,
            is_current=True,
            is_deleted=False,
        )
        profile, _ = PortfolioProfile.objects.get_or_create(user=target)
        if not profile.is_public and target.id != request.user.id:
            return Response(
                {"detail": "This member's portfolio is private."},
                status=status.HTTP_403_FORBIDDEN,
            )
        posts = MarketplacePost.objects.filter(
            author=target,
            is_active=True,
            is_current=True,
            is_deleted=False,
            post_status=MarketplacePost.PostStatus.OPEN,
        ).select_related("author", "author__portfolio_profile")
        return Response(
            {
                "portfolio": PortfolioProfileSerializer(profile).data,
                "posts": MarketplacePostSerializer(
                    posts, many=True, context={"request": request}
                ).data,
            }
        )


class ConversationListCreateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        conversations = (
            DirectConversation.objects.filter(
                Q(participant_one=request.user) | Q(participant_two=request.user)
            )
            .select_related("participant_one", "participant_two", "post")
            .order_by("-updated_at")
        )
        return Response(
            DirectConversationSerializer(
                conversations, many=True, context={"request": request}
            ).data
        )

    @transaction.atomic
    def post(self, request):
        username = (request.data.get("recipient_username") or "").strip()
        post_id = request.data.get("post_id")
        if not username:
            raise ValidationError({"recipient_username": "Recipient username is required."})

        recipient = get_user_model().objects.filter(
            username__iexact=username,
            is_active=True,
            is_current=True,
            is_deleted=False,
        ).first()
        if recipient is None:
            raise ValidationError({"recipient_username": "User not found."})
        if recipient.id == request.user.id:
            raise ValidationError({"recipient_username": "You cannot start a chat with yourself."})

        post = None
        if post_id:
            post = MarketplacePost.objects.filter(
                id=post_id, is_deleted=False
            ).first()
            if post is None:
                raise ValidationError({"post_id": "Referenced post was not found."})

        first, second = sorted([request.user, recipient], key=lambda u: u.id)
        conversation, created = DirectConversation.objects.get_or_create(
            participant_one=first,
            participant_two=second,
            post=post,
        )
        return Response(
            DirectConversationSerializer(
                conversation, context={"request": request}
            ).data,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class ConversationMessagesView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def _get_conversation(self, request, conversation_id):
        conversation = get_object_or_404(
            DirectConversation.objects.select_related(
                "participant_one", "participant_two", "post"
            ),
            id=conversation_id,
        )
        if request.user.id not in (
            conversation.participant_one_id,
            conversation.participant_two_id,
        ):
            raise PermissionDenied("You are not a participant in this conversation.")
        return conversation

    def get(self, request, conversation_id):
        conversation = self._get_conversation(request, conversation_id)
        conversation.messages.filter(read_at__isnull=True).exclude(
            sender=request.user
        ).update(read_at=timezone.now())
        messages = conversation.messages.select_related("sender").order_by("created_at")
        return Response(
            DirectMessageSerializer(
                messages, many=True, context={"request": request}
            ).data
        )

    @transaction.atomic
    def post(self, request, conversation_id):
        conversation = self._get_conversation(request, conversation_id)
        serializer = DirectMessageSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        message = serializer.save(conversation=conversation, sender=request.user)
        conversation.updated_at = timezone.now()
        conversation.save(update_fields=["updated_at"])
        return Response(
            DirectMessageSerializer(message, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )
