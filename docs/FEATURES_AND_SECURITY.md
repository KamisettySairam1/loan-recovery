# DhanSetu — Features, Architecture & Security Reference

This document catalogs every existing and startup feature implemented in **DhanSetu** (`loan-recovery`), including API endpoints, encryption boundaries, database schema scripts, and deployment configuration.

---

## 1. Feature Catalog

### Existing Core Foundation
1. **Authentication & Sessions (`apps.accounts`)**: Registration, login, logout, password change (retaining session), custom `accounts.User` model, HttpOnly `SameSite=Lax` cookies, CSRF protection.
2. **Encrypted PAN Storage (`apps.accounts`)**: Indian PAN regex validation (`^[A-Z]{5}[0-9]{4}[A-Z]$`), Fernet encryption via `PAN_ENCRYPTION_KEY`, unique HMAC-SHA256 fingerprint, masked API exposure (`******234F`).
3. **Personal Finance (`apps.finance`)**: Accounts, transactions, assets, liabilities, monthly budgets (with live `actual_spending` comparison), savings goals, versioned history (`record_id` / `version_number` / `active_flag` / `current_flag` / `delete_flag`), and append-only `finance_audit_event`.
4. **Loans (`apps.loans`)**: Personal lent/borrowed loan records, generated `LN-XXXXXXXXXX` reference, versioned cloning with `loan_unique_reference_v1`, and append-only `loan_audit_event`.
5. **Financial Groups (`apps.groups`)**: Shared groups with owner-scoped management, cascading version cloning for members/contributions, and append-only `group_audit_event`.
6. **Reminders (`apps.reminders`)**: Time-based due/overdue/upcoming/completed reminders with live 30-second UI refresh.
7. **Reports & Overview (`apps.reports`)**: Tracked net position, monthly pulse, 6-month cash flow chart, category breakdown, savings rate, and profile income remainder.
8. **Theme Preferences (`apps.preferences`)**: Light (default) and dark themes persisted per user via API and synced with `localStorage`.

### Startup Features Added
9. **Login with Google (`apps.accounts`)**:
   - Server-side ID token verification against Google's `tokeninfo` endpoint (verifies `aud`, `iss`, `exp`, `email_verified`).
   - Matches by `google_sub`, links existing accounts by verified email (`auth_provider="both"`), or creates a new user with unusable password.
   - Endpoints: `GET /api/v1/auth/google/config/`, `POST /api/v1/auth/google/`.
10. **Profile Completion Progress Banner (`apps.accounts` + `ProfileCompletionBanner`)**:
    - Weighted 7-field completion calculation (100% total) returned on `/auth/session/` and `/auth/profile/`.
    - Animated progress bar with missing field chips and direct CTA to `/settings`.
11. **Smooth Currency Animations & Centered Loader (`MoneyLoader`, `features.css`)**:
    - Inline `MoneyLoader` centered vertically and horizontally in its container area (`.money-loader-inline-wrap`).
    - Smooth currency drift, shimmer progress bars, card hover elevation, and pop-in transitions — fully respecting `@media (prefers-reduced-motion: reduce)`.
12. **Community Marketplace, Portfolio Showcase & Encrypted Direct Chat (`apps.marketplace`)**:
    - Post lending offers (e.g., ₹2,00,000 at 7% p.a.), borrowing requests, investment collaborations, and portfolio showcases.
    - Opt-in public `PortfolioProfile` (never exposes PAN, bank balances, or private transactions).
    - 1:1 `DirectConversation` and `DirectMessage` with **Fernet encryption at rest**.
    - Append-only `marketplace_audit_event`.
    - Endpoints under `/api/v1/marketplace/`: `posts/`, `portfolio/`, `portfolios/<username>/`, `conversations/`, `conversations/<id>/messages/`.
13. **Floating AI Assistant (`apps.assistant`)**:
    - Persistent floating button + drawer (`Ask AI` & `Monitor` tabs) in `AppShell`.
    - Proactive monitoring of net position, asset diversification, budgets (`>= 80%` / over budget), overdue loans, overdue reminders, pending transaction approvals, and profile completion.
    - Optional server-side LLM integration (`GEMINI_API_KEY` or `OPENAI_API_KEY`) with zero key exposure to browsers, plus a built-in live DhanSetu financial Q&A and interest-calculation engine fallback.
    - Q&A history encrypted at rest in `assistant_message`.
    - Endpoints: `GET /api/v1/assistant/insights/`, `GET /api/v1/assistant/history/`, `POST /api/v1/assistant/ask/`.
14. **Two-Party Transaction Approval / Rejection with Comments (`apps.finance`)**:
    - Optional `counterparty_username` and encrypted `initiator_note` when creating a transaction.
    - Counterparty sees incoming pending approvals banner on `/transactions` and must **Approve** or **Reject** with comments inside DhanSetu (comment required on rejection).
    - Creators cannot self-approve (enforced by server check and DB constraint `finance_tx_counterparty_required`).
    - Approved two-party transactions are locked against editing; `pending_approval` and `rejected` entries are excluded from financial totals and budgets.
    - Full append-only audit trail in `finance_tx_approval_event` and `finance_audit_event`.
    - Endpoints: `POST /api/v1/finance/transactions/<id>/decision/`, `GET /api/v1/finance/transactions/<id>/approval-history/`, `GET /api/v1/finance/transactions/approvals/`, `GET /api/v1/finance/users/search/?q=`.
15. **Send Email & WhatsApp Notifications (`apps.communications`)**:
    - Wired directly into **Reminders** and **Loans** via `SendNotificationModal`.
    - Email uses SMTP when `EMAIL_HOST` is configured (or safe local console logging in `DEBUG`).
    - WhatsApp uses Meta WhatsApp Business Cloud API when `WHATSAPP_ACCESS_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID` are set (or generates a safe `https://wa.me/...` link launcher without falsely claiming server delivery).
    - Every dispatch logs masked recipient plus encrypted recipient contact and encrypted message body in `communication_log`.
    - Endpoints: `GET /api/v1/communications/status/`, `GET /api/v1/communications/logs/`, `POST /api/v1/communications/email/`, `POST /api/v1/communications/whatsapp/`.
16. **Session Tracking, Auto-Expiry & Device Limits (`apps.accounts` + `ActiveSessionsPanel`)**:
    - Tracks every authenticated device/session in `user_session` (hashed session key, device label, browser, OS, encrypted IP, masked IP, UA fingerprint hash, `expires_at`, `last_seen_at`, suspicious flags).
    - **Auto-expiry** controlled by `SESSION_MAX_AGE_DAYS` (default `3` days).
    - **Device limit** controlled by `SESSION_MAX_DEVICES` (default `2` concurrent devices); a 3rd login returns `409 max_devices_reached` with an option to sign out the oldest device.
    - **Suspicious-activity logout** via `SessionSecurityMiddleware`: forces logout if `User-Agent` signature changes mid-session, if remotely revoked, if expired, or if `SESSION_STRICT_IP=true` and IP subnet changes.
    - **Account Tracking UI** right inside `/settings` (Active Devices & Sessions): view all logged-in devices, `This device` badge, security history, sign out one remote device, or sign out all others.
    - Endpoints: `GET /api/v1/auth/sessions/`, `DELETE /api/v1/auth/sessions/<id>/`, `POST /api/v1/auth/sessions/revoke-others/`.
17. **Generic Finance Categories & Open Community Topics**:
    - Replaced locked dropdowns with `ComboField` (free-form text + `<datalist>` suggestions) for Transaction categories, Budget categories, Asset types, Liability types, and Community post topics so users are never restricted to predefined buckets.
    - Renamed Community tabs to generic `Feed`, `My Profile`, and `Messages` so members can post anything finance-related.

---

## 2. Security & Encryption Architecture

| Sensitive Data | Protection | Environment Key |
| --- | --- | --- |
| User passwords | Django PBKDF2 hash (unusable password for Google-only accounts) | Django built-in |
| Indian PAN number | Fernet encrypted + HMAC-SHA256 fingerprint (unique constraint); **never returned in plaintext** | `PAN_ENCRYPTION_KEY` |
| Direct chat message bodies | Fernet (`MultiFernet` rotation-ready) encrypted at rest; decrypted only for authenticated conversation participants | `DATA_ENCRYPTION_KEY` |
| Transaction approval notes & comments | Fernet encrypted at rest in `finance_transaction` & `finance_tx_approval_event`; decrypted only for creator & counterparty | `DATA_ENCRYPTION_KEY` |
| Communication log recipients & bodies | Fernet encrypted at rest; only masked contact (`ab***z@domain.com` / `***3210`) returned in logs | `DATA_ENCRYPTION_KEY` |
| AI assistant Q&A history | Fernet encrypted at rest; decrypted only for owning user | `DATA_ENCRYPTION_KEY` |

> **Key Rotation:** `DATA_ENCRYPTION_KEY` supports comma-separated Fernet keys via `MultiFernet` — prepend a new key to encrypt new rows while still decrypting older rows seamlessly. Always back up both `PAN_ENCRYPTION_KEY` and `DATA_ENCRYPTION_KEY`; losing them makes encrypted fields unrecoverable.

---

## 3. Tracked Database SQL Scripts

| Script | Purpose |
| --- | --- |
| `api/sql/inspect_dhansetu.sql` | Baseline profile/PAN, record versioning columns, lifecycle & uniqueness constraints, loan `v1` reference fix, `record_id` indexes, and composite query indexes. |
| `api/sql/002_startup_features.sql` | Google OAuth fields, two-party transaction approval columns & `finance_tx_approval_event`, `portfolio_profile`, `marketplace_post`, `direct_conversation`, `direct_message`, `marketplace_audit_event`, `communication_log`, and `assistant_message`. |
| `api/sql/003_session_and_generic_finance.sql` | `user_session` table for device tracking/auto-expiry/security + widened generic category & type columns. |

Both scripts are wrapped in `BEGIN; ... COMMIT;` and are fully **idempotent** (safe to rerun).

### Corresponding Django Migrations
- `accounts`: `0001`–`0006`
- `finance`: `0001`–`0009`
- `groups`: `0001`–`0005`
- `loans`: `0001`–`0005`
- `reminders`: `0001`–`0004`
- `preferences`: `0001`–`0002`
- `marketplace`: `0001_initial`
- `communications`: `0001_initial`
- `assistant`: `0001_initial`

---

## 4. Environment Variables Summary

See `.env.example` for the complete template:
- **Required:** `DJANGO_SECRET_KEY`, `DATABASE_URL` (or `POSTGRES_*`), `PAN_ENCRYPTION_KEY`, `DATA_ENCRYPTION_KEY`
- **Optional Integrations:**
  - Session Security: `SESSION_MAX_AGE_DAYS` (default `3`), `SESSION_MAX_DEVICES` (default `2`), `SESSION_STRICT_IP` (default `false`)
  - Google Sign-In: `GOOGLE_OAUTH_CLIENT_ID`
  - AI Assistant LLM: `GEMINI_API_KEY` (`GEMINI_MODEL`) or `OPENAI_API_KEY` (`OPENAI_MODEL`)
  - Email SMTP: `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `EMAIL_USE_TLS`, `EMAIL_USE_SSL`, `DEFAULT_FROM_EMAIL`
  - WhatsApp Cloud API: `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION`
