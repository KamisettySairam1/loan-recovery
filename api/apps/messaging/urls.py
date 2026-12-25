from django.urls import path

from .views import (
    ChatThreadListCreateView,
    ChatThreadMessagesView,
    MessagingStatusView,
)

app_name = "messaging"

urlpatterns = [
    path("status/", MessagingStatusView.as_view(), name="status"),
    path("threads/", ChatThreadListCreateView.as_view(), name="threads"),
    path(
        "threads/<uuid:thread_id>/messages/",
        ChatThreadMessagesView.as_view(),
        name="thread-messages",
    ),
]
