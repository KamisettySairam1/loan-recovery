from rest_framework.routers import DefaultRouter

from .views import GroupContributionViewSet, GroupViewSet

app_name = "groups"

router = DefaultRouter()
router.register("contributions", GroupContributionViewSet, basename="contribution")
router.register("", GroupViewSet, basename="group")
urlpatterns = router.urls
