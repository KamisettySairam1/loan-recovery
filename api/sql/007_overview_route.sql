-- DhanSetu incremental SQL: 007_overview_route.sql
-- Sets the canonical Overview route to /overview in public.app_feature.
-- Idempotent: safe to rerun.

BEGIN;

UPDATE public.app_feature
SET config = config || '{"route": "/overview"}'::jsonb,
    updated_at = NOW()
WHERE feature_key = 'overview'
  AND COALESCE(config->>'route', '') = '/';

COMMIT;
