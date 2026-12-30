# NexCloud Hosting Architecture (Free-First)

Status: preview-hosting preparation. This document does not claim that NexCloud is deployed or production-ready.

## Current account and repository checks

- GitHub repository: `bhagyalakshmi41419-coder/nexcloud`
- Default branch: `main`
- Repository visibility was verified as **public** on 2026-12-30. Do not commit credentials, tokens, production database URLs, or private customer data.
- The connected Cloudflare account has the Workers subdomain `bhagyalakshmi41419.workers.dev`.
- No custom domain zone was present in the connected Cloudflare account at the time of inspection.
- No Worker named `nexcloud` was present at the time of inspection. Existing Workers belong to other projects and must not be modified.

## Decision: keep the current backend for the first preview

Use a simple hybrid architecture that preserves the tested Express/PostgreSQL application:

1. **Application and frontend:** one Render Node.js web service. Express already serves the dashboard from `public/` and the API from `/api`, avoiding a cross-origin browser setup.
2. **Database:** Neon Postgres Free, using the existing `schema.sql` and `DATABASE_URL`. Choose AWS Asia Pacific (Singapore), `aws-ap-southeast-1`, for both Neon and Render to keep the app and database in the same nearby region.
3. **Edge/DNS:** Cloudflare remains the planned DNS/CDN/security provider once a domain is available and intentionally configured. No domain is required for the initial Render preview URL.
4. **Files:** no user-upload feature is enabled yet. Evaluate object storage only when an actual upload workflow is implemented.
5. **Deployment type:** preview only. Render Free services can sleep when idle and are not intended for production; Neon Free compute scales to zero and has usage limits.

This approach avoids a risky rewrite of authentication and database code just to fit a different runtime. It is a prototype deployment path, not a promise of always-on hosting.

## Free-tier limits and data durability

- Render Free web services spin down after 15 minutes without inbound traffic and may take about a minute to wake. Free Render Postgres databases expire after 30 days, so **do not use Render's temporary database for persistent NexCloud data**.
- Neon Free currently includes 100 CU-hours per project per month, 1 GB Postgres storage per project, and 5 GB public network transfer per project per month. Compute suspends after the included usage is exhausted and scales to zero after inactivity.
- Keep database exports/backups outside the free database before any trial or preview data is important. Do not promise production durability or uptime on these tiers.

Official references:
- Render Free instances: https://render.com/docs/free
- Render web services: https://render.com/docs/web-services
- Render default environment variables: https://render.com/docs/environment-variables
- Render Blueprints: https://render.com/docs/infrastructure-as-code
- Neon plans and limits: https://neon.com/docs/introduction/plans
- Cloudflare DNS: https://developers.cloudflare.com/dns/
- Cloudflare CDN: https://developers.cloudflare.com/cache/

## Deployment configuration

The repository includes a `render.yaml` blueprint for the Node.js service. Deployment still requires a connected hosting account and a Neon database connection string.

Set these values in the hosting provider's environment settings, never in Git:
- `DATABASE_URL`: Neon Postgres connection string with SSL enabled.
- `APP_ORIGIN`: optional on Render because the app safely falls back to Render's generated `RENDER_EXTERNAL_URL`; if a custom domain is added later, set this to that exact HTTPS origin with no trailing slash.
- `CSRF_SECRET`: generate a unique random secret of at least 32 characters; use the provider's secret manager.
- `SESSION_COOKIE_NAME`: can retain the example value.

Do not send secrets in chat or commit them to the repository. If the hosting service requires an adult account holder, use a parent or guardian's supervision rather than bypassing its age rules.

## Security and launch gates

Before a public preview is announced:
- Confirm the hosted health endpoint responds successfully.
- Run registration, login, logout, CSRF rejection, session expiry, and user-scoped project tests against the hosted database.
- Verify cookies and origin checks on the real HTTPS hostname.
- Add an email verification and account recovery plan before allowing broad public sign-ups.
- Add distributed rate limiting before multiple service instances are used.
- Verify database export, recovery, and account-data deletion procedures.
- Run browser tests on desktop and mobile.
- Verify health checks, error handling, log redaction, and quota-exceeded behavior.
- Publish only after the actual deployment URL and all critical flows have been tested.

## Honest status

The existing Node.js dashboard and API have passed repository CI checks. The app has not yet been deployed, connected to a hosted database, or tested end-to-end in a real browser. Cloudflare currently has no NexCloud Worker or custom domain zone configured.
