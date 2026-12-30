# NexCloud Hosting Architecture (Free-First)

Status: architecture decision and deployment preparation. This document does not claim that NexCloud is deployed.

## Current account and repository checks

- GitHub repository: `bhagyalakshmi41419-coder/nexcloud`
- Default branch: `main`
- Repository visibility was verified as **public** on 2026-12-30. Do not commit credentials, tokens, production database URLs, or private customer data.
- The connected Cloudflare account has the Workers subdomain `bhagyalakshmi41419.workers.dev`.
- No custom domain zone was present in the connected Cloudflare account at the time of inspection.
- No Worker named `nexcloud` was present at the time of inspection. Existing Workers belong to other projects and must not be modified.

## Decision

Use a Cloudflare-native, free-first architecture for the public preview:

1. **Frontend:** Cloudflare Workers with Workers Static Assets, served initially at `nexcloud.bhagyalakshmi41419.workers.dev`.
2. **API:** a separate Worker service, with explicit API routing and strict origin/session protections.
3. **Database:** Cloudflare D1 (SQLite semantics) with versioned SQL migrations.
4. **File storage:** defer object storage until a real upload feature exists. Evaluate R2 when required.
5. **Custom domain:** defer until a domain is available and its DNS is intentionally configured.

This architecture avoids requiring a paid container service for the first preview, but it requires a deliberate migration of the current Express/PostgreSQL backend to Workers/D1. Do not deploy a static-only dashboard as if its account and project features were live.

## Existing backend compatibility

The current repository uses Express, PostgreSQL, `pg`, and Argon2. These are not a drop-in deployment on the Workers runtime.

- Keep the current Express/PostgreSQL implementation as the reference implementation until the Worker API passes equivalent tests.
- Port routes one at a time: health, registration, login, current-user, logout, project list, project creation.
- Convert PostgreSQL schema to D1-compatible SQLite migrations. Review UUID generation, timestamp handling, foreign keys, transactions, and indexes.
- Preserve per-user project scoping, opaque session tokens, hashed session storage, CSRF validation, origin checks, and rate limits.
- **Do not replace Argon2id with a weaker password scheme just to make the port easy.** Select a Workers-compatible password-hashing implementation only after reviewing its security properties and testing it. If no suitable option is validated, keep authentication on a compatible backend rather than shipping insecure password storage.
- Never expose provider credentials or database secrets to browser JavaScript.

## Free-tier constraints to design around

Cloudflare's published Workers Free and D1 Free limits include daily request/query limits. D1 documentation currently lists 5 million rows read per day, 100,000 rows written per day, and 5 GB total storage for the Workers Free plan. Exceeding D1 daily row limits causes queries to fail until the daily reset; this must be handled gracefully in the UI.

Official references:
- Workers pricing and limits: https://developers.cloudflare.com/workers/platform/pricing/
- D1 pricing: https://developers.cloudflare.com/d1/platform/pricing/
- D1 limits: https://developers.cloudflare.com/d1/platform/limits/
- Workers Static Assets: https://developers.cloudflare.com/workers/static-assets/

Cloudflare Containers are not the selected free-first path: current published pricing lists no Containers allocation on Workers Free and includes usage with Workers Paid. Revisit Containers only if a paid hosting budget is explicitly approved.

## Deployment gates

Before a public preview is announced:

- Implement and test the Worker API and D1 migrations.
- Add integration tests for registration, login, logout, CSRF rejection, session expiry, and user-scoped project access.
- Verify the password-hashing implementation and session cookie behavior in the Workers runtime.
- Add rate limiting that is appropriate for a distributed environment.
- Configure secrets only in the hosting provider's secret manager; never in Git.
- Verify database backups/export and account-data deletion procedures.
- Run browser tests on desktop and mobile.
- Verify health checks, error handling, logging redaction, and quota-exceeded behavior.
- Publish only after the actual deployment URL and all critical flows have been tested.

## Honest status

The existing Node.js dashboard and API have passed the repository's automated CI checks. The app has not yet been deployed, connected to a production database, or tested end-to-end in a real browser. The Cloudflare account currently has no NexCloud Worker or custom domain zone configured.
