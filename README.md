# DhanSetu

A personal finance management platform built with React, TypeScript, Django REST Framework, and PostgreSQL. **DhanSetu** means “bridge of wealth”; its tagline is “Your Money. Your Trust. Your Control.”

## Architecture

- **Web:** React, TypeScript, and Vite in `web/`.
- **API:** Django and Django REST Framework in `api/`.
- **Database:** PostgreSQL, started locally with Docker Compose.
- **Authentication foundation:** a custom Django user model is configured from the first migration. DRF uses Django session authentication, CSRF protection, and authenticated-by-default API permissions. The app supports account registration, login, and logout.
- **Deployment:** two Vercel projects from this monorepo: one rooted at `web/` and one rooted at `api/`.
- **Personal finance:** assets, liabilities, monthly budgets, and savings goals are managed through the authenticated Django API.
- **Routing:** React Router with client-side routes for overview, My finance, transactions, loans, groups, reminders, reports, and account preferences.

Django is the starting choice because its built-in authentication, permissions, ORM, and admin provide a solid base for an account-oriented business application. PostgreSQL is used for reliable transactions and exact decimal storage. Financial amounts should use Python `Decimal` and database `DecimalField`, never binary floating point.

Business tables use explicit singular `snake_case` names (for example, `finance_transaction` and `loan`). Django-managed authentication, framework, and many-to-many tables retain Django's standard names. Versioned business records have stable `record_id` values and incrementing `version_number` values; each saved version has its own row `id`. At the API layer, `is_active`, `is_current`, and `is_deleted` map to database columns `active_flag`, `current_flag`, and `delete_flag`. An active version is `(1, 1, 0)`, a disabled record is `(0, 0, 0)`, a deleted record is `(0, 0, 1)`, and an earlier edited version remains `(1, 0, 0)`. Edits and re-enables append a new row instead of overwriting history. Normal UI lists default to active current versions; historical versions remain visible when the user selects them, and audit-event tables are append-only.

## Requirements

- Node.js 20 LTS or later and npm
- Python 3.12
- Docker Desktop with Docker Compose

## Local setup

### 1. Configure environment and database

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
docker compose up -d db
```

The checked-in environment template contains development-only values. Do not use them in a deployed environment. Set a unique `DJANGO_SECRET_KEY`, a generated persistent `PAN_ENCRYPTION_KEY`, strong database credentials, production hosts, and HTTPS settings in deployment configuration. After installing the API requirements, generate a PAN key with `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. Store it only in the API environment, back it up securely, and keep it stable: losing it makes stored PAN values unrecoverable. Enable proxy SSL-header trust only when the trusted proxy removes client-supplied forwarding headers and sets its own. Enable HSTS only after the production domain and HTTPS setup are confirmed.

To use a managed PostgreSQL instance instead of local Docker, create an application role and database using its SQL console:

```sql
CREATE ROLE dhansetu_app WITH LOGIN PASSWORD 'REPLACE_WITH_A_STRONG_UNIQUE_PASSWORD';
CREATE DATABASE dhansetu OWNER dhansetu_app ENCODING 'UTF8';
```

Set `DATABASE_URL` in the API environment to `postgresql://dhansetu_app:URL_ENCODED_PASSWORD@HOST:5432/dhansetu?sslmode=require`. URL-encode any reserved characters in the password. For a brand-new database, run `python api\manage.py migrate` once to bootstrap Django and the application's initial tables.

The local, git-ignored `.env` may define `DATABASE_URL` for development. For an existing DhanSetu PostgreSQL database, `api/sql/inspect_dhansetu.sql` is the manual schema-upgrade script: execute the entire file in pgAdmin or `psql` when applying the profile and record-versioning schema. It adds profile income/PAN storage, version identifiers, and the uniqueness indexes needed for PAN fingerprints, versioned transactions, and budgets. It does not print application records or bootstrap an empty database. For clean local databases, use Django migrations. On an existing database already synchronized through the prior migrations, apply the SQL script and fake-apply only the new migrations (`accounts 0004–0005`, `finance 0007–0008`, `groups 0004–0005`, `loans 0004–0005`, and `reminders 0003–0004`) so Django's migration state matches the manually updated schema; do not run those migrations normally after applying the SQL.

### 2. Install and start the API

```powershell
py -m venv api\.venv
.\api\.venv\Scripts\Activate.ps1
python -m pip install -r api\requirements.txt
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
python api\manage.py migrate
python api\manage.py runserver
```

The API health endpoint is `http://127.0.0.1:8000/api/v1/health/`. Django admin is at `http://127.0.0.1:8000/admin/`.

### 3. Install and start the web app

In another terminal from the repository root:

```sh
npm install
npm run dev
```

Vite prints the web app URL. Requests under `/api/` are proxied to the Django development server, so the browser uses the same-origin development URL.
Local Django configuration trusts Vite's default port (`5173`) and its next port (`5174`) when the default is already in use.
Create your personal account at `http://localhost:5173/register`; the app creates a protected Django session.

To populate a local account with synthetic records for checking the dashboard, reports, loans, and groups, run this from the repository root while Django is in debug mode:

```powershell
python api\manage.py load_local_sample_data --username your-username
```

The command is idempotent and only writes to the selected account. It is disabled when `DJANGO_DEBUG` is false. Sample transactions are dated across the most recent six months so the cash-flow chart has data to display.

## Vercel deployment

Vercel supports both Vite and Django projects in a monorepo. Create two Vercel projects connected to this repository:

### Web project

- Set **Root Directory** to `web`.
- Use the Vite framework preset, with build output `dist`.
- `web/vercel.json` defines the workspace install/build commands and SPA history fallback.
- Set `VITE_API_BASE_URL` to the deployed API origin and prefix, for example `https://api.example.com/api/v1`. It is a public URL, not a secret.

The web app defaults to `/api/v1` locally, which uses the Vite proxy.

### API project

- Set **Root Directory** to `api`; Vercel detects Django from `manage.py` and uses the ASGI application.
- Python 3.12 is selected by `api/.python-version`.
- Configure a managed PostgreSQL provider and set `DATABASE_URL` to its pooled connection URL.
- Set `DJANGO_SECRET_KEY`, `PAN_ENCRYPTION_KEY`, `DJANGO_DEBUG=false`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, and `DJANGO_CORS_ALLOWED_ORIGINS` in Vercel. Use the exact API hostname for allowed hosts and the exact web origin for CORS/CSRF; do not use wildcard origins.
- For session-cookie authentication, use frontend and API custom domains under the same registrable domain (for example `app.example.com` and `api.example.com`). Keep `SameSite=Lax`, enable HTTPS, and allow credentials only for the exact frontend origin. Separate `*.vercel.app` preview domains are cross-site and are not a reliable basis for session cookies.
- `api/vercel.json` configures the Django function. Database connections are not kept open across serverless invocations.

Use the managed database's pooled URL and run the reviewed `api/sql/inspect_dhansetu.sql` script as a controlled release step before routing traffic to a schema change. For an existing database, synchronize Django's migration history as described above after the SQL succeeds. Do not run schema scripts or migrations when a serverless function starts or on every Vercel build. Local `compose.yaml` is for development only; it is not the production database. Configure production and preview environment variables separately, and do not point preview deployments at the production database.

For Vercel setup details, see the official [Vite deployment guide](https://vercel.com/docs/frameworks/frontend/vite), [Django deployment guide](https://vercel.com/docs/frameworks/full-stack/django), and [monorepo guide](https://vercel.com/docs/monorepos).

## Common commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and create the production web build in `web/dist/` |
| `npm run preview` | Preview the production web build |
| `python api\manage.py test apps.accounts apps.core apps.finance apps.groups apps.loans apps.preferences apps.reminders apps.reports` | Run all Django app tests |
| `python api\manage.py makemigrations` | Update Django's test/bootstrap migration state after model changes |
| Run `api/sql/inspect_dhansetu.sql` in pgAdmin or `psql` | Apply the guarded version-history schema update to an existing PostgreSQL database |
| `docker compose up -d db` | Start the local PostgreSQL database |
| `docker compose down` | Stop local services; the database volume is retained |

Keep Django migrations synchronized with model changes for test databases and clean bootstraps, and include corresponding guarded PostgreSQL DDL in `api/sql/inspect_dhansetu.sql` for the existing application database.

## Repository structure

```text
.
├── AGENTS.md                 # Repository-wide AI development instructions
├── api/
│   ├── AGENTS.md             # Backend, authentication, and financial-data rules
│   ├── .python-version       # Vercel Python runtime
│   ├── apps/
│   │   ├── accounts/         # Authentication and user profiles
│   │   ├── core/             # Health endpoint and core API concerns
│   │   ├── finance/          # Accounts, transactions, and audit history
│   │   ├── groups/           # Financial groups and contributions
│   │   ├── loans/            # Personal loan records
│   │   ├── preferences/      # User preferences
├── reminders/        # User-scoped due-date reminders
│   │   └── reports/          # Financial summaries and cash flow
│   ├── config/               # Django settings and ASGI/WSGI entry points
│   ├── manage.py
│   └── requirements.txt
├── web/
│   ├── vercel.json           # Vite workspace build and SPA fallback
│   └── src/
│       ├── app/              # Frontend application composition
│       ├── components/       # Shared layout and UI components
│       ├── features/         # Domain-oriented frontend modules
│       ├── pages/            # Page-level screens
│       ├── shared/           # Cross-feature frontend helpers
│       └── styles/
├── compose.yaml
├── package.json              # Root npm workspace scripts
└── .env.example              # Local development environment template
```

Add backend capabilities under `api/apps/<domain>/` and frontend capabilities under `web/src/features/<domain>/`. See the root and API `AGENTS.md` files for project-specific boundaries and safety rules.

## Product modules

The application is organized by domain so each screen consumes a purpose-built API backed by user-owned database records:

| Web feature | Django module | API |
| --- | --- | --- |
| Authentication | `apps.accounts` | `/api/v1/auth/` |
| Account profile | `apps.accounts` | `/api/v1/auth/profile/`, `/api/v1/auth/password/` |
| Transactions and accounts | `apps.finance` | `/api/v1/finance/transactions/`, `/api/v1/finance/accounts/` |
| Assets, liabilities, budgets, and goals | `apps.finance` | `/api/v1/finance/assets/`, `/api/v1/finance/liabilities/`, `/api/v1/finance/budgets/`, `/api/v1/finance/goals/` |
| Loans | `apps.loans` | `/api/v1/loans/` |
| Financial groups | `apps.groups` | `/api/v1/groups/`, `/api/v1/groups/contributions/` |
| Reminders and alerts | `apps.reminders` | `/api/v1/reminders/` |
| Reports and cash flow | `apps.reports` | `/api/v1/reports/summary/` |
| User preferences | `apps.preferences` | `/api/v1/preferences/theme/` |

Financial APIs require a Django session and scope data to the authenticated user or their group memberships. Session mutations use CSRF protection. Personal transactions, assets, liabilities, budgets, savings goals, loan records, groups, group contributions, account balances, reminders, audit events, and preferences are persisted in PostgreSQL. Mutable records expose active/current filters; soft deletion sets all lifecycle flags consistently, hides records from normal lists, and retains audit history for audited financial changes. Reports and reminder alerts exclude disabled, historical, and deleted records. Assets and liabilities are maintained separately from accounts and loans, so avoid recording the same balance in both places. The frontend feature modules own their API contracts, while shared UI components provide consistent metadata-driven tables, form fields, tooltips, and charts. Light theme is the default; signed-in theme preferences are synchronized with the API. Reminders surface as in-app due and overdue alerts when their due time is reached; no email or SMS delivery provider is configured.

The overview report API provides monthly income and expense totals, tracked account balances and assets/liabilities, net position, outstanding loan balances, savings rate, monthly cash flow, and expense totals by category.

For plain-language formulas, data filters, and page locations for the values shown in the UI, see [api/Calculation/calculation.md](api/Calculation/calculation.md). For the full catalog of existing and startup features, encryption architecture, tracked SQL scripts (`api/sql/002_startup_features.sql`), and optional integration environment variables, see [docs/FEATURES_AND_SECURITY.md](docs/FEATURES_AND_SECURITY.md).

The implemented product foundation includes account registration/login/logout, profile and password management, encrypted profile PAN (required to save profile changes, but not during registration), annual gross income and monthly take-home estimates for overview comparisons, transaction creation/listing/editing/deletion, account creation/listing, asset and liability tracking, monthly category budgets with actual spending comparisons, savings goals, loan records, group creation/listing, due-date reminders, cash-flow reporting, and theme preferences. Record creation, updates, status changes, and deletion show transient, dismissible success or error alerts in the bottom-right corner. Delete actions use a custom confirmation dialog explaining that the action cannot be undone. PAN is never returned in full by the API; only a masked value is shown. The overview keeps transaction-recorded income separate from profile-reported take-home pay and estimates monthly remaining income as take-home pay minus expenses recorded for that month. Existing mutable record lists include active/current filters; supported records can be disabled or archived, and deletion is a non-restorable soft delete. Repayment allocations, invitation/approval workflows, expense splitting, e-signatures, evidence storage, email/SMS notification providers, AI, and regulated lending marketplace operations are not yet implemented.

An empty account starts with no records; the UI presents clear empty states and lets the user create supported records. No shared or public financial sample endpoint is used.
