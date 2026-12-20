from rest_framework.routers import DefaultRouter

from .views import (
    FinanceAccountViewSet,
    FinanceTransactionViewSet,
    FinancialAssetViewSet,
    FinancialGoalViewSet,
    FinancialLiabilityViewSet,
    MonthlyBudgetViewSet,
)

app_name = "finance"

router = DefaultRouter()
router.register("accounts", FinanceAccountViewSet, basename="account")
router.register("transactions", FinanceTransactionViewSet, basename="transaction")
router.register("assets", FinancialAssetViewSet, basename="asset")
router.register("liabilities", FinancialLiabilityViewSet, basename="liability")
router.register("budgets", MonthlyBudgetViewSet, basename="budget")
router.register("goals", FinancialGoalViewSet, basename="goal")

urlpatterns = router.urls
