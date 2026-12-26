from django.urls import path

from .views import AppVersionView, FeatureConfigView

app_name = "features"

urlpatterns = [
    path("", FeatureConfigView.as_view(), name="list"),
    path("version/", AppVersionView.as_view(), name="version"),
]
