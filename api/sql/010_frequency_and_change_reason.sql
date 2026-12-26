-- DhanSetu incremental SQL: 010_frequency_and_change_reason.sql
-- Adds frequency (one_time | daily | monthly | annually) and change_reason
-- audit justification columns to public.loan and public.finance_transaction.
-- Idempotent: safe to rerun.

BEGIN;

ALTER TABLE public.loan
    ADD COLUMN IF NOT EXISTS frequency varchar(16) NOT NULL DEFAULT 'monthly',
    ADD COLUMN IF NOT EXISTS change_reason varchar(240) NOT NULL DEFAULT '';

ALTER TABLE public.finance_transaction
    ADD COLUMN IF NOT EXISTS frequency varchar(16) NOT NULL DEFAULT 'one_time',
    ADD COLUMN IF NOT EXISTS change_reason varchar(240) NOT NULL DEFAULT '';

COMMIT;
