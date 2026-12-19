# Development instructions

Read this file and the project README before making changes.

## Project conventions

- Keep the frontend in `web/` using React, TypeScript, and Vite. Use function components and strict TypeScript; do not introduce `any` or suppress type errors to make a build pass.
- Keep the API in `api/` using Django and Django REST Framework. Backend-specific rules are in `api/AGENTS.md`.
- Deploy the frontend and API as separate Vercel monorepo projects rooted at `web/` and `api/`. Keep their deployment configuration and environment variables scoped to their respective project.
- Do not put secrets in `VITE_` variables; Vite exposes those values to browsers. Use `VITE_API_BASE_URL` only for the public API origin.
- Put frontend application composition in `web/src/app/`, page-level screens in `web/src/pages/`, shared UI in `web/src/components/`, and domain-specific behavior in `web/src/features/<feature>/`.
- Keep feature data and domain types with their owning feature. Put genuinely cross-feature frontend helpers in `web/src/shared/`. Avoid empty folders and speculative abstractions.
- Components used by one feature belong in that feature. Promote a component to `web/src/components/` only when it is reused across features.
- Keep demo data separate from UI components. Clearly label mock data, and never use real borrower or financial information in fixtures, screenshots, or examples.
- Keep frontend CSS in `web/src/styles/`. Use `global.css` for resets and app-wide tokens, `layout.css` for the shared shell, and feature styles for feature presentation.
- Use semantic HTML, accessible names for controls, keyboard-operable interactions, and visible focus styles. Do not add a control that appears functional but has no meaningful behavior.
- Do not add dependencies, routing, API clients, authentication libraries, or state-management libraries until a concrete feature requires them. Use the existing Django session-auth foundation for browser authentication unless the architecture is explicitly revisited.
- Keep the product name temporary and consistent with the README. Update the brand and web HTML metadata together when the final name is chosen.

## Validation

- Run `npm run build` after frontend changes.
- Run `python api\manage.py test` after backend changes; run migrations and validate them when models change.
- Update the README when setup steps, scripts, architecture, or the app's current capabilities change.
