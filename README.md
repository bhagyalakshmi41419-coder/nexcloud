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

### Docker Compose (quickest local start)

Requirements: Docker Engine with the Compose plugin.

1. Copy `.env.example` to `.env`.
2. Replace `POSTGRES_PASSWORD` with a strong local-only password.
3. Replace `CSRF_SECRET` with a random secret of at least 32 characters.
4. Run `docker compose up --build`.
5. Open `http://localhost:4000` and check `http://localhost:4000/api/health`.

The Compose stack starts PostgreSQL, applies `schema.sql` on first database initialization, and starts the app after the database health check succeeds. The database volume persists between restarts. For an existing database, apply `schema.sql` manually; initialization scripts only run on a new volume.

### Run without Docker

Requirements: Node.js 20+ and PostgreSQL.

1. Copy `.env.example` to `.env`.
2. Set `DATABASE_URL` to your local PostgreSQL database.
3. Install dependencies with `npm install`.
4. Apply the schema with `psql "$DATABASE_URL" -f schema.sql`.
5. Set `CSRF_SECRET` to a random value of at least 32 characters.
6. Start the server with `npm run dev`.
7. Check `GET /api/health`.
8. Run automated tests with `npm test`.

GitHub Actions runs `npm install` and `npm test` on pushes and pull requests. GitHub Actions runs automated tests and JavaScript syntax checks on each push and pull request. A passing CI run does not replace browser, database integration, deployment, or independent security testing.

## Security principles

- Never commit .env files, API tokens, passwords, or encryption keys.
- Use least-privilege provider tokens.
- Enforce user ownership on every resource query.
- Keep provider credentials encrypted and server-side.
- Apply authentication, CSRF protection, rate limits and audit logging to sensitive operations.
- Publish accurate limits; never promise unlimited usage or unverified security certifications.

## License

No open-source license has been selected yet. All rights remain with the repository owner unless a license is added.
