-- DhanSetu incremental SQL: 012_reminder_recipient.sql
-- Adds self vs other recipient fields to public.reminder.
-- Idempotent: safe to rerun.

BEGIN;

ALTER TABLE public.reminder
    ADD COLUMN IF NOT EXISTS recipient_type varchar(10) NOT NULL DEFAULT 'self',
    ADD COLUMN IF NOT EXISTS recipient_name varchar(120) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS recipient_email varchar(254) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS recipient_phone varchar(32) NOT NULL DEFAULT '';

COMMIT;
