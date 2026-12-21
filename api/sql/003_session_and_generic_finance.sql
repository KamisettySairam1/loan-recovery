-- DhanSetu Session Tracking & Generic Categories Schema Upgrade (003)
-- Changes:
--   1. user_session table for device tracking, auto-expiry (env SESSION_MAX_AGE_DAYS),
--      suspicious activity detection, remote sign-out, and max concurrent device limit.
--   2. Widen category / type columns so users are never restricted to hardcoded lists.
--
-- Safe to rerun (idempotent). Does not inspect or print user records.

BEGIN;

CREATE TABLE IF NOT EXISTS public.user_session (
    id uuid PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    session_key_hash varchar(64) NOT NULL UNIQUE,
    device_label varchar(120) NOT NULL,
    browser varchar(64) NOT NULL DEFAULT '',
    os_name varchar(64) NOT NULL DEFAULT '',
    device_type varchar(16) NOT NULL DEFAULT 'desktop',
    ip_address_encrypted text NOT NULL DEFAULT '',
    ip_masked varchar(64) NOT NULL DEFAULT '',
    ip_subnet varchar(64) NOT NULL DEFAULT '',
    user_agent_hash varchar(64) NOT NULL,
    is_active boolean NOT NULL DEFAULT TRUE,
    suspicious_flag boolean NOT NULL DEFAULT FALSE,
    suspicious_note varchar(200) NOT NULL DEFAULT '',
    revoked_reason varchar(64) NOT NULL DEFAULT '',
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    last_seen_at timestamp with time zone NOT NULL DEFAULT now(),
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone
);

CREATE INDEX IF NOT EXISTS user_session_active_idx
    ON public.user_session (user_id, is_active, expires_at);

-- Widen category and type columns for generic custom user entries.
ALTER TABLE IF EXISTS public.finance_account
    ALTER COLUMN account_type TYPE varchar(32);

ALTER TABLE IF EXISTS public.finance_transaction
    ALTER COLUMN category TYPE varchar(64);

ALTER TABLE IF EXISTS public.finance_monthly_budget
    ALTER COLUMN category TYPE varchar(64);

ALTER TABLE IF EXISTS public.finance_asset
    ALTER COLUMN asset_type TYPE varchar(40);

ALTER TABLE IF EXISTS public.finance_liability
    ALTER COLUMN liability_type TYPE varchar(40);

ALTER TABLE IF EXISTS public.marketplace_post
    ALTER COLUMN post_type TYPE varchar(40),
    ALTER COLUMN post_type SET DEFAULT 'general';

COMMIT;
