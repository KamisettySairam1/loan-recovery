-- DhanSetu Enterprise Features Schema Upgrade (004)
-- Features covered:
--   A) notification table (linked to accounts_user master table, unread tracking, display_id)
--   B) recovery_agent_profile, recovery_request, recovery_agreement, recovery_audit_event (RA/RR/AG display IDs)
--   D) KYC verification columns on accounts_user (encrypted profile photo, Aadhaar front image, fingerprint, address, DigiLocker)
--   E) Sequential seq_id + human-readable display_id columns (CU, TX, P, NT, RA, RR, AG, TH, MSG, RP)
--   G) Dedicated chat_thread & chat_message tables (Redis-ready, minimal Fernet encryption at rest)
--   H) user_report table for complaints & discrepancy reporting (RP display ID)
--
-- Safe to rerun (idempotent). Does not inspect or print user records.

BEGIN;

-- 1. KYC verification & CU display_id on accounts_user
ALTER TABLE IF EXISTS public.accounts_user
    ADD COLUMN IF NOT EXISTS display_id varchar(24) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS profile_photo_encrypted text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS profile_photo_mime varchar(40) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS aadhaar_front_encrypted text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS aadhaar_front_mime varchar(40) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS aadhaar_last_four varchar(4) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS aadhaar_fingerprint varchar(64),
    ADD COLUMN IF NOT EXISTS address_encrypted text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS kyc_status varchar(20) NOT NULL DEFAULT 'unverified',
    ADD COLUMN IF NOT EXISTS digilocker_verified boolean NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS digilocker_reference varchar(120) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS digilocker_connected_at timestamp with time zone;

CREATE INDEX IF NOT EXISTS accounts_user_display_id_idx
    ON public.accounts_user (display_id);

CREATE UNIQUE INDEX IF NOT EXISTS accounts_unique_aadhaar_fp
    ON public.accounts_user (aadhaar_fingerprint)
    WHERE aadhaar_fingerprint IS NOT NULL;

UPDATE public.accounts_user
SET display_id = 'CU' || LPAD(id::text, 5, '0')
WHERE display_id = '' OR display_id IS NULL;

-- 2. Sequential display_id on finance_transaction and marketplace_post (+ reaction_count)
ALTER TABLE IF EXISTS public.finance_transaction
    ADD COLUMN IF NOT EXISTS seq_id bigint,
    ADD COLUMN IF NOT EXISTS display_id varchar(24) NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS finance_transaction_seq_id_uniq
    ON public.finance_transaction (seq_id)
    WHERE seq_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS finance_transaction_display_id_idx
    ON public.finance_transaction (display_id);

ALTER TABLE IF EXISTS public.marketplace_post
    ADD COLUMN IF NOT EXISTS seq_id bigint,
    ADD COLUMN IF NOT EXISTS display_id varchar(24) NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS reaction_count integer NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS marketplace_post_seq_id_uniq
    ON public.marketplace_post (seq_id)
    WHERE seq_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS marketplace_post_display_id_idx
    ON public.marketplace_post (display_id);

-- Backfill sequential IDs safely for existing rows
WITH numbered_tx AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS rn
    FROM public.finance_transaction
    WHERE seq_id IS NULL
),
tx_base AS (SELECT COALESCE(MAX(seq_id), 0) AS mx FROM public.finance_transaction)
UPDATE public.finance_transaction t
SET seq_id = tx_base.mx + n.rn,
    display_id = 'TX' || LPAD((tx_base.mx + n.rn)::text, 6, '0')
FROM numbered_tx n, tx_base
WHERE t.id = n.id;

WITH numbered_p AS (
    SELECT id, ROW_NUMBER() OVER (ORDER BY created_at, id) AS rn
    FROM public.marketplace_post
    WHERE seq_id IS NULL
),
p_base AS (SELECT COALESCE(MAX(seq_id), 0) AS mx FROM public.marketplace_post)
UPDATE public.marketplace_post p
SET seq_id = p_base.mx + n.rn,
    display_id = 'P' || LPAD((p_base.mx + n.rn)::text, 6, '0')
FROM numbered_p n, p_base
WHERE p.id = n.id;

-- 3. Notifications table (A)
CREATE TABLE IF NOT EXISTS public.notification (
    id uuid PRIMARY KEY,
    seq_id bigint UNIQUE,
    display_id varchar(24) NOT NULL DEFAULT '',
    user_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    kind varchar(24) NOT NULL DEFAULT 'system',
    title varchar(160) NOT NULL,
    message varchar(500) NOT NULL DEFAULT '',
    action_path varchar(200) NOT NULL DEFAULT '',
    entity_type varchar(40) NOT NULL DEFAULT '',
    entity_display_id varchar(32) NOT NULL DEFAULT '',
    is_read boolean NOT NULL DEFAULT FALSE,
    read_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notification_user_read_idx
    ON public.notification (user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS notification_display_id_idx
    ON public.notification (display_id);

-- 4. Recovery Agent tables (B)
CREATE TABLE IF NOT EXISTS public.recovery_agent_profile (
    id uuid PRIMARY KEY,
    seq_id bigint UNIQUE,
    display_id varchar(24) NOT NULL DEFAULT '' UNIQUE,
    user_id bigint NOT NULL UNIQUE REFERENCES public.accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    headline varchar(140) NOT NULL DEFAULT '',
    service_regions varchar(200) NOT NULL DEFAULT '',
    experience_years smallint NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
    default_commission_percent numeric(5, 2) NOT NULL DEFAULT 2.50,
    bio text NOT NULL DEFAULT '',
    is_available boolean NOT NULL DEFAULT TRUE,
    is_verified boolean NOT NULL DEFAULT FALSE,
    completed_cases integer NOT NULL DEFAULT 0 CHECK (completed_cases >= 0),
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT recovery_agent_comm_range CHECK (default_commission_percent >= 0 AND default_commission_percent <= 50)
);

CREATE TABLE IF NOT EXISTS public.recovery_request (
    id uuid PRIMARY KEY,
    seq_id bigint UNIQUE,
    display_id varchar(24) NOT NULL DEFAULT '' UNIQUE,
    requester_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    loan_id uuid REFERENCES public.loan(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
    title varchar(140) NOT NULL,
    borrower_name_masked varchar(120) NOT NULL DEFAULT '',
    amount_due numeric(14, 2) NOT NULL,
    currency varchar(3) NOT NULL DEFAULT 'INR',
    commission_percent numeric(5, 2),
    fixed_fee_amount numeric(14, 2),
    region varchar(120) NOT NULL DEFAULT '',
    description text NOT NULL,
    status varchar(20) NOT NULL DEFAULT 'open',
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT recovery_req_amount_pos CHECK (amount_due > 0),
    CONSTRAINT recovery_req_comm_range CHECK (commission_percent IS NULL OR (commission_percent >= 0 AND commission_percent <= 50))
);
CREATE INDEX IF NOT EXISTS recovery_req_status_idx
    ON public.recovery_request (status, created_at);

CREATE TABLE IF NOT EXISTS public.recovery_agreement (
    id uuid PRIMARY KEY,
    seq_id bigint UNIQUE,
    display_id varchar(24) NOT NULL DEFAULT '' UNIQUE,
    request_id uuid NOT NULL REFERENCES public.recovery_request(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    requester_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    agent_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    agreed_commission_percent numeric(5, 2),
    agreed_fixed_fee numeric(14, 2),
    pitch_encrypted text NOT NULL DEFAULT '',
    terms_encrypted text NOT NULL DEFAULT '',
    status_note_encrypted text NOT NULL DEFAULT '',
    status varchar(20) NOT NULL DEFAULT 'proposed',
    requester_confirmed_at timestamp with time zone,
    agent_confirmed_at timestamp with time zone,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT recovery_agr_distinct_users CHECK (requester_id <> agent_id),
    CONSTRAINT recovery_agr_unique_req_agent UNIQUE (request_id, agent_id)
);

CREATE TABLE IF NOT EXISTS public.recovery_audit_event (
    id uuid PRIMARY KEY,
    actor_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    request_id uuid NOT NULL REFERENCES public.recovery_request(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    agreement_id uuid REFERENCES public.recovery_agreement(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
    action varchar(40) NOT NULL,
    note varchar(400) NOT NULL DEFAULT '',
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- 5. Dedicated Messaging tables (G)
CREATE TABLE IF NOT EXISTS public.chat_thread (
    id uuid PRIMARY KEY,
    seq_id bigint UNIQUE,
    display_id varchar(24) NOT NULL DEFAULT '' UNIQUE,
    participant_one_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    participant_two_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    context_label varchar(120) NOT NULL DEFAULT '',
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT chat_thread_distinct_users CHECK (participant_one_id <> participant_two_id),
    CONSTRAINT chat_thread_unique_pair UNIQUE (participant_one_id, participant_two_id)
);

CREATE TABLE IF NOT EXISTS public.chat_message (
    id uuid PRIMARY KEY,
    seq_id bigint UNIQUE,
    display_id varchar(24) NOT NULL DEFAULT '' UNIQUE,
    thread_id uuid NOT NULL REFERENCES public.chat_thread(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    sender_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    body_encrypted text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    read_at timestamp with time zone
);
CREATE INDEX IF NOT EXISTS chat_msg_thread_time_idx
    ON public.chat_message (thread_id, created_at);

-- 6. Reports / Complaints table (H)
CREATE TABLE IF NOT EXISTS public.user_report (
    id uuid PRIMARY KEY,
    seq_id bigint UNIQUE,
    display_id varchar(24) NOT NULL DEFAULT '' UNIQUE,
    reporter_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    category varchar(32) NOT NULL DEFAULT 'other',
    severity varchar(16) NOT NULL DEFAULT 'medium',
    target_type varchar(32) NOT NULL DEFAULT 'general',
    target_id varchar(64) NOT NULL DEFAULT '',
    target_display_id varchar(32) NOT NULL DEFAULT '',
    subject varchar(160) NOT NULL,
    description_encrypted text NOT NULL,
    additional_points jsonb NOT NULL DEFAULT '[]'::jsonb,
    status varchar(20) NOT NULL DEFAULT 'open',
    admin_notes text NOT NULL DEFAULT '',
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS user_report_status_idx
    ON public.user_report (status, created_at);
CREATE INDEX IF NOT EXISTS user_report_reporter_idx
    ON public.user_report (reporter_id, created_at);

COMMIT;
