# DhanSetu — PostgreSQL Database Schema Reference

> **Generated directly from the live PostgreSQL `public` schema.**  
> Total tables documented: **43**

This guide is written for new developers joining **DhanSetu** so you can quickly understand every table, column, constraint, index, and design convention without reading dozens of migrations.

## Core Conventions & Design Patterns

1. **Record Versioning & Lifecycle Flags (`record_id`, `version_number`, `is_active`, `is_current`, `is_deleted`)**
   - Core financial entities (`finance_*`, `loan`, `financial_group`, `reminder`, `user_preference`) never overwrite historical rows in place during edits.
   - Editing creates a new version (`version_number + 1`) sharing the same `record_id`, marks the previous row `is_current = FALSE`, and keeps `display_id` stable on `v1` (with `seq_id = NULL` on subsequent versions so `UNIQUE(seq_id)` never collides).
   - A `CHECK` constraint enforces valid combinations of `is_active`, `is_current`, and `is_deleted`. Queries for active totals must filter `is_active = TRUE AND is_current = TRUE AND is_deleted = FALSE`.
2. **Sequential Numeric IDs & Display IDs (`seq_id`, `display_id`)**
   - Backend rows use UUID primary keys (or bigint identity), plus human-friendly prefixed IDs for UI display and support:
     - Customers (`accounts_user`): `CU00001`
     - Recovery Agents (`recovery_agent_profile`): `RA00001`
     - Recovery Requests (`recovery_request`): `RR00001`
     - Recovery Agreements (`recovery_agreement`): `AG00001`
     - Community Posts (`marketplace_post`): `P000001`
     - Transactions (`finance_transaction`): `TX000001`
     - Notifications (`notification`): `NT000001`
     - Chat Threads / Messages (`chat_thread` / `chat_message`): `TH00001` / `MSG000001`
     - Reports / Complaints (`user_report`): `RP00001`
3. **Encryption at Rest**
   - **PAN:** Fernet-encrypted with `PAN_ENCRYPTION_KEY`, paired with unique HMAC-SHA256 `pan_fingerprint` and masked `pan_last4` (`******234F`). Plaintext PAN is never returned.
   - **Application Secrets (`DATA_ENCRYPTION_KEY`, `MultiFernet` rotation-ready):** Used for profile photos, Aadhaar front images, Aadhaar number, residential address, direct chat messages (`direct_message`, `chat_message`), two-party transaction notes/comments, AI assistant Q&A, communication logs, session IPs, recovery proposals/terms, and complaint descriptions.
4. **Append-Only Audit Tables (`*_audit_event`, `finance_tx_approval_event`)**
   - Never update or delete audit rows; they record every state change for compliance, disputes, and debugging.
5. **DB-Driven Feature Flags (`app_feature`)**
   - Changing `is_enabled` or `config` JSON (e.g. `display_name`, `route`, `icon`, `description`) updates navigation, routes, and page headings with zero code redeploy. Both backend (`api/apps/features/defaults.py`) and frontend (`web/src/app/FeatureConfigContext.tsx`) maintain safe fallbacks.
6. **PostgreSQL Test Role Note**
   - In local `.env`, `dhansetu_app` does not have `CREATEDB`. Run automated Django tests with an in-memory SQLite database override, and apply PostgreSQL changes via idempotent SQL scripts in `api/sql/` followed by `manage.py migrate --fake <app> <migration>`.

## High-Level ER Diagram

```mermaid
erDiagram
    accounts_user ||--o{ user_session : tracks
    accounts_user ||--o| user_preference : has
    accounts_user ||--o{ finance_account : owns
    accounts_user ||--o{ finance_transaction : owns
    accounts_user ||--o{ finance_transaction : counterparty
    finance_transaction ||--o{ finance_tx_approval_event : logs
    accounts_user ||--o{ finance_asset : owns
    accounts_user ||--o{ finance_liability : owns
    accounts_user ||--o{ finance_monthly_budget : sets
    accounts_user ||--o{ finance_goal : tracks
    accounts_user ||--o{ loan : owns
    accounts_user ||--o{ financial_group : owns
    financial_group ||--o{ group_member : includes
    financial_group ||--o{ group_contribution : records
    accounts_user ||--o{ reminder : sets
    accounts_user ||--o| portfolio_profile : publishes
    accounts_user ||--o{ marketplace_post : authors
    direct_conversation ||--o{ direct_message : contains
    accounts_user ||--o| recovery_agent_profile : registers
    accounts_user ||--o{ recovery_request : posts
    recovery_request ||--o{ recovery_agreement : spawns
    recovery_agent_profile ||--o{ recovery_agreement : handles
    chat_thread ||--o{ chat_message : contains
    accounts_user ||--o{ notification : receives
    accounts_user ||--o{ user_report : submits
    accounts_user ||--o{ assistant_message : asks
    accounts_user ||--o{ communication_log : sends
```

## Quick Table Index

| Domain | Tables |
| --- | --- |
| 1. Accounts, KYC & Session Security | `accounts_user`, `user_session`, `user_preference` |
| 2. Feature Configuration (DB-Driven Flags & UI Meta) | `app_feature` |
| 3. Personal Finance & Two-Party Approvals | `finance_account`, `finance_transaction`, `finance_tx_approval_event`, `finance_asset`, `finance_liability`, `finance_monthly_budget`, `finance_goal`, `finance_audit_event` |
| 4. Loans | `loan`, `loan_audit_event` |
| 5. Financial Groups | `financial_group`, `group_member`, `group_contribution`, `group_audit_event` |
| 6. Reminders | `reminder` |
| 7. Community Marketplace & Portfolio Showcase | `portfolio_profile`, `marketplace_post`, `direct_conversation`, `direct_message`, `marketplace_audit_event` |
| 8. Assisted Recovery & Agents | `recovery_agent_profile`, `recovery_request`, `recovery_agreement`, `recovery_audit_event` |
| 9. Dedicated Messaging (Redis-Ready) | `chat_thread`, `chat_message` |
| 10. Notifications & Complaints / Reports | `notification`, `user_report` |
| 11. AI Assistant & External Communications | `assistant_message`, `communication_log` |
| 12. Django Framework & Auth System Tables | `accounts_user_groups`, `accounts_user_user_permissions`, `auth_group`, `auth_group_permissions`, `auth_permission`, `django_admin_log`, `django_content_type`, `django_migrations`, `django_session` |

## 1. Accounts, KYC & Session Security

### `accounts_user`

**Use case:** Master user account table for DhanSetu. Stores authentication credentials, Google OAuth link, income context, encrypted PAN (with HMAC fingerprint & last-4 mask), encrypted KYC profile photo / Aadhaar front photo / address, DigiLocker readiness fields, sequential `seq_id` / `display_id` (`CU00001`), and lifecycle flags.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `password` | `varchar(128)` | NO | — |
| `last_login` | `timestamp with time zone` | YES | — |
| `is_superuser` | `boolean` | NO | — |
| `username` | `varchar(150)` | NO | — |
| `first_name` | `varchar(150)` | NO | — |
| `last_name` | `varchar(150)` | NO | — |
| `email` | `varchar(254)` | NO | — |
| `is_staff` | `boolean` | NO | — |
| `is_active` | `boolean` | NO | — |
| `date_joined` | `timestamp with time zone` | NO | — |
| `mobile_number` | `varchar(20)` | NO | — |
| `is_current` | `boolean` | NO | — |
| `is_deleted` | `boolean` | NO | — |
| `annual_gross_income` | `numeric(14,2)` | YES | — |
| `monthly_take_home_income` | `numeric(14,2)` | YES | — |
| `pan_encrypted` | `text` | NO | `''::text` |
| `pan_fingerprint` | `varchar(64)` | YES | — |
| `pan_last_four` | `varchar(4)` | NO | `''::character varying` |
| `google_sub` | `varchar(255)` | YES | — |
| `auth_provider` | `varchar(20)` | NO | `'password'::character varying` |
| `avatar_url` | `varchar(500)` | NO | `''::character varying` |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `profile_photo_encrypted` | `text` | NO | `''::text` |
| `profile_photo_mime` | `varchar(40)` | NO | `''::character varying` |
| `aadhaar_front_encrypted` | `text` | NO | `''::text` |
| `aadhaar_front_mime` | `varchar(40)` | NO | `''::character varying` |
| `aadhaar_last_four` | `varchar(4)` | NO | `''::character varying` |
| `aadhaar_fingerprint` | `varchar(64)` | YES | — |
| `address_encrypted` | `text` | NO | `''::text` |
| `kyc_status` | `varchar(20)` | NO | `'unverified'::character varying` |
| `digilocker_verified` | `boolean` | NO | `false` |
| `digilocker_reference` | `varchar(120)` | NO | `''::character varying` |
| `digilocker_connected_at` | `timestamp with time zone` | YES | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `accounts_user_income_nonnegative` | CHECK | `CHECK ((((annual_gross_income IS NULL) OR (annual_gross_income >= (0)::numeric)) AND ((monthly_take_home_income IS NULL) OR (monthly_take_home_income >= (0)::numeric))))` |
| `accounts_user_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `accounts_user_username_key` | UNIQUE | `UNIQUE (username)` |

#### Indexes

- `accounts_unique_aadhaar_fp`: `CREATE UNIQUE INDEX accounts_unique_aadhaar_fp ON public.accounts_user USING btree (aadhaar_fingerprint) WHERE (aadhaar_fingerprint IS NOT NULL)`
- `accounts_unique_google_sub`: `CREATE UNIQUE INDEX accounts_unique_google_sub ON public.accounts_user USING btree (google_sub) WHERE (google_sub IS NOT NULL)`
- `accounts_unique_pan_fingerprint`: `CREATE UNIQUE INDEX accounts_unique_pan_fingerprint ON public.accounts_user USING btree (pan_fingerprint) WHERE (pan_fingerprint IS NOT NULL)`
- `accounts_user_display_id_idx`: `CREATE INDEX accounts_user_display_id_idx ON public.accounts_user USING btree (display_id)`
- `accounts_user_pkey`: `CREATE UNIQUE INDEX accounts_user_pkey ON public.accounts_user USING btree (id)`
- `accounts_user_username_6088629e_like`: `CREATE INDEX accounts_user_username_6088629e_like ON public.accounts_user USING btree (username varchar_pattern_ops)`
- `accounts_user_username_key`: `CREATE UNIQUE INDEX accounts_user_username_key ON public.accounts_user USING btree (username)`

### `user_session`

**Use case:** Tracks every active and historical authenticated device session (hashed Django session key, device label, browser/OS, encrypted IP, masked IP, User-Agent fingerprint hash, auto-expiry `expires_at`, and suspicious-activity revocation flags). Enforces the max concurrent device limit (default 2) and powers remote sign-out in `/settings`.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |
| `session_key_hash` | `varchar(64)` | NO | — |
| `device_label` | `varchar(120)` | NO | — |
| `browser` | `varchar(64)` | NO | `''::character varying` |
| `os_name` | `varchar(64)` | NO | `''::character varying` |
| `device_type` | `varchar(16)` | NO | `'desktop'::character varying` |
| `ip_address_encrypted` | `text` | NO | `''::text` |
| `ip_masked` | `varchar(64)` | NO | `''::character varying` |
| `ip_subnet` | `varchar(64)` | NO | `''::character varying` |
| `user_agent_hash` | `varchar(64)` | NO | — |
| `is_active` | `boolean` | NO | `true` |
| `suspicious_flag` | `boolean` | NO | `false` |
| `suspicious_note` | `varchar(200)` | NO | `''::character varying` |
| `revoked_reason` | `varchar(64)` | NO | `''::character varying` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `last_seen_at` | `timestamp with time zone` | NO | `now()` |
| `expires_at` | `timestamp with time zone` | NO | — |
| `revoked_at` | `timestamp with time zone` | YES | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `user_session_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `user_session_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `user_session_session_key_hash_key` | UNIQUE | `UNIQUE (session_key_hash)` |

#### Indexes

- `user_session_active_idx`: `CREATE INDEX user_session_active_idx ON public.user_session USING btree (user_id, is_active, expires_at)`
- `user_session_pkey`: `CREATE UNIQUE INDEX user_session_pkey ON public.user_session USING btree (id)`
- `user_session_session_key_hash_key`: `CREATE UNIQUE INDEX user_session_session_key_hash_key ON public.user_session USING btree (session_key_hash)`

### `user_preference`

**Use case:** Stores per-user UI preferences such as `theme` (`light` or `dark`). Uses versioned record fields for auditability.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `theme` | `varchar(8)` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `is_active` | `boolean` | NO | — |
| `is_current` | `boolean` | NO | — |
| `is_deleted` | `boolean` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `preferences_userpreference_user_id_e3bbbf43_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `preferences_userpreference_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `preferences_userpreference_user_id_key` | UNIQUE | `UNIQUE (user_id)` |

#### Indexes

- `preferences_userpreference_pkey`: `CREATE UNIQUE INDEX preferences_userpreference_pkey ON public.user_preference USING btree (id)`
- `preferences_userpreference_user_id_key`: `CREATE UNIQUE INDEX preferences_userpreference_user_id_key ON public.user_preference USING btree (user_id)`

## 2. Feature Configuration (DB-Driven Flags & UI Meta)

### `app_feature`

**Use case:** DB-driven feature flag and UI metadata registry. Controls `is_enabled`, `is_public`, `sort_order`, and JSON `config` (`display_name`, `module_label`, `route`, `icon`, `eyebrow`, `title`, `description`, `subtitle`, `create_label`, etc.) so UI names and availability can change directly in PostgreSQL without redeploying code.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `feature_key` | `varchar(64)` | NO | — |
| `module_key` | `varchar(40)` | NO | `'system'::character varying` |
| `is_enabled` | `boolean` | NO | `true` |
| `is_public` | `boolean` | NO | `false` |
| `sort_order` | `integer` | NO | `100` |
| `config` | `jsonb` | NO | `'{}'::jsonb` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `app_feature_sort_order_check` | CHECK | `CHECK ((sort_order >= 0))` |
| `app_feature_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `app_feature_feature_key_key` | UNIQUE | `UNIQUE (feature_key)` |

#### Indexes

- `app_feature_feature_key_key`: `CREATE UNIQUE INDEX app_feature_feature_key_key ON public.app_feature USING btree (feature_key)`
- `app_feature_mod_en_idx`: `CREATE INDEX app_feature_mod_en_idx ON public.app_feature USING btree (module_key, is_enabled)`
- `app_feature_pkey`: `CREATE UNIQUE INDEX app_feature_pkey ON public.app_feature USING btree (id)`

## 3. Personal Finance & Two-Party Approvals

### `finance_account`

**Use case:** Tracks user financial accounts (cash, bank, savings, wallets, custom types) and current balances used in tracked net position calculations.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `name` | `varchar(80)` | NO | — |
| `account_type` | `varchar(32)` | NO | — |
| `balance` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_account_balance_nonnegative` | CHECK | `CHECK ((balance >= (0)::numeric))` |
| `finance_account_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `finance_account_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `finance_financeaccount_user_id_738de6a6_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_financeaccount_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `finance_account_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `finance_account_record_id_idx`: `CREATE INDEX finance_account_record_id_idx ON public.finance_account USING btree (record_id)`
- `finance_account_unique_record_version`: `CREATE UNIQUE INDEX finance_account_unique_record_version ON public.finance_account USING btree (record_id, version_number)`
- `finance_financeaccount_pkey`: `CREATE UNIQUE INDEX finance_financeaccount_pkey ON public.finance_account USING btree (id)`
- `finance_financeaccount_user_id_738de6a6`: `CREATE INDEX finance_financeaccount_user_id_738de6a6 ON public.finance_account USING btree (user_id)`

### `finance_transaction`

**Use case:** Ledger of income, expenses, transfers, and repayments. Supports versioned edits (`record_id` / `version_number`), sequential `display_id` (`TX000001`), idempotency keys, and optional **two-party approval** (`counterparty_id`, `approval_status`, encrypted `initiator_note` & `counterparty_comment`). Only active, current, non-deleted, approved/self-recorded transactions affect totals and budgets.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `kind` | `varchar(16)` | NO | — |
| `amount` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | — |
| `category` | `varchar(64)` | NO | — |
| `description` | `varchar(240)` | NO | — |
| `transaction_date` | `date` | NO | — |
| `idempotency_key` | `varchar(64)` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |
| `counterparty_user_id` | `bigint` | YES | — |
| `approval_status` | `varchar(20)` | NO | `'not_required'::character varying` |
| `initiator_note_encrypted` | `text` | NO | `''::text` |
| `decision_comment_encrypted` | `text` | NO | `''::text` |
| `decided_by_id` | `bigint` | YES | — |
| `decided_at` | `timestamp with time zone` | YES | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_transaction_amount_positive` | CHECK | `CHECK ((amount > (0)::numeric))` |
| `finance_transaction_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `finance_transaction_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `finance_tx_counterparty_required` | CHECK | `CHECK ((((approval_status)::text = 'not_required'::text) OR ((counterparty_user_id IS NOT NULL) AND (counterparty_user_id <> user_id))))` |
| `finance_financetransaction_user_id_81a8a821_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_transaction_counterparty_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (counterparty_user_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `finance_transaction_decided_by_id_fkey` | FOREIGN KEY | `FOREIGN KEY (decided_by_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `finance_financetransaction_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `finance_transaction_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `finance_financetransaction_pkey`: `CREATE UNIQUE INDEX finance_financetransaction_pkey ON public.finance_transaction USING btree (id)`
- `finance_financetransaction_user_id_81a8a821`: `CREATE INDEX finance_financetransaction_user_id_81a8a821 ON public.finance_transaction USING btree (user_id)`
- `finance_transaction_display_id_idx`: `CREATE INDEX finance_transaction_display_id_idx ON public.finance_transaction USING btree (display_id)`
- `finance_transaction_record_id_idx`: `CREATE INDEX finance_transaction_record_id_idx ON public.finance_transaction USING btree (record_id)`
- `finance_transaction_seq_id_uniq`: `CREATE UNIQUE INDEX finance_transaction_seq_id_uniq ON public.finance_transaction USING btree (seq_id) WHERE (seq_id IS NOT NULL)`
- `finance_transaction_unique_record_version`: `CREATE UNIQUE INDEX finance_transaction_unique_record_version ON public.finance_transaction USING btree (record_id, version_number)`
- `finance_tx_counterparty_idx`: `CREATE INDEX finance_tx_counterparty_idx ON public.finance_transaction USING btree (counterparty_user_id, approval_status)`
- `finance_tx_user_date_idx`: `CREATE INDEX finance_tx_user_date_idx ON public.finance_transaction USING btree (user_id, transaction_date)`
- `finance_unique_user_idempotency_key`: `CREATE UNIQUE INDEX finance_unique_user_idempotency_key ON public.finance_transaction USING btree (user_id, idempotency_key) WHERE (((idempotency_key)::text <> ''::text) AND (current_flag = true))`

### `finance_tx_approval_event`

**Use case:** Append-only audit trail recording every state change (`submitted`, `approved`, `rejected`, etc.) on two-party transactions with actor, status transition, and encrypted comment.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `transaction_id` | `uuid` | NO | — |
| `actor_id` | `bigint` | NO | — |
| `action` | `varchar(20)` | NO | — |
| `comment_encrypted` | `text` | NO | `''::text` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_tx_approval_event_actor_id_fkey` | FOREIGN KEY | `FOREIGN KEY (actor_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `finance_tx_approval_event_transaction_id_fkey` | FOREIGN KEY | `FOREIGN KEY (transaction_id) REFERENCES finance_transaction(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `finance_tx_approval_event_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `finance_tx_approval_event_actor_idx`: `CREATE INDEX finance_tx_approval_event_actor_idx ON public.finance_tx_approval_event USING btree (actor_id)`
- `finance_tx_approval_event_pkey`: `CREATE UNIQUE INDEX finance_tx_approval_event_pkey ON public.finance_tx_approval_event USING btree (id)`
- `finance_tx_approval_event_tx_idx`: `CREATE INDEX finance_tx_approval_event_tx_idx ON public.finance_tx_approval_event USING btree (transaction_id)`

### `finance_asset`

**Use case:** Tracks user assets held outside cash/bank accounts (investments, gold, property, custom types) for net position summaries.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `name` | `varchar(100)` | NO | — |
| `asset_type` | `varchar(40)` | NO | — |
| `value` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | — |
| `as_of_date` | `date` | NO | — |
| `description` | `varchar(240)` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_asset_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `finance_asset_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `financial_asset_value_positive` | CHECK | `CHECK ((value > (0)::numeric))` |
| `finance_financialasset_user_id_6c51be54_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_financialasset_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `finance_asset_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `finance_asset_record_id_idx`: `CREATE INDEX finance_asset_record_id_idx ON public.finance_asset USING btree (record_id)`
- `finance_asset_unique_record_version`: `CREATE UNIQUE INDEX finance_asset_unique_record_version ON public.finance_asset USING btree (record_id, version_number)`
- `finance_financialasset_pkey`: `CREATE UNIQUE INDEX finance_financialasset_pkey ON public.finance_asset USING btree (id)`
- `finance_financialasset_user_id_6c51be54`: `CREATE INDEX finance_financialasset_user_id_6c51be54 ON public.finance_asset USING btree (user_id)`

### `finance_liability`

**Use case:** Tracks non-loan financial obligations (credit card dues, EMIs, payables, custom types) deducted from net position.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `name` | `varchar(100)` | NO | — |
| `liability_type` | `varchar(40)` | NO | — |
| `outstanding_amount` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | — |
| `due_date` | `date` | YES | — |
| `description` | `varchar(240)` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_liability_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `finance_liability_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `financial_liability_amount_positive` | CHECK | `CHECK ((outstanding_amount > (0)::numeric))` |
| `finance_financialliability_user_id_96e0e35a_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_financialliability_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `finance_liability_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `finance_financialliability_pkey`: `CREATE UNIQUE INDEX finance_financialliability_pkey ON public.finance_liability USING btree (id)`
- `finance_financialliability_user_id_96e0e35a`: `CREATE INDEX finance_financialliability_user_id_96e0e35a ON public.finance_liability USING btree (user_id)`
- `finance_liability_record_id_idx`: `CREATE INDEX finance_liability_record_id_idx ON public.finance_liability USING btree (record_id)`
- `finance_liability_unique_record_version`: `CREATE UNIQUE INDEX finance_liability_unique_record_version ON public.finance_liability USING btree (record_id, version_number)`

### `finance_monthly_budget`

**Use case:** Defines per-month spending limits by category (generic free-form text or suggested categories). Compared live against actual recorded monthly expenses.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `month` | `date` | NO | — |
| `category` | `varchar(64)` | NO | — |
| `limit_amount` | `numeric(14,2)` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_monthly_budget_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `finance_monthly_budget_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `monthly_budget_limit_positive` | CHECK | `CHECK ((limit_amount > (0)::numeric))` |
| `monthly_budget_month_first_day` | CHECK | `CHECK ((EXTRACT(day FROM month) = (1)::numeric))` |
| `finance_monthlybudget_user_id_b613208e_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_monthlybudget_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `finance_monthly_budget_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `finance_budget_user_month_idx`: `CREATE INDEX finance_budget_user_month_idx ON public.finance_monthly_budget USING btree (user_id, month)`
- `finance_monthly_budget_record_id_idx`: `CREATE INDEX finance_monthly_budget_record_id_idx ON public.finance_monthly_budget USING btree (record_id)`
- `finance_monthly_budget_unique_record_version`: `CREATE UNIQUE INDEX finance_monthly_budget_unique_record_version ON public.finance_monthly_budget USING btree (record_id, version_number)`
- `finance_monthlybudget_pkey`: `CREATE UNIQUE INDEX finance_monthlybudget_pkey ON public.finance_monthly_budget USING btree (id)`
- `finance_monthlybudget_user_id_b613208e`: `CREATE INDEX finance_monthlybudget_user_id_b613208e ON public.finance_monthly_budget USING btree (user_id)`
- `finance_unique_active_budget`: `CREATE UNIQUE INDEX finance_unique_active_budget ON public.finance_monthly_budget USING btree (user_id, month, category) WHERE ((current_flag = true) AND (delete_flag = false))`

### `finance_goal`

**Use case:** Tracks personal savings/financial goals with target amount, current progress, target date, and status (`active`, `completed`, etc.).

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `name` | `varchar(100)` | NO | — |
| `target_amount` | `numeric(14,2)` | NO | — |
| `current_amount` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | — |
| `target_date` | `date` | YES | — |
| `status` | `varchar(12)` | NO | — |
| `description` | `varchar(240)` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_goal_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `finance_goal_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `financial_goal_current_lte_target` | CHECK | `CHECK ((current_amount <= target_amount))` |
| `financial_goal_current_nonnegative` | CHECK | `CHECK ((current_amount >= (0)::numeric))` |
| `financial_goal_target_positive` | CHECK | `CHECK ((target_amount > (0)::numeric))` |
| `finance_financialgoal_user_id_5bb0cf05_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_financialgoal_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `finance_goal_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `finance_financialgoal_pkey`: `CREATE UNIQUE INDEX finance_financialgoal_pkey ON public.finance_goal USING btree (id)`
- `finance_financialgoal_user_id_5bb0cf05`: `CREATE INDEX finance_financialgoal_user_id_5bb0cf05 ON public.finance_goal USING btree (user_id)`
- `finance_goal_record_id_idx`: `CREATE INDEX finance_goal_record_id_idx ON public.finance_goal USING btree (record_id)`
- `finance_goal_unique_record_version`: `CREATE UNIQUE INDEX finance_goal_unique_record_version ON public.finance_goal USING btree (record_id, version_number)`

### `finance_audit_event`

**Use case:** Append-only audit log for mutations across accounts, transactions, assets, liabilities, budgets, and goals.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `action` | `varchar(32)` | NO | — |
| `previous_state` | `jsonb` | YES | — |
| `new_state` | `jsonb` | YES | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `transaction_id` | `uuid` | YES | — |
| `user_id` | `bigint` | NO | — |
| `entity_id` | `uuid` | YES | — |
| `entity_type` | `varchar(32)` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `finance_audit_target_required` | CHECK | `CHECK (((transaction_id IS NOT NULL) OR ((transaction_id IS NULL) AND ((entity_type)::text > ''::text) AND (entity_id IS NOT NULL))))` |
| `finance_financialaud_transaction_id_d4d86eb2_fk_finance_f` | FOREIGN KEY | `FOREIGN KEY (transaction_id) REFERENCES finance_transaction(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_financialaud_user_id_c88b9fdf_fk_accounts_` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `finance_financialauditevent_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `finance_financialauditevent_pkey`: `CREATE UNIQUE INDEX finance_financialauditevent_pkey ON public.finance_audit_event USING btree (id)`
- `finance_financialauditevent_transaction_id_d4d86eb2`: `CREATE INDEX finance_financialauditevent_transaction_id_d4d86eb2 ON public.finance_audit_event USING btree (transaction_id)`
- `finance_financialauditevent_user_id_c88b9fdf`: `CREATE INDEX finance_financialauditevent_user_id_c88b9fdf ON public.finance_audit_event USING btree (user_id)`

## 4. Loans

### `loan`

**Use case:** Personal lending and borrowing records with generated `LN-XXXXXXXXXX` reference (unique on `version_number = 1`), counterparty name, direction (`lent`/`borrowed`), principal, due date, and full record versioning.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `reference` | `varchar(32)` | NO | — |
| `counterparty_name` | `varchar(120)` | NO | — |
| `direction` | `varchar(10)` | NO | — |
| `principal` | `numeric(14,2)` | NO | — |
| `outstanding` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | — |
| `due_date` | `date` | NO | — |
| `status` | `varchar(12)` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `loan_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `loan_outstanding_within_principal` | CHECK | `CHECK (((outstanding >= (0)::numeric) AND (outstanding <= principal)))` |
| `loan_principal_positive` | CHECK | `CHECK ((principal > (0)::numeric))` |
| `loan_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `loans_loan_user_id_7cb20d8b_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `loans_loan_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `loan_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `loan_record_id_idx`: `CREATE INDEX loan_record_id_idx ON public.loan USING btree (record_id)`
- `loan_unique_record_version`: `CREATE UNIQUE INDEX loan_unique_record_version ON public.loan USING btree (record_id, version_number)`
- `loan_unique_reference_v1`: `CREATE UNIQUE INDEX loan_unique_reference_v1 ON public.loan USING btree (reference) WHERE (version_number = 1)`
- `loans_loan_pkey`: `CREATE UNIQUE INDEX loans_loan_pkey ON public.loan USING btree (id)`
- `loans_loan_user_id_7cb20d8b`: `CREATE INDEX loans_loan_user_id_7cb20d8b ON public.loan USING btree (user_id)`

### `loan_audit_event`

**Use case:** Append-only audit log capturing create/update/lifecycle/delete events on `loan` records.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `action` | `varchar(32)` | NO | — |
| `previous_state` | `jsonb` | YES | — |
| `new_state` | `jsonb` | YES | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `loan_id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `loans_loanauditevent_loan_id_d5a4d467_fk_loans_loan_id` | FOREIGN KEY | `FOREIGN KEY (loan_id) REFERENCES loan(id) DEFERRABLE INITIALLY DEFERRED` |
| `loans_loanauditevent_user_id_5baca091_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `loans_loanauditevent_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `loans_loanauditevent_loan_id_d5a4d467`: `CREATE INDEX loans_loanauditevent_loan_id_d5a4d467 ON public.loan_audit_event USING btree (loan_id)`
- `loans_loanauditevent_pkey`: `CREATE UNIQUE INDEX loans_loanauditevent_pkey ON public.loan_audit_event USING btree (id)`
- `loans_loanauditevent_user_id_5baca091`: `CREATE INDEX loans_loanauditevent_user_id_5baca091 ON public.loan_audit_event USING btree (user_id)`

## 5. Financial Groups

### `financial_group`

**Use case:** Shared group container (chit funds, trip splits, family pools, group contributions) owned by a user with optional settlement due date and versioning.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `name` | `varchar(100)` | NO | — |
| `purpose` | `varchar(240)` | NO | — |
| `settlement_due` | `date` | YES | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `owner_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `financial_group_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `financial_group_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `groups_financialgroup_owner_id_ab1268aa_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (owner_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_financialgroup_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `financial_group_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `financial_group_record_id_idx`: `CREATE INDEX financial_group_record_id_idx ON public.financial_group USING btree (record_id)`
- `financial_group_unique_record_version`: `CREATE UNIQUE INDEX financial_group_unique_record_version ON public.financial_group USING btree (record_id, version_number)`
- `groups_financialgroup_owner_id_ab1268aa`: `CREATE INDEX groups_financialgroup_owner_id_ab1268aa ON public.financial_group USING btree (owner_id)`
- `groups_financialgroup_pkey`: `CREATE UNIQUE INDEX groups_financialgroup_pkey ON public.financial_group USING btree (id)`

### `group_member`

**Use case:** Members belonging to a specific version of a `financial_group`, tracking display name and linked optional `accounts_user`.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `display_name` | `varchar(100)` | NO | — |
| `role` | `varchar(10)` | NO | — |
| `joined_at` | `timestamp with time zone` | NO | — |
| `group_id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `group_member_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `group_member_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `groups_groupmember_group_id_1c1b676d_fk_groups_fi` | FOREIGN KEY | `FOREIGN KEY (group_id) REFERENCES financial_group(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_groupmember_user_id_f9e9f041_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_groupmember_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `group_member_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `group_member_record_id_idx`: `CREATE INDEX group_member_record_id_idx ON public.group_member USING btree (record_id)`
- `group_member_unique_record_version`: `CREATE UNIQUE INDEX group_member_unique_record_version ON public.group_member USING btree (record_id, version_number)`
- `groups_groupmember_group_id_1c1b676d`: `CREATE INDEX groups_groupmember_group_id_1c1b676d ON public.group_member USING btree (group_id)`
- `groups_groupmember_pkey`: `CREATE UNIQUE INDEX groups_groupmember_pkey ON public.group_member USING btree (id)`
- `groups_groupmember_user_id_f9e9f041`: `CREATE INDEX groups_groupmember_user_id_f9e9f041 ON public.group_member USING btree (user_id)`

### `group_contribution`

**Use case:** Individual member contributions recorded against a `financial_group` version.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `amount` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | — |
| `note` | `varchar(240)` | NO | — |
| `contributed_at` | `timestamp with time zone` | NO | — |
| `group_id` | `uuid` | NO | — |
| `member_id` | `uuid` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `group_contribution_amount_positive` | CHECK | `CHECK ((amount > (0)::numeric))` |
| `group_contribution_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `group_contribution_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `groups_groupcontribu_group_id_8b8414a1_fk_groups_fi` | FOREIGN KEY | `FOREIGN KEY (group_id) REFERENCES financial_group(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_groupcontribu_member_id_bac0ab5d_fk_groups_gr` | FOREIGN KEY | `FOREIGN KEY (member_id) REFERENCES group_member(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_groupcontribution_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `group_contribution_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `group_contribution_record_id_idx`: `CREATE INDEX group_contribution_record_id_idx ON public.group_contribution USING btree (record_id)`
- `group_contribution_unique_record_version`: `CREATE UNIQUE INDEX group_contribution_unique_record_version ON public.group_contribution USING btree (record_id, version_number)`
- `groups_groupcontribution_group_id_8b8414a1`: `CREATE INDEX groups_groupcontribution_group_id_8b8414a1 ON public.group_contribution USING btree (group_id)`
- `groups_groupcontribution_member_id_bac0ab5d`: `CREATE INDEX groups_groupcontribution_member_id_bac0ab5d ON public.group_contribution USING btree (member_id)`
- `groups_groupcontribution_pkey`: `CREATE UNIQUE INDEX groups_groupcontribution_pkey ON public.group_contribution USING btree (id)`

### `group_audit_event`

**Use case:** Append-only audit log capturing mutations on groups, members, and contributions.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `action` | `varchar(32)` | NO | — |
| `previous_state` | `jsonb` | YES | — |
| `new_state` | `jsonb` | YES | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `contribution_id` | `uuid` | YES | — |
| `group_id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `groups_groupauditeve_contribution_id_1d307f42_fk_groups_gr` | FOREIGN KEY | `FOREIGN KEY (contribution_id) REFERENCES group_contribution(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_groupauditeve_group_id_d17d6f01_fk_groups_fi` | FOREIGN KEY | `FOREIGN KEY (group_id) REFERENCES financial_group(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_groupauditevent_user_id_1867a3f5_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `groups_groupauditevent_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `groups_groupauditevent_contribution_id_1d307f42`: `CREATE INDEX groups_groupauditevent_contribution_id_1d307f42 ON public.group_audit_event USING btree (contribution_id)`
- `groups_groupauditevent_group_id_d17d6f01`: `CREATE INDEX groups_groupauditevent_group_id_d17d6f01 ON public.group_audit_event USING btree (group_id)`
- `groups_groupauditevent_pkey`: `CREATE UNIQUE INDEX groups_groupauditevent_pkey ON public.group_audit_event USING btree (id)`
- `groups_groupauditevent_user_id_1867a3f5`: `CREATE INDEX groups_groupauditevent_user_id_1867a3f5 ON public.group_audit_event USING btree (user_id)`

## 6. Reminders

### `reminder`

**Use case:** Time-based due-date reminders (`open` / `completed`) supporting Email and WhatsApp follow-up dispatches and versioned lifecycle flags.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `title` | `varchar(120)` | NO | — |
| `notes` | `varchar(500)` | NO | — |
| `due_at` | `timestamp with time zone` | NO | — |
| `status` | `varchar(12)` | NO | — |
| `created_at` | `timestamp with time zone` | NO | — |
| `updated_at` | `timestamp with time zone` | NO | — |
| `user_id` | `bigint` | NO | — |
| `active_flag` | `boolean` | NO | — |
| `current_flag` | `boolean` | NO | — |
| `delete_flag` | `boolean` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `reminder_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `reminder_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `reminders_reminder_user_id_d7529c48_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `reminders_reminder_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `reminder_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `reminder_record_id_idx`: `CREATE INDEX reminder_record_id_idx ON public.reminder USING btree (record_id)`
- `reminder_unique_record_version`: `CREATE UNIQUE INDEX reminder_unique_record_version ON public.reminder USING btree (record_id, version_number)`
- `reminder_user_id_bd2fa9_idx`: `CREATE INDEX reminder_user_id_bd2fa9_idx ON public.reminder USING btree (user_id, status, due_at)`
- `reminders_reminder_pkey`: `CREATE UNIQUE INDEX reminders_reminder_pkey ON public.reminder USING btree (id)`
- `reminders_reminder_user_id_d7529c48`: `CREATE INDEX reminders_reminder_user_id_d7529c48 ON public.reminder USING btree (user_id)`

## 7. Community Marketplace & Portfolio Showcase

### `portfolio_profile`

**Use case:** Opt-in public investor/member showcase profile displayed in Community (`headline`, `bio`, `investment_strategy`, `experience_years`, `specialties`, `is_public`). Never exposes PAN, bank balances, or private transactions.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |
| `headline` | `varchar(140)` | NO | `''::character varying` |
| `bio` | `text` | NO | `''::text` |
| `investment_strategy` | `text` | NO | `''::text` |
| `experience_years` | `smallint` | NO | `0` |
| `track_record_summary` | `text` | NO | `''::text` |
| `specialties` | `jsonb` | NO | `'[]'::jsonb` |
| `is_public` | `boolean` | NO | `true` |
| `is_verified` | `boolean` | NO | `false` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `portfolio_profile_experience_years_check` | CHECK | `CHECK ((experience_years >= 0))` |
| `portfolio_profile_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `portfolio_profile_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `portfolio_profile_user_id_key` | UNIQUE | `UNIQUE (user_id)` |

#### Indexes

- `portfolio_profile_pkey`: `CREATE UNIQUE INDEX portfolio_profile_pkey ON public.portfolio_profile USING btree (id)`
- `portfolio_profile_user_id_key`: `CREATE UNIQUE INDEX portfolio_profile_user_id_key ON public.portfolio_profile USING btree (user_id)`

### `marketplace_post`

**Use case:** Generic finance community posts (`general`, `lending_offer`, `borrowing_request`, `investment_collab`, `portfolio_showcase`, custom topics) with sequential `display_id` (`P000001`), optional financial terms (amount, interest rate, expected return, tenure, risk level), tags, and reaction counts.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `record_id` | `uuid` | NO | `gen_random_uuid()` |
| `version_number` | `integer` | NO | `1` |
| `active_flag` | `boolean` | NO | `true` |
| `current_flag` | `boolean` | NO | `true` |
| `delete_flag` | `boolean` | NO | `false` |
| `author_id` | `bigint` | NO | — |
| `post_type` | `varchar(40)` | NO | `'general'::character varying` |
| `title` | `varchar(140)` | NO | — |
| `summary` | `varchar(280)` | NO | `''::character varying` |
| `description` | `text` | NO | — |
| `amount` | `numeric(14,2)` | YES | — |
| `currency` | `varchar(3)` | NO | `'INR'::character varying` |
| `interest_rate` | `numeric(5,2)` | YES | — |
| `expected_return_rate` | `numeric(5,2)` | YES | — |
| `tenure_months` | `integer` | YES | — |
| `risk_level` | `varchar(16)` | NO | `'not_specified'::character varying` |
| `portfolio_highlights` | `jsonb` | NO | `'[]'::jsonb` |
| `tags` | `jsonb` | NO | `'[]'::jsonb` |
| `post_status` | `varchar(16)` | NO | `'open'::character varying` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `reaction_count` | `integer` | NO | `0` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `marketplace_post_amount_pos` | CHECK | `CHECK (((amount IS NULL) OR (amount > (0)::numeric)))` |
| `marketplace_post_lifecycle_flags_valid` | CHECK | `CHECK (((NOT (delete_flag AND (active_flag OR current_flag))) AND (NOT ((NOT active_flag) AND current_flag))))` |
| `marketplace_post_rate_range` | CHECK | `CHECK (((interest_rate IS NULL) OR ((interest_rate >= (0)::numeric) AND (interest_rate <= (100)::numeric))))` |
| `marketplace_post_tenure_range` | CHECK | `CHECK (((tenure_months IS NULL) OR ((tenure_months >= 1) AND (tenure_months <= 600))))` |
| `marketplace_post_version_number_gte_1` | CHECK | `CHECK ((version_number >= 1))` |
| `marketplace_post_author_id_fkey` | FOREIGN KEY | `FOREIGN KEY (author_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `marketplace_post_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `marketplace_post_unique_record_version` | UNIQUE | `UNIQUE (record_id, version_number)` |

#### Indexes

- `marketplace_post_author_idx`: `CREATE INDEX marketplace_post_author_idx ON public.marketplace_post USING btree (author_id, created_at)`
- `marketplace_post_display_id_idx`: `CREATE INDEX marketplace_post_display_id_idx ON public.marketplace_post USING btree (display_id)`
- `marketplace_post_pkey`: `CREATE UNIQUE INDEX marketplace_post_pkey ON public.marketplace_post USING btree (id)`
- `marketplace_post_record_id_idx`: `CREATE INDEX marketplace_post_record_id_idx ON public.marketplace_post USING btree (record_id)`
- `marketplace_post_seq_id_uniq`: `CREATE UNIQUE INDEX marketplace_post_seq_id_uniq ON public.marketplace_post USING btree (seq_id) WHERE (seq_id IS NOT NULL)`
- `marketplace_post_type_idx`: `CREATE INDEX marketplace_post_type_idx ON public.marketplace_post USING btree (post_type, post_status)`
- `marketplace_post_unique_record_version`: `CREATE UNIQUE INDEX marketplace_post_unique_record_version ON public.marketplace_post USING btree (record_id, version_number)`

### `direct_conversation`

**Use case:** 1:1 conversation thread created from the Community marketplace between two users (with optional reference post).

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `post_id` | `uuid` | YES | — |
| `participant_one_id` | `bigint` | NO | — |
| `participant_two_id` | `bigint` | NO | — |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `direct_conv_distinct_users` | CHECK | `CHECK ((participant_one_id <> participant_two_id))` |
| `direct_conversation_participant_one_id_fkey` | FOREIGN KEY | `FOREIGN KEY (participant_one_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `direct_conversation_participant_two_id_fkey` | FOREIGN KEY | `FOREIGN KEY (participant_two_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `direct_conversation_post_id_fkey` | FOREIGN KEY | `FOREIGN KEY (post_id) REFERENCES marketplace_post(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED` |
| `direct_conversation_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `direct_conv_unique_pair_null`: `CREATE UNIQUE INDEX direct_conv_unique_pair_null ON public.direct_conversation USING btree (participant_one_id, participant_two_id) WHERE (post_id IS NULL)`
- `direct_conv_unique_pair_post`: `CREATE UNIQUE INDEX direct_conv_unique_pair_post ON public.direct_conversation USING btree (participant_one_id, participant_two_id, post_id) WHERE (post_id IS NOT NULL)`
- `direct_conversation_p1_idx`: `CREATE INDEX direct_conversation_p1_idx ON public.direct_conversation USING btree (participant_one_id)`
- `direct_conversation_p2_idx`: `CREATE INDEX direct_conversation_p2_idx ON public.direct_conversation USING btree (participant_two_id)`
- `direct_conversation_pkey`: `CREATE UNIQUE INDEX direct_conversation_pkey ON public.direct_conversation USING btree (id)`

### `direct_message`

**Use case:** Encrypted 1:1 text messages inside `direct_conversation`. Bodies are Fernet-encrypted at rest using `DATA_ENCRYPTION_KEY`.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `conversation_id` | `uuid` | NO | — |
| `sender_id` | `bigint` | NO | — |
| `body_encrypted` | `text` | NO | — |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `read_at` | `timestamp with time zone` | YES | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `direct_message_conversation_id_fkey` | FOREIGN KEY | `FOREIGN KEY (conversation_id) REFERENCES direct_conversation(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `direct_message_sender_id_fkey` | FOREIGN KEY | `FOREIGN KEY (sender_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `direct_message_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `direct_message_pkey`: `CREATE UNIQUE INDEX direct_message_pkey ON public.direct_message USING btree (id)`
- `direct_msg_conv_time_idx`: `CREATE INDEX direct_msg_conv_time_idx ON public.direct_message USING btree (conversation_id, created_at)`
- `direct_msg_sender_idx`: `CREATE INDEX direct_msg_sender_idx ON public.direct_message USING btree (sender_id)`

### `marketplace_audit_event`

**Use case:** Append-only audit log for community posts, portfolio edits, and marketplace chat events.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |
| `post_id` | `uuid` | YES | — |
| `action` | `varchar(32)` | NO | — |
| `previous_state` | `jsonb` | YES | — |
| `new_state` | `jsonb` | YES | — |
| `created_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `marketplace_audit_event_post_id_fkey` | FOREIGN KEY | `FOREIGN KEY (post_id) REFERENCES marketplace_post(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `marketplace_audit_event_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `marketplace_audit_event_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `marketplace_audit_event_pkey`: `CREATE UNIQUE INDEX marketplace_audit_event_pkey ON public.marketplace_audit_event USING btree (id)`
- `marketplace_audit_event_post_idx`: `CREATE INDEX marketplace_audit_event_post_idx ON public.marketplace_audit_event USING btree (post_id)`
- `marketplace_audit_event_user_idx`: `CREATE INDEX marketplace_audit_event_user_idx ON public.marketplace_audit_event USING btree (user_id)`

## 8. Assisted Recovery & Agents

### `recovery_agent_profile`

**Use case:** Profile for users acting as recovery assistants (`RA00001`), storing headline, service regions, experience, default commission %, bio, availability, verification flag, and completed case count.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `user_id` | `bigint` | NO | — |
| `headline` | `varchar(140)` | NO | `''::character varying` |
| `service_regions` | `varchar(200)` | NO | `''::character varying` |
| `experience_years` | `smallint` | NO | `0` |
| `default_commission_percent` | `numeric(5,2)` | NO | `2.50` |
| `bio` | `text` | NO | `''::text` |
| `is_available` | `boolean` | NO | `true` |
| `is_verified` | `boolean` | NO | `false` |
| `completed_cases` | `integer` | NO | `0` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `recovery_agent_comm_range` | CHECK | `CHECK (((default_commission_percent >= (0)::numeric) AND (default_commission_percent <= (50)::numeric)))` |
| `recovery_agent_profile_completed_cases_check` | CHECK | `CHECK ((completed_cases >= 0))` |
| `recovery_agent_profile_experience_years_check` | CHECK | `CHECK ((experience_years >= 0))` |
| `recovery_agent_profile_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `recovery_agent_profile_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `recovery_agent_profile_display_id_key` | UNIQUE | `UNIQUE (display_id)` |
| `recovery_agent_profile_seq_id_key` | UNIQUE | `UNIQUE (seq_id)` |
| `recovery_agent_profile_user_id_key` | UNIQUE | `UNIQUE (user_id)` |

#### Indexes

- `recovery_agent_profile_display_id_key`: `CREATE UNIQUE INDEX recovery_agent_profile_display_id_key ON public.recovery_agent_profile USING btree (display_id)`
- `recovery_agent_profile_pkey`: `CREATE UNIQUE INDEX recovery_agent_profile_pkey ON public.recovery_agent_profile USING btree (id)`
- `recovery_agent_profile_seq_id_key`: `CREATE UNIQUE INDEX recovery_agent_profile_seq_id_key ON public.recovery_agent_profile USING btree (seq_id)`
- `recovery_agent_profile_user_id_key`: `CREATE UNIQUE INDEX recovery_agent_profile_user_id_key ON public.recovery_agent_profile USING btree (user_id)`

### `recovery_request`

**Use case:** Lender-posted assistance requests (`RR00001`) offering a commission % or fixed fee to help recover an unpaid amount (requires 90% KYC completion). Stores masked borrower name, amount due, region, and status.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `requester_id` | `bigint` | NO | — |
| `loan_id` | `uuid` | YES | — |
| `title` | `varchar(140)` | NO | — |
| `borrower_name_masked` | `varchar(120)` | NO | `''::character varying` |
| `amount_due` | `numeric(14,2)` | NO | — |
| `currency` | `varchar(3)` | NO | `'INR'::character varying` |
| `commission_percent` | `numeric(5,2)` | YES | — |
| `fixed_fee_amount` | `numeric(14,2)` | YES | — |
| `region` | `varchar(120)` | NO | `''::character varying` |
| `description` | `text` | NO | — |
| `status` | `varchar(20)` | NO | `'open'::character varying` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `recovery_req_amount_pos` | CHECK | `CHECK ((amount_due > (0)::numeric))` |
| `recovery_req_comm_range` | CHECK | `CHECK (((commission_percent IS NULL) OR ((commission_percent >= (0)::numeric) AND (commission_percent <= (50)::numeric))))` |
| `recovery_request_loan_id_fkey` | FOREIGN KEY | `FOREIGN KEY (loan_id) REFERENCES loan(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED` |
| `recovery_request_requester_id_fkey` | FOREIGN KEY | `FOREIGN KEY (requester_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `recovery_request_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `recovery_request_display_id_key` | UNIQUE | `UNIQUE (display_id)` |
| `recovery_request_seq_id_key` | UNIQUE | `UNIQUE (seq_id)` |

#### Indexes

- `recovery_req_status_idx`: `CREATE INDEX recovery_req_status_idx ON public.recovery_request USING btree (status, created_at)`
- `recovery_request_display_id_key`: `CREATE UNIQUE INDEX recovery_request_display_id_key ON public.recovery_request USING btree (display_id)`
- `recovery_request_pkey`: `CREATE UNIQUE INDEX recovery_request_pkey ON public.recovery_request USING btree (id)`
- `recovery_request_seq_id_key`: `CREATE UNIQUE INDEX recovery_request_seq_id_key ON public.recovery_request USING btree (seq_id)`

### `recovery_agreement`

**Use case:** Mutual in-app agreement (`AG00001`) linking a `recovery_request` and an agent with agreed commission/fee, encrypted pitch/terms/status note, and workflow status (`proposed`, `accepted`, `in_progress`, `recovered`, `disputed`, `cancelled`, etc.).

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `request_id` | `uuid` | NO | — |
| `requester_id` | `bigint` | NO | — |
| `agent_id` | `bigint` | NO | — |
| `agreed_commission_percent` | `numeric(5,2)` | YES | — |
| `agreed_fixed_fee` | `numeric(14,2)` | YES | — |
| `pitch_encrypted` | `text` | NO | `''::text` |
| `terms_encrypted` | `text` | NO | `''::text` |
| `status_note_encrypted` | `text` | NO | `''::text` |
| `status` | `varchar(20)` | NO | `'proposed'::character varying` |
| `requester_confirmed_at` | `timestamp with time zone` | YES | — |
| `agent_confirmed_at` | `timestamp with time zone` | YES | — |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `recovery_agr_distinct_users` | CHECK | `CHECK ((requester_id <> agent_id))` |
| `recovery_agreement_agent_id_fkey` | FOREIGN KEY | `FOREIGN KEY (agent_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `recovery_agreement_request_id_fkey` | FOREIGN KEY | `FOREIGN KEY (request_id) REFERENCES recovery_request(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `recovery_agreement_requester_id_fkey` | FOREIGN KEY | `FOREIGN KEY (requester_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `recovery_agreement_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `recovery_agr_unique_req_agent` | UNIQUE | `UNIQUE (request_id, agent_id)` |
| `recovery_agreement_display_id_key` | UNIQUE | `UNIQUE (display_id)` |
| `recovery_agreement_seq_id_key` | UNIQUE | `UNIQUE (seq_id)` |

#### Indexes

- `recovery_agr_unique_req_agent`: `CREATE UNIQUE INDEX recovery_agr_unique_req_agent ON public.recovery_agreement USING btree (request_id, agent_id)`
- `recovery_agreement_display_id_key`: `CREATE UNIQUE INDEX recovery_agreement_display_id_key ON public.recovery_agreement USING btree (display_id)`
- `recovery_agreement_pkey`: `CREATE UNIQUE INDEX recovery_agreement_pkey ON public.recovery_agreement USING btree (id)`
- `recovery_agreement_seq_id_key`: `CREATE UNIQUE INDEX recovery_agreement_seq_id_key ON public.recovery_agreement USING btree (seq_id)`

### `recovery_audit_event`

**Use case:** Append-only audit log recording every change to recovery agent profiles, requests, and agreements.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `actor_id` | `bigint` | NO | — |
| `request_id` | `uuid` | NO | — |
| `agreement_id` | `uuid` | YES | — |
| `action` | `varchar(40)` | NO | — |
| `note` | `varchar(400)` | NO | `''::character varying` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `recovery_audit_event_actor_id_fkey` | FOREIGN KEY | `FOREIGN KEY (actor_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `recovery_audit_event_agreement_id_fkey` | FOREIGN KEY | `FOREIGN KEY (agreement_id) REFERENCES recovery_agreement(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED` |
| `recovery_audit_event_request_id_fkey` | FOREIGN KEY | `FOREIGN KEY (request_id) REFERENCES recovery_request(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `recovery_audit_event_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `recovery_audit_event_pkey`: `CREATE UNIQUE INDEX recovery_audit_event_pkey ON public.recovery_audit_event USING btree (id)`

## 9. Dedicated Messaging (Redis-Ready)

### `chat_thread`

**Use case:** Dedicated 1:1 messaging thread (`TH00001`) used by the `/messages` module (built for Redis pub/sub scaling with PostgreSQL polling fallback).

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `participant_one_id` | `bigint` | NO | — |
| `participant_two_id` | `bigint` | NO | — |
| `context_label` | `varchar(120)` | NO | `''::character varying` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `chat_thread_distinct_users` | CHECK | `CHECK ((participant_one_id <> participant_two_id))` |
| `chat_thread_participant_one_id_fkey` | FOREIGN KEY | `FOREIGN KEY (participant_one_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `chat_thread_participant_two_id_fkey` | FOREIGN KEY | `FOREIGN KEY (participant_two_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `chat_thread_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `chat_thread_display_id_key` | UNIQUE | `UNIQUE (display_id)` |
| `chat_thread_seq_id_key` | UNIQUE | `UNIQUE (seq_id)` |
| `chat_thread_unique_pair` | UNIQUE | `UNIQUE (participant_one_id, participant_two_id)` |

#### Indexes

- `chat_thread_display_id_key`: `CREATE UNIQUE INDEX chat_thread_display_id_key ON public.chat_thread USING btree (display_id)`
- `chat_thread_pkey`: `CREATE UNIQUE INDEX chat_thread_pkey ON public.chat_thread USING btree (id)`
- `chat_thread_seq_id_key`: `CREATE UNIQUE INDEX chat_thread_seq_id_key ON public.chat_thread USING btree (seq_id)`
- `chat_thread_unique_pair`: `CREATE UNIQUE INDEX chat_thread_unique_pair ON public.chat_thread USING btree (participant_one_id, participant_two_id)`

### `chat_message`

**Use case:** Dedicated table storing text-only 1:1 messages (`MSG000001`) with encrypted message body (`DATA_ENCRYPTION_KEY`), sender, and read timestamp.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `thread_id` | `uuid` | NO | — |
| `sender_id` | `bigint` | NO | — |
| `body_encrypted` | `text` | NO | — |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `read_at` | `timestamp with time zone` | YES | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `chat_message_sender_id_fkey` | FOREIGN KEY | `FOREIGN KEY (sender_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `chat_message_thread_id_fkey` | FOREIGN KEY | `FOREIGN KEY (thread_id) REFERENCES chat_thread(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `chat_message_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `chat_message_display_id_key` | UNIQUE | `UNIQUE (display_id)` |
| `chat_message_seq_id_key` | UNIQUE | `UNIQUE (seq_id)` |

#### Indexes

- `chat_message_display_id_key`: `CREATE UNIQUE INDEX chat_message_display_id_key ON public.chat_message USING btree (display_id)`
- `chat_message_pkey`: `CREATE UNIQUE INDEX chat_message_pkey ON public.chat_message USING btree (id)`
- `chat_message_seq_id_key`: `CREATE UNIQUE INDEX chat_message_seq_id_key ON public.chat_message USING btree (seq_id)`
- `chat_msg_thread_time_idx`: `CREATE INDEX chat_msg_thread_time_idx ON public.chat_message USING btree (thread_id, created_at)`

## 10. Notifications & Complaints / Reports

### `notification`

**Use case:** Centralized in-app notification inbox (`NT000001`) linked to `accounts_user` for approvals, post reactions, recovery updates, reminders, and system alerts. Tracks `is_read` / `read_at` so header badge counts clear once viewed.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `user_id` | `bigint` | NO | — |
| `kind` | `varchar(24)` | NO | `'system'::character varying` |
| `title` | `varchar(160)` | NO | — |
| `message` | `varchar(500)` | NO | `''::character varying` |
| `action_path` | `varchar(200)` | NO | `''::character varying` |
| `entity_type` | `varchar(40)` | NO | `''::character varying` |
| `entity_display_id` | `varchar(32)` | NO | `''::character varying` |
| `is_read` | `boolean` | NO | `false` |
| `read_at` | `timestamp with time zone` | YES | — |
| `created_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `notification_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `notification_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `notification_seq_id_key` | UNIQUE | `UNIQUE (seq_id)` |

#### Indexes

- `notification_display_id_idx`: `CREATE INDEX notification_display_id_idx ON public.notification USING btree (display_id)`
- `notification_pkey`: `CREATE UNIQUE INDEX notification_pkey ON public.notification USING btree (id)`
- `notification_seq_id_key`: `CREATE UNIQUE INDEX notification_seq_id_key ON public.notification USING btree (seq_id)`
- `notification_user_read_idx`: `CREATE INDEX notification_user_read_idx ON public.notification USING btree (user_id, is_read, created_at)`

### `user_report`

**Use case:** Complaints and discrepancy reports (`RP00001`) submitted from the persistent header icon or hover flag buttons on posts, calculations, or recovery items. Stores category, severity, target reference, encrypted description/additional points, and resolution status.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `seq_id` | `bigint` | YES | — |
| `display_id` | `varchar(24)` | NO | `''::character varying` |
| `reporter_id` | `bigint` | NO | — |
| `category` | `varchar(32)` | NO | `'other'::character varying` |
| `severity` | `varchar(16)` | NO | `'medium'::character varying` |
| `target_type` | `varchar(32)` | NO | `'general'::character varying` |
| `target_id` | `varchar(64)` | NO | `''::character varying` |
| `target_display_id` | `varchar(32)` | NO | `''::character varying` |
| `subject` | `varchar(160)` | NO | — |
| `description_encrypted` | `text` | NO | — |
| `additional_points` | `jsonb` | NO | `'[]'::jsonb` |
| `status` | `varchar(20)` | NO | `'open'::character varying` |
| `admin_notes` | `text` | NO | `''::text` |
| `created_at` | `timestamp with time zone` | NO | `now()` |
| `updated_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `user_report_reporter_id_fkey` | FOREIGN KEY | `FOREIGN KEY (reporter_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `user_report_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `user_report_display_id_key` | UNIQUE | `UNIQUE (display_id)` |
| `user_report_seq_id_key` | UNIQUE | `UNIQUE (seq_id)` |

#### Indexes

- `user_report_display_id_key`: `CREATE UNIQUE INDEX user_report_display_id_key ON public.user_report USING btree (display_id)`
- `user_report_pkey`: `CREATE UNIQUE INDEX user_report_pkey ON public.user_report USING btree (id)`
- `user_report_reporter_idx`: `CREATE INDEX user_report_reporter_idx ON public.user_report USING btree (reporter_id, created_at)`
- `user_report_seq_id_key`: `CREATE UNIQUE INDEX user_report_seq_id_key ON public.user_report USING btree (seq_id)`
- `user_report_status_idx`: `CREATE INDEX user_report_status_idx ON public.user_report USING btree (status, created_at)`

## 11. AI Assistant & External Communications

### `assistant_message`

**Use case:** Encrypted Q&A conversation history between each user and the Floating AI Assistant (`prompt_encrypted` / `reply_encrypted`) plus which engine answered (`local_engine`, `gemini`, `openai`).

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |
| `prompt_encrypted` | `text` | NO | — |
| `reply_encrypted` | `text` | NO | — |
| `engine` | `varchar(32)` | NO | `'dhansetu_live'::character varying` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `assistant_message_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED` |
| `assistant_message_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `assistant_message_pkey`: `CREATE UNIQUE INDEX assistant_message_pkey ON public.assistant_message USING btree (id)`
- `assistant_msg_user_time_idx`: `CREATE INDEX assistant_msg_user_time_idx ON public.assistant_message USING btree (user_id, created_at)`

### `communication_log`

**Use case:** Audit log for Email and WhatsApp notifications sent from Reminders/Loans. Stores channel, status, masked recipient, and encrypted recipient contact + message body.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `uuid` | NO | — |
| `user_id` | `bigint` | NO | — |
| `channel` | `varchar(16)` | NO | — |
| `recipient_encrypted` | `text` | NO | — |
| `recipient_masked` | `varchar(120)` | NO | — |
| `subject` | `varchar(200)` | NO | `''::character varying` |
| `message_encrypted` | `text` | NO | — |
| `entity_type` | `varchar(32)` | NO | `'general'::character varying` |
| `entity_id` | `varchar(64)` | NO | `''::character varying` |
| `status` | `varchar(20)` | NO | — |
| `provider` | `varchar(32)` | NO | — |
| `error_message` | `varchar(300)` | NO | `''::character varying` |
| `created_at` | `timestamp with time zone` | NO | `now()` |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `communication_log_user_id_fkey` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) ON DELETE RESTRICT DEFERRABLE INITIALLY DEFERRED` |
| `communication_log_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `comm_log_user_channel_idx`: `CREATE INDEX comm_log_user_channel_idx ON public.communication_log USING btree (user_id, channel, created_at)`
- `communication_log_pkey`: `CREATE UNIQUE INDEX communication_log_pkey ON public.communication_log USING btree (id)`

## 12. Django Framework & Auth System Tables

### `accounts_user_groups`

**Use case:** Django standard many-to-many join table linking `accounts_user` to `auth_group` permissions groups.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `user_id` | `bigint` | NO | — |
| `group_id` | `integer` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `accounts_user_groups_group_id_bd11a704_fk_auth_group_id` | FOREIGN KEY | `FOREIGN KEY (group_id) REFERENCES auth_group(id) DEFERRABLE INITIALLY DEFERRED` |
| `accounts_user_groups_user_id_52b62117_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `accounts_user_groups_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `accounts_user_groups_user_id_group_id_59c0b32f_uniq` | UNIQUE | `UNIQUE (user_id, group_id)` |

#### Indexes

- `accounts_user_groups_group_id_bd11a704`: `CREATE INDEX accounts_user_groups_group_id_bd11a704 ON public.accounts_user_groups USING btree (group_id)`
- `accounts_user_groups_pkey`: `CREATE UNIQUE INDEX accounts_user_groups_pkey ON public.accounts_user_groups USING btree (id)`
- `accounts_user_groups_user_id_52b62117`: `CREATE INDEX accounts_user_groups_user_id_52b62117 ON public.accounts_user_groups USING btree (user_id)`
- `accounts_user_groups_user_id_group_id_59c0b32f_uniq`: `CREATE UNIQUE INDEX accounts_user_groups_user_id_group_id_59c0b32f_uniq ON public.accounts_user_groups USING btree (user_id, group_id)`

### `accounts_user_user_permissions`

**Use case:** Django standard many-to-many join table granting individual `auth_permission` rows to an `accounts_user`.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `user_id` | `bigint` | NO | — |
| `permission_id` | `integer` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `accounts_user_user_p_permission_id_113bb443_fk_auth_perm` | FOREIGN KEY | `FOREIGN KEY (permission_id) REFERENCES auth_permission(id) DEFERRABLE INITIALLY DEFERRED` |
| `accounts_user_user_p_user_id_e4f0a161_fk_accounts_` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `accounts_user_user_permissions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `accounts_user_user_permi_user_id_permission_id_2ab516c2_uniq` | UNIQUE | `UNIQUE (user_id, permission_id)` |

#### Indexes

- `accounts_user_user_permi_user_id_permission_id_2ab516c2_uniq`: `CREATE UNIQUE INDEX accounts_user_user_permi_user_id_permission_id_2ab516c2_uniq ON public.accounts_user_user_permissions USING btree (user_id, permission_id)`
- `accounts_user_user_permissions_permission_id_113bb443`: `CREATE INDEX accounts_user_user_permissions_permission_id_113bb443 ON public.accounts_user_user_permissions USING btree (permission_id)`
- `accounts_user_user_permissions_pkey`: `CREATE UNIQUE INDEX accounts_user_user_permissions_pkey ON public.accounts_user_user_permissions USING btree (id)`
- `accounts_user_user_permissions_user_id_e4f0a161`: `CREATE INDEX accounts_user_user_permissions_user_id_e4f0a161 ON public.accounts_user_user_permissions USING btree (user_id)`

### `auth_group`

**Use case:** Django standard RBAC permission group definitions.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `integer` | NO | — |
| `name` | `varchar(150)` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `auth_group_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `auth_group_name_key` | UNIQUE | `UNIQUE (name)` |

#### Indexes

- `auth_group_name_a6ea08ec_like`: `CREATE INDEX auth_group_name_a6ea08ec_like ON public.auth_group USING btree (name varchar_pattern_ops)`
- `auth_group_name_key`: `CREATE UNIQUE INDEX auth_group_name_key ON public.auth_group USING btree (name)`
- `auth_group_pkey`: `CREATE UNIQUE INDEX auth_group_pkey ON public.auth_group USING btree (id)`

### `auth_group_permissions`

**Use case:** Django standard join table linking `auth_group` to `auth_permission`.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `group_id` | `integer` | NO | — |
| `permission_id` | `integer` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `auth_group_permissio_permission_id_84c5c92e_fk_auth_perm` | FOREIGN KEY | `FOREIGN KEY (permission_id) REFERENCES auth_permission(id) DEFERRABLE INITIALLY DEFERRED` |
| `auth_group_permissions_group_id_b120cbf9_fk_auth_group_id` | FOREIGN KEY | `FOREIGN KEY (group_id) REFERENCES auth_group(id) DEFERRABLE INITIALLY DEFERRED` |
| `auth_group_permissions_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `auth_group_permissions_group_id_permission_id_0cd325b0_uniq` | UNIQUE | `UNIQUE (group_id, permission_id)` |

#### Indexes

- `auth_group_permissions_group_id_b120cbf9`: `CREATE INDEX auth_group_permissions_group_id_b120cbf9 ON public.auth_group_permissions USING btree (group_id)`
- `auth_group_permissions_group_id_permission_id_0cd325b0_uniq`: `CREATE UNIQUE INDEX auth_group_permissions_group_id_permission_id_0cd325b0_uniq ON public.auth_group_permissions USING btree (group_id, permission_id)`
- `auth_group_permissions_permission_id_84c5c92e`: `CREATE INDEX auth_group_permissions_permission_id_84c5c92e ON public.auth_group_permissions USING btree (permission_id)`
- `auth_group_permissions_pkey`: `CREATE UNIQUE INDEX auth_group_permissions_pkey ON public.auth_group_permissions USING btree (id)`

### `auth_permission`

**Use case:** Django standard model-level permissions registry.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `integer` | NO | — |
| `name` | `varchar(255)` | NO | — |
| `content_type_id` | `integer` | NO | — |
| `codename` | `varchar(100)` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `auth_permission_content_type_id_2f476e4b_fk_django_co` | FOREIGN KEY | `FOREIGN KEY (content_type_id) REFERENCES django_content_type(id) DEFERRABLE INITIALLY DEFERRED` |
| `auth_permission_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `auth_permission_content_type_id_codename_01ab375a_uniq` | UNIQUE | `UNIQUE (content_type_id, codename)` |

#### Indexes

- `auth_permission_content_type_id_2f476e4b`: `CREATE INDEX auth_permission_content_type_id_2f476e4b ON public.auth_permission USING btree (content_type_id)`
- `auth_permission_content_type_id_codename_01ab375a_uniq`: `CREATE UNIQUE INDEX auth_permission_content_type_id_codename_01ab375a_uniq ON public.auth_permission USING btree (content_type_id, codename)`
- `auth_permission_pkey`: `CREATE UNIQUE INDEX auth_permission_pkey ON public.auth_permission USING btree (id)`

### `django_admin_log`

**Use case:** Django Admin action log table recording edits made via `/admin/`.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `integer` | NO | — |
| `action_time` | `timestamp with time zone` | NO | — |
| `object_id` | `text` | YES | — |
| `object_repr` | `varchar(200)` | NO | — |
| `action_flag` | `smallint` | NO | — |
| `change_message` | `text` | NO | — |
| `content_type_id` | `integer` | YES | — |
| `user_id` | `bigint` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `django_admin_log_action_flag_check` | CHECK | `CHECK ((action_flag >= 0))` |
| `django_admin_log_content_type_id_c4bce8eb_fk_django_co` | FOREIGN KEY | `FOREIGN KEY (content_type_id) REFERENCES django_content_type(id) DEFERRABLE INITIALLY DEFERRED` |
| `django_admin_log_user_id_c564eba6_fk_accounts_user_id` | FOREIGN KEY | `FOREIGN KEY (user_id) REFERENCES accounts_user(id) DEFERRABLE INITIALLY DEFERRED` |
| `django_admin_log_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `django_admin_log_content_type_id_c4bce8eb`: `CREATE INDEX django_admin_log_content_type_id_c4bce8eb ON public.django_admin_log USING btree (content_type_id)`
- `django_admin_log_pkey`: `CREATE UNIQUE INDEX django_admin_log_pkey ON public.django_admin_log USING btree (id)`
- `django_admin_log_user_id_c564eba6`: `CREATE INDEX django_admin_log_user_id_c564eba6 ON public.django_admin_log USING btree (user_id)`

### `django_content_type`

**Use case:** Django internal registry mapping app labels and model names to integer IDs.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `integer` | NO | — |
| `app_label` | `varchar(100)` | NO | — |
| `model` | `varchar(100)` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `django_content_type_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |
| `django_content_type_app_label_model_76bd3d3b_uniq` | UNIQUE | `UNIQUE (app_label, model)` |

#### Indexes

- `django_content_type_app_label_model_76bd3d3b_uniq`: `CREATE UNIQUE INDEX django_content_type_app_label_model_76bd3d3b_uniq ON public.django_content_type USING btree (app_label, model)`
- `django_content_type_pkey`: `CREATE UNIQUE INDEX django_content_type_pkey ON public.django_content_type USING btree (id)`

### `django_migrations`

**Use case:** Django migration tracker showing which migration files have been applied to PostgreSQL.

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `id` | `bigint` | NO | — |
| `app` | `varchar(255)` | NO | — |
| `name` | `varchar(255)` | NO | — |
| `applied` | `timestamp with time zone` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `django_migrations_pkey` | PRIMARY KEY | `PRIMARY KEY (id)` |

#### Indexes

- `django_migrations_pkey`: `CREATE UNIQUE INDEX django_migrations_pkey ON public.django_migrations USING btree (id)`

### `django_session`

**Use case:** Django server-side session storage table (referenced by hashed key in `user_session`).

#### Columns

| Column | Type | Nullable | Default |
| --- | --- | --- | --- |
| `session_key` | `varchar(40)` | NO | — |
| `session_data` | `text` | NO | — |
| `expire_date` | `timestamp with time zone` | NO | — |

#### Constraints

| Name | Type | Definition |
| --- | --- | --- |
| `django_session_pkey` | PRIMARY KEY | `PRIMARY KEY (session_key)` |

#### Indexes

- `django_session_expire_date_a5c62663`: `CREATE INDEX django_session_expire_date_a5c62663 ON public.django_session USING btree (expire_date)`
- `django_session_pkey`: `CREATE UNIQUE INDEX django_session_pkey ON public.django_session USING btree (session_key)`
- `django_session_session_key_c0390e0f_like`: `CREATE INDEX django_session_session_key_c0390e0f_like ON public.django_session USING btree (session_key varchar_pattern_ops)`
