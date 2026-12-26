from django.urls import path

from .views import AssistantAskView, AssistantHistoryView, AssistantInsightsView

app_name = "assistant"

urlpatterns = [
    path("insights/", AssistantInsightsView.as_view(), name="insights"),
    path("history/", AssistantHistoryView.as_view(), name="history"),
    path("ask/", AssistantAskView.as_view(), name="ask"),
]
