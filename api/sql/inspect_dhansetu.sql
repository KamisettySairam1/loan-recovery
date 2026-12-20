-- Apply this upgrade to the existing DhanSetu PostgreSQL schema.
-- It is safe to rerun and does not print or inspect application records.

BEGIN;

DO $$
DECLARE
    v_table_name text;
    v_old_column text;
    v_new_column text;
    v_constraint_name text;
    v_index_name text;
    business_tables text[] := ARRAY[
        'finance_account',
        'finance_transaction',
        'finance_asset',
        'finance_liability',
        'finance_monthly_budget',
        'finance_goal',
        'financial_group',
        'group_member',
        'group_contribution',
        'loan',
        'reminder'
    ];
BEGIN
    FOREACH v_table_name IN ARRAY business_tables LOOP
        IF to_regclass(format('public.%I', v_table_name)) IS NOT NULL THEN
            FOREACH v_old_column IN ARRAY ARRAY[
                'is_active', 'is_current', 'is_deleted'
            ] LOOP
                v_new_column := CASE v_old_column
                    WHEN 'is_active' THEN 'active_flag'
                    WHEN 'is_current' THEN 'current_flag'
                    ELSE 'delete_flag'
                END;

                IF EXISTS (
                    SELECT 1
                    FROM information_schema.columns AS c
                    WHERE c.table_schema = 'public'
                      AND c.table_name = v_table_name
                      AND c.column_name = v_old_column
                ) AND NOT EXISTS (
                    SELECT 1
                    FROM information_schema.columns AS c
                    WHERE c.table_schema = 'public'
                      AND c.table_name = v_table_name
                      AND c.column_name = v_new_column
                ) THEN
                    EXECUTE format(
                        'ALTER TABLE public.%I RENAME COLUMN %I TO %I',
                        v_table_name,
                        v_old_column,
                        v_new_column
                    );
                END IF;
            END LOOP;

            EXECUTE format(
                'ALTER TABLE public.%I
                    ADD COLUMN IF NOT EXISTS active_flag boolean NOT NULL DEFAULT TRUE,
                    ADD COLUMN IF NOT EXISTS current_flag boolean NOT NULL DEFAULT TRUE,
                    ADD COLUMN IF NOT EXISTS delete_flag boolean NOT NULL DEFAULT FALSE,
                    ADD COLUMN IF NOT EXISTS record_id uuid NOT NULL DEFAULT gen_random_uuid(),
                    ADD COLUMN IF NOT EXISTS version_number integer NOT NULL DEFAULT 1',
                v_table_name
            );
            EXECUTE format(
                'UPDATE public.%I
                 SET active_flag = FALSE, current_flag = FALSE
                 WHERE delete_flag = TRUE
                    OR (active_flag = FALSE AND current_flag = TRUE)',
                v_table_name
            );

            -- Ensure record_id lookups are indexed to match VersionedRecord(db_index=True).
            v_index_name := format('%s_record_id_idx', v_table_name);
            EXECUTE format(
                'CREATE INDEX IF NOT EXISTS %I ON public.%I (record_id)',
                v_index_name,
                v_table_name
            );

            -- Enforce unique (record_id, version_number) per logical record.
            v_constraint_name := format('%s_unique_record_version', v_table_name);
            IF NOT EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conname = v_constraint_name
                  AND conrelid = to_regclass(format('public.%I', v_table_name))
            ) THEN
                EXECUTE format(
                    'ALTER TABLE public.%I ADD CONSTRAINT %I UNIQUE (record_id, version_number)',
                    v_table_name,
                    v_constraint_name
                );
            END IF;

            -- Enforce version_number >= 1.
            v_constraint_name := format('%s_version_number_gte_1', v_table_name);
            IF NOT EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conname = v_constraint_name
                  AND conrelid = to_regclass(format('public.%I', v_table_name))
            ) THEN
                EXECUTE format(
                    'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (version_number >= 1)',
                    v_table_name,
                    v_constraint_name
                );
            END IF;

            -- Enforce valid lifecycle flag combinations:
            --   active/current = (true, true, false)
            --   historical     = (true, false, false)
            --   disabled       = (false, false, false)
            --   deleted        = (false, false, true)
            v_constraint_name := format('%s_lifecycle_flags_valid', v_table_name);
            IF NOT EXISTS (
                SELECT 1
                FROM pg_constraint
                WHERE conname = v_constraint_name
                  AND conrelid = to_regclass(format('public.%I', v_table_name))
            ) THEN
                EXECUTE format(
                    'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (
                        NOT (delete_flag AND (active_flag OR current_flag))
                        AND NOT (NOT active_flag AND current_flag)
                    )',
                    v_table_name,
                    v_constraint_name
                );
            END IF;
        END IF;
    END LOOP;
END
$$;

ALTER TABLE IF EXISTS public.accounts_user
    ADD COLUMN IF NOT EXISTS annual_gross_income numeric(14, 2),
    ADD COLUMN IF NOT EXISTS monthly_take_home_income numeric(14, 2),
    ADD COLUMN IF NOT EXISTS pan_encrypted text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS pan_fingerprint varchar(64),
    ADD COLUMN IF NOT EXISTS pan_last_four varchar(4) NOT NULL DEFAULT '';

DO $$
BEGIN
    IF to_regclass('public.accounts_user') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM pg_constraint
           WHERE conname = 'accounts_user_income_nonnegative'
             AND conrelid = to_regclass('public.accounts_user')
       ) THEN
        ALTER TABLE public.accounts_user
            ADD CONSTRAINT accounts_user_income_nonnegative
            CHECK (
                (annual_gross_income IS NULL OR annual_gross_income >= 0)
                AND (monthly_take_home_income IS NULL OR monthly_take_home_income >= 0)
            );
    END IF;

    IF to_regclass('public.finance_goal') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM pg_constraint
           WHERE conname = 'financial_goal_current_lte_target'
             AND conrelid = to_regclass('public.finance_goal')
       ) THEN
        ALTER TABLE public.finance_goal
            ADD CONSTRAINT financial_goal_current_lte_target
            CHECK (current_amount <= target_amount);
    END IF;

    IF to_regclass('public.finance_monthly_budget') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM pg_constraint
           WHERE conname = 'monthly_budget_month_first_day'
             AND conrelid = to_regclass('public.finance_monthly_budget')
       ) THEN
        ALTER TABLE public.finance_monthly_budget
            ADD CONSTRAINT monthly_budget_month_first_day
            CHECK (EXTRACT(DAY FROM month) = 1);
    END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS accounts_unique_pan_fingerprint
    ON public.accounts_user (pan_fingerprint)
    WHERE pan_fingerprint IS NOT NULL;

-- Group memberships can recur across versions of a group.
ALTER TABLE IF EXISTS public.group_member
    DROP CONSTRAINT IF EXISTS group_member_user_unique;

-- Loan references repeat across versions of the same logical loan.
-- Drop the legacy global UNIQUE constraint and scope uniqueness to version 1.
ALTER TABLE IF EXISTS public.loan
    DROP CONSTRAINT IF EXISTS loans_loan_reference_key;
DROP INDEX IF EXISTS public.loans_loan_reference_022b8feb_like;
CREATE UNIQUE INDEX IF NOT EXISTS loan_unique_reference_v1
    ON public.loan (reference)
    WHERE version_number = 1;

-- Keep uniqueness scoped to the current version of a transaction or budget.
DROP INDEX IF EXISTS public.finance_unique_user_idempotency_key;
CREATE UNIQUE INDEX finance_unique_user_idempotency_key
    ON public.finance_transaction (user_id, idempotency_key)
    WHERE idempotency_key <> '' AND current_flag = TRUE;

DROP INDEX IF EXISTS public.finance_unique_active_budget;
CREATE UNIQUE INDEX finance_unique_active_budget
    ON public.finance_monthly_budget (user_id, month, category)
    WHERE current_flag = TRUE AND delete_flag = FALSE;

-- Composite query indexes for dashboard, reports, and monthly budget lookups.
CREATE INDEX IF NOT EXISTS finance_tx_user_date_idx
    ON public.finance_transaction (user_id, transaction_date);
CREATE INDEX IF NOT EXISTS finance_budget_user_month_idx
    ON public.finance_monthly_budget (user_id, month);

COMMIT;
