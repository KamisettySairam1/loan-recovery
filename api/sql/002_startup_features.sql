-- DhanSetu Startup Features Schema Upgrade (002)
-- Features covered:
--   1. Login with Google fields & unique partial index on accounts_user
--   2. Two-party transaction approval / rejection with encrypted comments
--   3. Community marketplace posts, public portfolio profiles, encrypted direct chat & audit events
--   4. Email / WhatsApp communication logs (encrypted recipient & message at rest)
--   5. Floating AI assistant encrypted conversation history
--
-- Safe to rerun (idempotent). Does not print or inspect user records.

BEGIN;

-- 1. Google OAuth columns on accounts_user
ALTER TABLE IF EXISTS public.accounts_user
    ADD COLUMN IF NOT EXISTS google_sub varchar(255),
    ADD COLUMN IF NOT EXISTS auth_provider varchar(20) NOT NULL DEFAULT 'password',
    ADD COLUMN IF NOT EXISTS avatar_url varchar(500) NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS accounts_unique_google_sub
    ON public.accounts_user (google_sub)
    WHERE google_sub IS NOT NULL;

-- 2. Two-party transaction approval fields on finance_transaction
ALTER TABLE IF EXISTS public.finance_transaction
    ADD COLUMN IF NOT EXISTS counterparty_user_id bigint REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    ADD COLUMN IF NOT EXISTS approval_status varchar(20) NOT NULL DEFAULT 'not_required',
    ADD COLUMN IF NOT EXISTS initiator_note_encrypted text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS decision_comment_encrypted text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS decided_by_id bigint REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    ADD COLUMN IF NOT EXISTS decided_at timestamp with time zone;

CREATE INDEX IF NOT EXISTS finance_tx_counterparty_idx
    ON public.finance_transaction (counterparty_user_id, approval_status);

DO $$
BEGIN
    IF to_regclass('public.finance_transaction') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM pg_constraint
           WHERE conname = 'finance_tx_counterparty_required'
             AND conrelid = to_regclass('public.finance_transaction')
       ) THEN
        ALTER TABLE public.finance_transaction
            ADD CONSTRAINT finance_tx_counterparty_required
            CHECK (
                approval_status = 'not_required'
                OR (counterparty_user_id IS NOT NULL AND counterparty_user_id <> user_id)
            );
    END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.finance_tx_approval_event (
    id uuid PRIMARY KEY,
    transaction_id uuid NOT NULL REFERENCES public.finance_transaction(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    actor_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    action varchar(20) NOT NULL,
    comment_encrypted text NOT NULL DEFAULT '',
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS finance_tx_approval_event_tx_idx
    ON public.finance_tx_approval_event (transaction_id);
CREATE INDEX IF NOT EXISTS finance_tx_approval_event_actor_idx
    ON public.finance_tx_approval_event (actor_id);

-- 3. Portfolio profiles, marketplace posts, encrypted direct chat, and audit log
CREATE TABLE IF NOT EXISTS public.portfolio_profile (
    id uuid PRIMARY KEY,
    user_id bigint NOT NULL UNIQUE REFERENCES public.accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    headline varchar(140) NOT NULL DEFAULT '',
    bio text NOT NULL DEFAULT '',
    investment_strategy text NOT NULL DEFAULT '',
    experience_years smallint NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
    track_record_summary text NOT NULL DEFAULT '',
    specialties jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_public boolean NOT NULL DEFAULT TRUE,
    is_verified boolean NOT NULL DEFAULT FALSE,
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.marketplace_post (
    id uuid PRIMARY KEY,
    record_id uuid NOT NULL DEFAULT gen_random_uuid(),
    version_number integer NOT NULL DEFAULT 1,
    active_flag boolean NOT NULL DEFAULT TRUE,
    current_flag boolean NOT NULL DEFAULT TRUE,
    delete_flag boolean NOT NULL DEFAULT FALSE,
    author_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    post_type varchar(24) NOT NULL DEFAULT 'lending_offer',
    title varchar(140) NOT NULL,
    summary varchar(280) NOT NULL DEFAULT '',
    description text NOT NULL,
    amount numeric(14, 2),
    currency varchar(3) NOT NULL DEFAULT 'INR',
    interest_rate numeric(5, 2),
    expected_return_rate numeric(5, 2),
    tenure_months integer,
    risk_level varchar(16) NOT NULL DEFAULT 'not_specified',
    portfolio_highlights jsonb NOT NULL DEFAULT '[]'::jsonb,
    tags jsonb NOT NULL DEFAULT '[]'::jsonb,
    post_status varchar(16) NOT NULL DEFAULT 'open',
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT marketplace_post_amount_pos CHECK (amount IS NULL OR amount > 0),
    CONSTRAINT marketplace_post_rate_range CHECK (interest_rate IS NULL OR (interest_rate >= 0 AND interest_rate <= 100)),
    CONSTRAINT marketplace_post_tenure_range CHECK (tenure_months IS NULL OR (tenure_months >= 1 AND tenure_months <= 600)),
    CONSTRAINT marketplace_post_unique_record_version UNIQUE (record_id, version_number),
    CONSTRAINT marketplace_post_version_number_gte_1 CHECK (version_number >= 1),
    CONSTRAINT marketplace_post_lifecycle_flags_valid CHECK (
        NOT (delete_flag AND (active_flag OR current_flag))
        AND NOT (NOT active_flag AND current_flag)
    )
);
CREATE INDEX IF NOT EXISTS marketplace_post_record_id_idx
    ON public.marketplace_post (record_id);
CREATE INDEX IF NOT EXISTS marketplace_post_type_idx
    ON public.marketplace_post (post_type, post_status);
CREATE INDEX IF NOT EXISTS marketplace_post_author_idx
    ON public.marketplace_post (author_id, created_at);

CREATE TABLE IF NOT EXISTS public.direct_conversation (
    id uuid PRIMARY KEY,
    post_id uuid REFERENCES public.marketplace_post(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
    participant_one_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    participant_two_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now(),
    CONSTRAINT direct_conv_distinct_users CHECK (participant_one_id <> participant_two_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS direct_conv_unique_pair_post
    ON public.direct_conversation (participant_one_id, participant_two_id, post_id)
    WHERE post_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS direct_conv_unique_pair_null
    ON public.direct_conversation (participant_one_id, participant_two_id)
    WHERE post_id IS NULL;
CREATE INDEX IF NOT EXISTS direct_conversation_p1_idx
    ON public.direct_conversation (participant_one_id);
CREATE INDEX IF NOT EXISTS direct_conversation_p2_idx
    ON public.direct_conversation (participant_two_id);

CREATE TABLE IF NOT EXISTS public.direct_message (
    id uuid PRIMARY KEY,
    conversation_id uuid NOT NULL REFERENCES public.direct_conversation(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    sender_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    body_encrypted text NOT NULL,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    read_at timestamp with time zone
);
CREATE INDEX IF NOT EXISTS direct_msg_conv_time_idx
    ON public.direct_message (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS direct_msg_sender_idx
    ON public.direct_message (sender_id);

CREATE TABLE IF NOT EXISTS public.marketplace_audit_event (
    id uuid PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    post_id uuid REFERENCES public.marketplace_post(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    action varchar(32) NOT NULL,
    previous_state jsonb,
    new_state jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS marketplace_audit_event_user_idx
    ON public.marketplace_audit_event (user_id);
CREATE INDEX IF NOT EXISTS marketplace_audit_event_post_idx
    ON public.marketplace_audit_event (post_id);

-- 4. Email & WhatsApp communication logs (encrypted recipient & message)
CREATE TABLE IF NOT EXISTS public.communication_log (
    id uuid PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED,
    channel varchar(16) NOT NULL,
    recipient_encrypted text NOT NULL,
    recipient_masked varchar(120) NOT NULL,
    subject varchar(200) NOT NULL DEFAULT '',
    message_encrypted text NOT NULL,
    entity_type varchar(32) NOT NULL DEFAULT 'general',
    entity_id varchar(64) NOT NULL DEFAULT '',
    status varchar(20) NOT NULL,
    provider varchar(32) NOT NULL,
    error_message varchar(300) NOT NULL DEFAULT '',
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS comm_log_user_channel_idx
    ON public.communication_log (user_id, channel, created_at);

-- 5. Floating AI assistant encrypted Q&A history
CREATE TABLE IF NOT EXISTS public.assistant_message (
    id uuid PRIMARY KEY,
    user_id bigint NOT NULL REFERENCES public.accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
    prompt_encrypted text NOT NULL,
    reply_encrypted text NOT NULL,
    engine varchar(32) NOT NULL DEFAULT 'dhansetu_live',
    created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assistant_msg_user_time_idx
    ON public.assistant_message (user_id, created_at);

COMMIT;
