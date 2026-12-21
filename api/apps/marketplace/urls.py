from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    ConversationListCreateView,
    ConversationMessagesView,
    MarketplacePostViewSet,
    MyPortfolioView,
    PublicPortfolioView,
)

app_name = "marketplace"

router = DefaultRouter()
router.register("posts", MarketplacePostViewSet, basename="post")

urlpatterns = [
    path("portfolio/", MyPortfolioView.as_view(), name="my-portfolio"),
    path("portfolios/<str:username>/", PublicPortfolioView.as_view(), name="public-portfolio"),
    path("conversations/", ConversationListCreateView.as_view(), name="conversations"),
    path(
        "conversations/<uuid:conversation_id>/messages/",
        ConversationMessagesView.as_view(),
        name="conversation-messages",
    ),
    *router.urls,
]
