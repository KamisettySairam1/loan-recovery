from django.urls import path

from .views import UserReportListCreateView

app_name = "complaints"

urlpatterns = [
    path("", UserReportListCreateView.as_view(), name="list-create"),
]
