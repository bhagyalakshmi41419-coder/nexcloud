# Cloudflare deployment (migration branch)

This branch adds a Cloudflare Workers API adapter and D1 schema while keeping the existing Render/PostgreSQL implementation untouched on `main`.

## Target architecture
- Cloudflare Workers + Workers Static Assets: app and API hosting.
- Cloudflare D1: users, sessions and projects for the initial preview.
- workers.dev hostname: preview endpoint until a domain is configured.

## Important migration note
D1 uses SQLite and this adapter uses PBKDF2-SHA-256 password hashes via Web Crypto. Existing Argon2 hashes from the PostgreSQL implementation are not compatible. This preview branch therefore expects a fresh D1 database; do not point it at or overwrite any existing production data. If existing accounts/data need to be preserved, plan and test a separate migration.

## Setup
1. Create D1 database `nexcloud-preview-db`.
2. Apply `cloudflare/schema.sql`.
3. Bind the database as `DB` and static assets as `ASSETS` in the Worker deployment.
4. Deploy `cloudflare/worker.js` as the Worker entrypoint and upload the contents of `public/` as Workers Static Assets.
5. Set compatibility date and enable Workers Static Assets with SPA fallback disabled (the app serves `index.html` at root).
6. Verify `/api/health`, CSRF, register, login, projects, logout, account deletion and per-user isolation before routing real users.

The existing Render service and `main` branch are deliberately not removed during migration. Only decommission Render after the Cloudflare deployment is independently verified and any needed data migration is complete.

## Security and preview limitations
- Passwords are hashed with PBKDF2-SHA-256 (310,000 iterations); this is a new hash format for the D1 adapter.
- Add a Cloudflare rate-limiting rule before public registration/login exposure. The current adapter does not implement distributed rate limiting itself.
- Email verification and password reset are not implemented.
- Complete the privacy notice and obtain appropriate adult review before public launch.
- Never commit credentials or API tokens.
