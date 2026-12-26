from datetime import timedelta

from django.utils import timezone
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.encryption import decrypt_text, encrypt_text
from .models import AssistantMessage
from .services import answer_question, build_monitoring_insights

MAX_QUESTIONS_PER_HOUR = 40


class AssistantMessageSerializer(serializers.ModelSerializer):
    prompt = serializers.SerializerMethodField()
    reply = serializers.SerializerMethodField()

    class Meta:
        model = AssistantMessage
        fields = ["id", "prompt", "reply", "engine", "created_at"]

    def get_prompt(self, message):
        try:
            return decrypt_text(message.prompt_encrypted)
        except Exception:
            return "[Message could not be decrypted]"

    def get_reply(self, message):
        try:
            return decrypt_text(message.reply_encrypted)
        except Exception:
            return "[Reply could not be decrypted]"


class AssistantInsightsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(build_monitoring_insights(request.user))


class AssistantHistoryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        messages = AssistantMessage.objects.filter(user=request.user).order_by("-created_at")[:30]
        ordered = list(reversed(messages))
        return Response(AssistantMessageSerializer(ordered, many=True).data)


class AssistantAskView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        question = (request.data.get("question") or "").strip()
        if not question:
            return Response(
                {"question": ["Please enter a question."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if len(question) > 1000:
            return Response(
                {"question": ["Question must be 1000 characters or fewer."]},
                status=status.HTTP_400_BAD_REQUEST,
            )

        one_hour_ago = timezone.now() - timedelta(hours=1)
        recent_count = AssistantMessage.objects.filter(
            user=request.user,
            created_at__gte=one_hour_ago,
        ).count()
        if recent_count >= MAX_QUESTIONS_PER_HOUR:
            return Response(
                {
                    "detail": (
                        f"You've reached the limit of {MAX_QUESTIONS_PER_HOUR} AI questions per hour. "
                        "Please try again shortly."
                    )
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        reply, engine = answer_question(request.user, question)
        record = AssistantMessage.objects.create(
            user=request.user,
            prompt_encrypted=encrypt_text(question),
            reply_encrypted=encrypt_text(reply),
            engine=(engine or "dhansetu_live")[:32],
        )
        return Response(AssistantMessageSerializer(record).data, status=status.HTTP_201_CREATED)
