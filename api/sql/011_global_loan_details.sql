-- DhanSetu incremental SQL: 011_global_loan_details.sql
-- Adds global loan metadata (category, bank/institution, fixed/floating/0% rate,
-- benchmark, spread, optional monthly installments, tenure, EMI, fees, reset date,
-- and notes) to public.loan.
-- Idempotent: safe to rerun.

BEGIN;

ALTER TABLE public.loan
    ADD COLUMN IF NOT EXISTS loan_category varchar(32) NOT NULL DEFAULT 'personal_loan',
    ADD COLUMN IF NOT EXISTS lender_institution varchar(120) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS interest_rate_type varchar(16) NOT NULL DEFAULT 'fixed',
    ADD COLUMN IF NOT EXISTS annual_interest_rate numeric(6,3) NULL,
    ADD COLUMN IF NOT EXISTS benchmark_name varchar(64) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS rate_spread numeric(5,3) NULL,
    ADD COLUMN IF NOT EXISTS has_monthly_repayment boolean NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS tenure_months integer NULL,
    ADD COLUMN IF NOT EXISTS start_date date NULL,
    ADD COLUMN IF NOT EXISTS monthly_emi numeric(14,2) NULL,
    ADD COLUMN IF NOT EXISTS processing_fee numeric(14,2) NOT NULL DEFAULT 0.00,
    ADD COLUMN IF NOT EXISTS last_rate_reset_date date NULL,
    ADD COLUMN IF NOT EXISTS notes varchar(400) NOT NULL DEFAULT '';

COMMIT;
