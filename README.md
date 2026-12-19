# DhanSetu

A local-first financial management platform with Django/PostgreSQL-ready architecture. **DhanSetu** means “bridge of wealth” and the temporary tagline is “Your Money. Your Trust. Your Control.”

## Architecture

- **Web:** React, TypeScript, and Vite in `web/`.
- **API:** Django and Django REST Framework in `api/`.
- **Database:** PostgreSQL, started locally with Docker Compose.
- **Authentication foundation:** a custom Django user model is configured from the first migration. DRF uses Django session authentication, CSRF protection, and authenticated-by-default API permissions. Login/logout endpoints and the login UI are not implemented yet.
- **Deployment:** two Vercel projects from this monorepo: one rooted at `web/` and one rooted at `api/`.

Django is the starting choice because its built-in authentication, permissions, migrations, ORM, and admin provide a solid base for an account-oriented business application. PostgreSQL is used for reliable transactions and exact decimal storage. Financial amounts should use Python `Decimal` and database `DecimalField`, never binary floating point.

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

The checked-in environment template contains development-only values. Do not use them in a deployed environment. Set a unique `DJANGO_SECRET_KEY`, strong database credentials, production hosts, and HTTPS settings in deployment configuration. Enable proxy SSL-header trust only when the trusted proxy removes client-supplied forwarding headers and sets its own. Enable HSTS only after the production domain and HTTPS setup are confirmed.

### 2. Install and start the API

```powershell
py -m venv api\.venv
.\api\.venv\Scripts\Activate.ps1
python -m pip install -r api\requirements.txt
python api\manage.py migrate
python api\manage.py createsuperuser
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
- Set `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=false`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, and `DJANGO_CORS_ALLOWED_ORIGINS` in Vercel. Use the exact API hostname for allowed hosts and the exact web origin for CORS/CSRF; do not use wildcard origins.
- For session-cookie authentication, use frontend and API custom domains under the same registrable domain (for example `app.example.com` and `api.example.com`). Keep `SameSite=Lax`, enable HTTPS, and allow credentials only for the exact frontend origin. Separate `*.vercel.app` preview domains are cross-site and are not a reliable basis for session cookies.
- `api/vercel.json` configures the Django function. Database connections are not kept open across serverless invocations.

Use the managed database's pooled URL and run Django migrations as a controlled release step before routing traffic to a schema change. Do not run migrations when a serverless function starts or on every Vercel build. Local `compose.yaml` is for development only; it is not the production database. Configure production and preview environment variables separately, and do not point preview deployments at the production database.

For Vercel setup details, see the official [Vite deployment guide](https://vercel.com/docs/frameworks/frontend/vite), [Django deployment guide](https://vercel.com/docs/frameworks/full-stack/django), and [monorepo guide](https://vercel.com/docs/monorepos).

## Common commands

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and create the production web build in `web/dist/` |
| `npm run preview` | Preview the production web build |
| `python api\manage.py test` | Run Django tests |
| `python api\manage.py makemigrations` | Create migrations after changing Django models |
| `docker compose up -d db` | Start the local PostgreSQL database |
| `docker compose down` | Stop local services; the database volume is retained |

Commit generated Django migrations with the model changes that require them.

## Repository structure

```text
.
├── AGENTS.md                 # Repository-wide AI development instructions
├── api/
│   ├── AGENTS.md             # Backend, authentication, and financial-data rules
│   ├── .python-version       # Vercel Python runtime
│   ├── apps/
│   │   ├── accounts/         # Custom user model and account administration
│   │   └── core/             # Health endpoint and core API concerns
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

## Current scope

The web dashboard provides a DhanSetu personal-finance overview with synthetic local-demo records, accurate rupee formatting, income/expense totals, lent/borrowed summaries, and transaction entry through IndexedDB. The browser database is local to the current browser and is not a shared or authenticated financial backend.

The Django API includes a health endpoint and an authenticated finance transaction foundation. Finance records use PostgreSQL `DecimalField` values, user scoping, idempotency keys, and append-only audit events. Login UI, groups, agreements, evidence storage, repayment schedules, notification providers, AI, and regulated lending marketplace operations remain future work and must not be represented as active integrations.
