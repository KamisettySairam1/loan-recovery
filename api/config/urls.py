from django.contrib import admin
from django.urls import include, path

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/finance/", include("apps.finance.urls")),
    path("api/v1/loans/", include("apps.loans.urls")),
    path("api/v1/groups/", include("apps.groups.urls")),
    path("api/v1/reports/", include("apps.reports.urls")),
    path("api/v1/preferences/", include("apps.preferences.urls")),
    path("api/v1/reminders/", include("apps.reminders.urls")),
    path("api/v1/marketplace/", include("apps.marketplace.urls")),
    path("api/v1/communications/", include("apps.communications.urls")),
    path("api/v1/assistant/", include("apps.assistant.urls")),
]
