-- Apply this upgrade to the existing DhanSetu PostgreSQL schema.
-- It is safe to rerun and does not print or inspect application records.

BEGIN;

DO $$
DECLARE
    v_table_name text;
    v_old_column text;
    v_new_column text;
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

CREATE UNIQUE INDEX IF NOT EXISTS accounts_unique_pan_fingerprint
    ON public.accounts_user (pan_fingerprint)
    WHERE pan_fingerprint IS NOT NULL;
`````````````
-- Group memberships can recur across versions of a group.
ALTER TABLE IF EXISTS public.group_member
    DROP CONSTRAINT IF EXISTS group_member_user_unique;

-- Keep uniqueness scoped to the current version of a transaction or budget.
DROP INDEX IF EXISTS public.finance_unique_user_idempotency_key;
CREATE UNIQUE INDEX finance_unique_user_idempotency_key
    ON public.finance_transaction (user_id, idempotency_key)
    WHERE idempotency_key <> '' AND current_flag = TRUE;

DROP INDEX IF EXISTS public.finance_unique_active_budget;
CREATE UNIQUE INDEX finance_unique_active_budget
    ON public.finance_monthly_budget (user_id, month, category)
    WHERE current_flag = TRUE AND delete_flag = FALSE;

COMMIT;
