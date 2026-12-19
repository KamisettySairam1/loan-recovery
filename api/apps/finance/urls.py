from rest_framework.routers import DefaultRouter

from .views import FinanceAccountViewSet, FinanceTransactionViewSet

app_name = "finance"

router = DefaultRouter()
router.register("accounts", FinanceAccountViewSet, basename="account")
router.register("transactions", FinanceTransactionViewSet, basename="transaction")

urlpatterns = router.urls
