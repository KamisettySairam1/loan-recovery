-- DhanSetu incremental SQL: 008_unique_user_email.sql
-- Enforces case-insensitive uniqueness on non-empty user email addresses.
-- Idempotent: safe to rerun.

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS accounts_unique_email_ci
    ON public.accounts_user (LOWER(email))
    WHERE email <> '';

COMMIT;
