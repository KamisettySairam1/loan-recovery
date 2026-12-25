from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, permissions, status
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.google_auth import enforce_profile_completion_for_action
from apps.core.encryption import encrypt_text
from apps.notifications.services import create_notification
from .models import (
    RecoveryAgentProfile,
    RecoveryAgreement,
    RecoveryAuditEvent,
    RecoveryRequest,
)
from .serializers import (
    RecoveryAgentProfileSerializer,
    RecoveryAgreementSerializer,
    RecoveryRequestSerializer,
)


class MyAgentProfileView(generics.RetrieveUpdateAPIView):
    serializer_class = RecoveryAgentProfileSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "patch", "head", "options"]

    @transaction.atomic
    def get_object(self):
        profile, _ = RecoveryAgentProfile.objects.get_or_create(user=self.request.user)
        return profile


class AgentDirectoryView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        agents = RecoveryAgentProfile.objects.filter(
            is_available=True
        ).select_related("user").order_by("-completed_cases", "-updated_at")[:50]
        return Response(RecoveryAgentProfileSerializer(agents, many=True).data)


class RecoveryRequestListCreateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        mine = (request.query_params.get("mine") or "").lower() == "true"
        qs = RecoveryRequest.objects.select_related("requester").prefetch_related("agreements")
        if mine:
            qs = qs.filter(requester=request.user)
        status_filter = (request.query_params.get("status") or "").strip()
        if status_filter:
            qs = qs.filter(status=status_filter)
        return Response(
            RecoveryRequestSerializer(qs[:50], many=True, context={"request": request}).data
        )

    @transaction.atomic
    def post(self, request):
        enforce_profile_completion_for_action(request.user, "posting a recovery request")
        serializer = RecoveryRequestSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        record = serializer.save(requester=request.user)
        RecoveryAuditEvent.objects.create(
            actor=request.user,
            request=record,
            action="request_created",
            note=f"Created {record.display_id}",
        )
        return Response(
            RecoveryRequestSerializer(record, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class ApplyRecoveryRequestView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request, request_id):
        enforce_profile_completion_for_action(request.user, "approaching a recovery request")
        rec_req = get_object_or_404(RecoveryRequest, id=request_id)
        if rec_req.requester_id == request.user.id:
            raise ValidationError("You cannot apply as an agent on your own request.")
        if rec_req.status != RecoveryRequest.Status.OPEN:
            raise ValidationError("This recovery request is no longer open.")

        agent_profile, _ = RecoveryAgentProfile.objects.get_or_create(user=request.user)
        serializer = RecoveryAgreementSerializer(
            data=request.data, context={"request": request}
        )
        serializer.is_valid(raise_exception=True)
        if RecoveryAgreement.objects.filter(request=rec_req, agent=request.user).exists():
            raise ValidationError("You have already submitted a proposal for this request.")

        agreement = serializer.save(
            request=rec_req,
            requester=rec_req.requester,
            agent=request.user,
            status=RecoveryAgreement.Status.PROPOSED,
            agent_confirmed_at=timezone.now(),
        )
        RecoveryAuditEvent.objects.create(
            actor=request.user,
            request=rec_req,
            agreement=agreement,
            action="agent_applied",
            note=f"Agent {agent_profile.display_id} applied.",
        )
        create_notification(
            rec_req.requester,
            kind="recovery",
            title=f"New recovery agent proposal on {rec_req.display_id}",
            message=f"{agent_profile.display_id} ({request.user.get_full_name() or request.user.username}) applied to assist with recovery.",
            action_path="/recovery",
            entity_type="recovery_agreement",
            entity_display_id=agreement.display_id,
        )
        return Response(
            RecoveryAgreementSerializer(agreement, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class MyAgreementsView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        agreements = (
            RecoveryAgreement.objects.filter(
                Q(requester=request.user) | Q(agent=request.user)
            )
            .select_related(
                "request",
                "requester",
                "agent",
                "agent__recovery_agent_profile",
            )
            .order_by("-updated_at")
        )
        return Response(
            RecoveryAgreementSerializer(
                agreements, many=True, context={"request": request}
            ).data
        )


class UpdateAgreementStatusView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @transaction.atomic
    def post(self, request, agreement_id):
        agreement = get_object_or_404(
            RecoveryAgreement.objects.select_related("request", "requester", "agent"),
            id=agreement_id,
        )
        if request.user.id not in (agreement.requester_id, agreement.agent_id):
            raise PermissionDenied("Only participants can update this agreement.")

        next_status = (request.data.get("status") or "").strip()
        note = (request.data.get("note") or "").strip()
        allowed = {
            RecoveryAgreement.Status.ACCEPTED,
            RecoveryAgreement.Status.REJECTED,
            RecoveryAgreement.Status.IN_PROGRESS,
            RecoveryAgreement.Status.RECOVERED,
            RecoveryAgreement.Status.CANCELLED,
        }
        if next_status not in allowed:
            raise ValidationError({"status": "Unsupported agreement status."})

        if next_status in (
            RecoveryAgreement.Status.ACCEPTED,
            RecoveryAgreement.Status.REJECTED,
        ) and request.user.id != agreement.requester_id:
            raise PermissionDenied("Only the requester can accept or reject a proposal.")

        if next_status == RecoveryAgreement.Status.ACCEPTED:
            enforce_profile_completion_for_action(request.user, "accepting a recovery agreement")
            agreement.requester_confirmed_at = timezone.now()
            agreement.request.status = RecoveryRequest.Status.AGENT_ASSIGNED
            agreement.request.save(update_fields=["status", "updated_at"])
        elif next_status == RecoveryAgreement.Status.IN_PROGRESS:
            agreement.request.status = RecoveryRequest.Status.IN_PROGRESS
            agreement.request.save(update_fields=["status", "updated_at"])
        elif next_status == RecoveryAgreement.Status.RECOVERED:
            agreement.request.status = RecoveryRequest.Status.RECOVERED
            agreement.request.save(update_fields=["status", "updated_at"])
            agent_profile, _ = RecoveryAgentProfile.objects.get_or_create(user=agreement.agent)
            agent_profile.completed_cases += 1
            agent_profile.save(update_fields=["completed_cases", "updated_at"])
        elif next_status == RecoveryAgreement.Status.CANCELLED:
            agreement.request.status = RecoveryRequest.Status.CANCELLED
            agreement.request.save(update_fields=["status", "updated_at"])

        agreement.status = next_status
        if note:
            agreement.status_note_encrypted = encrypt_text(note)
        agreement.save(update_fields=["status", "status_note_encrypted", "requester_confirmed_at", "updated_at"])

        RecoveryAuditEvent.objects.create(
            actor=request.user,
            request=agreement.request,
            agreement=agreement,
            action=f"agreement_{next_status}",
            note=note[:400],
        )

        other_user = (
            agreement.agent
            if request.user.id == agreement.requester_id
            else agreement.requester
        )
        create_notification(
            other_user,
            kind="recovery",
            title=f"Agreement {agreement.display_id} updated: {next_status.replace('_', ' ')}",
            message=note or f"Status changed to {next_status.replace('_', ' ')}.",
            action_path="/recovery",
            entity_type="recovery_agreement",
            entity_display_id=agreement.display_id,
        )
        return Response(
            RecoveryAgreementSerializer(agreement, context={"request": request}).data
        )
