-- DhanSetu incremental SQL: 009_address_and_password_reset_otp.sql
-- Adds structured residential address columns (city, postal_code, country)
-- to public.accounts_user and creates public.password_reset_otp for hashed
-- email OTP password resets.
-- Idempotent: safe to rerun.

BEGIN;

ALTER TABLE public.accounts_user
    ADD COLUMN IF NOT EXISTS city varchar(100) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS postal_code varchar(20) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS country varchar(100) NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.password_reset_otp (
    id uuid PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE CASCADE,
    email varchar(254) NOT NULL,
    otp_hash varchar(128) NOT NULL,
    attempts smallint NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    is_used boolean NOT NULL DEFAULT FALSE,
    expires_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pw_reset_otp_lookup_idx
    ON public.password_reset_otp (email, is_used, expires_at);

COMMIT;
