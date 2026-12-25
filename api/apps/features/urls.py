from django.urls import path

from .views import FeatureConfigView

app_name = "features"

urlpatterns = [
    path("", FeatureConfigView.as_view(), name="list"),
]
