from django.urls import path

from .views import (
    CommunicationLogListView,
    CommunicationStatusView,
    SendEmailView,
    SendWhatsAppView,
)

app_name = "communications"

urlpatterns = [
    path("status/", CommunicationStatusView.as_view(), name="status"),
    path("logs/", CommunicationLogListView.as_view(), name="logs"),
    path("email/", SendEmailView.as_view(), name="send-email"),
    path("whatsapp/", SendWhatsAppView.as_view(), name="send-whatsapp"),
]
