from django.core.management.base import BaseCommand

from apps.features.defaults import DEFAULT_FEATURES
from apps.features.models import AppFeature


class Command(BaseCommand):
    help = "Seed default DB-driven feature flags and UI metadata idempotently."

    def handle(self, *args, **options):
        created_count = 0
        for item in DEFAULT_FEATURES:
            _, created = AppFeature.objects.get_or_create(
                feature_key=item["feature_key"],
                defaults={
                    "module_key": item["module_key"],
                    "is_enabled": item["is_enabled"],
                    "is_public": item["is_public"],
                    "sort_order": item["sort_order"],
                    "config": item["config"],
                },
            )
            if created:
                created_count += 1
        self.stdout.write(
            self.style.SUCCESS(
                f"Feature registry ready ({len(DEFAULT_FEATURES)} total, {created_count} newly created)."
            )
        )
