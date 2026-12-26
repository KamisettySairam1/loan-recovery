-- DhanSetu incremental SQL: 006_digilocker_feature_flag.sql
-- Adds the DigiLocker feature flag to public.app_feature with is_enabled = FALSE.
-- Idempotent: safe to rerun without overwriting an existing DB toggle.

BEGIN;

INSERT INTO public.app_feature (
    feature_key,
    module_key,
    is_enabled,
    is_public,
    sort_order,
    config,
    created_at,
    updated_at
)
VALUES (
    'digilocker',
    'account',
    FALSE,
    FALSE,
    85,
    '{"display_name":"DigiLocker Verification","description":"Optional government-backed identity verification via DigiLocker OAuth."}'::jsonb,
    NOW(),
    NOW()
)
ON CONFLICT (feature_key) DO NOTHING;

COMMIT;
