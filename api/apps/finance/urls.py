from rest_framework.routers import DefaultRouter

from .views import FinanceTransactionViewSet

app_name = "finance"

router = DefaultRouter()
router.register("transactions", FinanceTransactionViewSet, basename="transaction")

urlpatterns = router.urls
