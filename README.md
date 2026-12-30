# NexCloud

NexCloud is a free-first cloud management platform for developers, students, and small teams.

## Product direction

NexCloud begins as a hybrid control plane that connects to established infrastructure providers. It does not claim to own a global network or provide unlimited free infrastructure.

## Planned modules

- **NexDNS** — DNS zone and record management
- **NexCDN** — delivery and caching controls through provider integrations
- **NexShield** — basic security settings and audit history
- **NexSSL** — HTTPS and certificate status
- **NexPages** — website deployment management
- **NexWorkers** — serverless workload management
- **NexStorage** — object storage visibility
- **NexAnalytics** — transparent usage and activity reporting
- **NexAPI** — developer-facing API
- **NexDeploy** — deployment workflows

## Architecture

- Control plane: dashboard, identity, projects, API, quotas, audit and usage.
- Provider adapters: integrations such as Cloudflare; credentials remain server-side.
- Data layer: PostgreSQL for application metadata.
- Service layer: DNS, deployment, storage and security integrations.

## Development status

The repository now includes a responsive dashboard connected to the account and project APIs. The dashboard supports sign-in, account creation, session status, sign-out, and user-owned projects. DNS, CDN, storage, security, hosting and deployment integrations remain planned and are not active. Features are not production-ready until implemented, tested, reviewed, and deployed. Provider integrations require user-authorized accounts and appropriately scoped API tokens.

## Local setup

Requirements: Node.js 20+ and PostgreSQL.

1. Copy .env.example to .env.
2. Set DATABASE_URL to a local PostgreSQL database.
3. Install dependencies with npm install.
4. Apply the schema with psql "$DATABASE_URL" -f schema.sql.
5. Set CSRF_SECRET to a random value of at least 32 characters.
6. Start the server with npm run dev.
7. Check GET /api/health.
8. Run the automated tests with npm test.

## Security principles

- Never commit .env files, API tokens, passwords, or encryption keys.
- Use least-privilege provider tokens.
- Enforce user ownership on every resource query.
- Keep provider credentials encrypted and server-side.
- Apply authentication, CSRF protection, rate limits and audit logging to sensitive operations.
- Publish accurate limits; never promise unlimited usage or unverified security certifications.

## License

No open-source license has been selected yet. All rights remain with the repository owner unless a license is added.
