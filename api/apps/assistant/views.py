from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.core.encryption import decrypt_text, encrypt_text
from .models import AssistantMessage
from .services import answer_question, build_monitoring_insights


class AssistantMessageSerializer(serializers.ModelSerializer):
    prompt = serializers.SerializerMethodField()
    reply = serializers.SerializerMethodField()

    class Meta:
        model = AssistantMessage
        fields = ["id", "prompt", "reply", "engine", "created_at"]

    def get_prompt(self, message):
        return decrypt_text(message.prompt_encrypted)

    def get_reply(self, message):
        return decrypt_text(message.reply_encrypted)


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
        reply, engine = answer_question(request.user, question)
        record = AssistantMessage.objects.create(
            user=request.user,
            prompt_encrypted=encrypt_text(question),
            reply_encrypted=encrypt_text(reply),
            engine=engine,
        )
        return Response(AssistantMessageSerializer(record).data, status=status.HTTP_201_CREATED)
