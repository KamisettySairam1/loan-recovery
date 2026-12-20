# API development instructions

Read the repository `AGENTS.md` and README as well as this file before changing the backend.

## Django and API conventions

- Keep domain code in a focused Django app under `api/apps/`. Keep project configuration in `api/config/`.
- Use Django REST Framework serializers and views for API endpoints. API endpoints must validate input server-side and must not trust frontend authorization or validation.
- DRF permissions default to authenticated users. Public endpoints must be explicitly reviewed and documented.
- The project uses Django session authentication for the first-party web client. Preserve CSRF protection for state-changing requests; do not store session identifiers or access tokens in browser local storage.
- For the Vercel web/API split, keep CORS and CSRF origins explicit and environment-specific. Credentialed requests must use the exact trusted web origin. Prefer frontend and API custom domains under the same registrable domain for session cookies.
- The custom `accounts.User` model is established from the initial migration. Do not replace it or add unrelated business data to it. Model future organization membership and roles explicitly.
- Scope queries and permissions to the authenticated user's organization when multi-tenancy is introduced. Enforce access on the server for every object and operation.
- Keep production secrets in deployment environment variables, never in source control. Do not enable debug mode or wildcard hosts in production.
- Trust `X-Forwarded-Proto` only behind a proxy that overwrites client-supplied forwarding headers. Enable HSTS only after production HTTPS and domain coverage are verified.

## Financial-data rules

- Store money in PostgreSQL numeric columns through Django `DecimalField`; use Python `Decimal` for calculations. Never use `float` for money.
- Define currency and scale explicitly when introducing monetary models. Serialize amounts as decimal strings at API boundaries.
- Use database transactions for multi-step balance, payment, allocation, or recovery operations. Add database constraints for invariants that must always hold.
- Keep serverless database connection lifetimes short and use the managed provider's pooler where available. Never run schema migrations during request handling or function initialization.
- Keep an auditable history for material financial or account-state changes. Do not log passwords, session identifiers, payment credentials, or unnecessary borrower personal data.
- Minimize collection of identity data. PAN values must be encrypted by the API before storage, must never be returned in plaintext or logged, and must use the API-only `PAN_ENCRYPTION_KEY`.
- Use synthetic data only in fixtures, tests, and examples.

## Validation

- Run `python api\manage.py test apps.accounts apps.core apps.finance apps.groups apps.loans apps.preferences apps.reminders apps.reports` for all backend tests.
- Run `python api\manage.py check` and review generated migrations when changing Django configuration or models.
- Keep Django migrations synchronized for tests and clean bootstraps. For the existing PostgreSQL database, also add guarded, rerunnable DDL to `api/sql/inspect_dhansetu.sql`; it is a schema-upgrade script and must not emit record-inspection results.
