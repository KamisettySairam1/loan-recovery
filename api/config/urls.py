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
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/recovery/", include("apps.recovery.urls")),
    path("api/v1/messaging/", include("apps.messaging.urls")),
    path("api/v1/complaints/", include("apps.complaints.urls")),
    path("api/v1/features/", include("apps.features.urls")),
]
