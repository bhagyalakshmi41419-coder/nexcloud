# NexCloud Preview Deployment Runbook

This runbook prepares a free-tier preview. It does not authorize a production launch.

## Before starting

- Use the existing repository: `bhagyalakshmi41419-coder/nexcloud`, branch `main`.
- Keep the repository free of secrets. Never paste database URLs, passwords, or API keys into chat or commit them.
- If a provider requires an adult account holder or age verification, have a parent or guardian handle that step. Do not bypass provider age rules.
- Choose Singapore for both services: Render region **Singapore** and Neon region **AWS Asia Pacific (Singapore)** (`aws-ap-southeast-1`). Keeping the app and database nearby reduces cross-region latency.

## 1. Create the Neon PostgreSQL database

1. Open the Neon Console and create a project named `nexcloud-preview`.
2. Choose region `aws-ap-southeast-1` (Singapore).
3. Keep the Free plan; do not enter a paid plan or add-on.
4. Open the project's SQL Editor.
5. Open `schema.sql` from this GitHub repository, copy its SQL, and run it in the Neon SQL Editor.
6. In the Neon Connect panel, copy the pooled connection string. Keep it private.

The Free plan is for prototypes and has quotas, including 100 compute-hours per project per month, 1 GB Postgres storage per project, and 5 GB network transfer per project. Compute scales to zero after inactivity. If quotas are exhausted, the project may be suspended until reset or plan change. Do not store important personal data in this preview database.

## 2. Connect Render to GitHub

1. Open the Render Dashboard and choose **New → Blueprint**.
2. Connect the GitHub account that can access `bhagyalakshmi41419-coder/nexcloud`.
3. Select repository `nexcloud` and branch `main`.
4. Render should detect the root `render.yaml` file and show a single free web service named `nexcloud-preview`.
5. Review the Blueprint before applying it. Confirm the plan is **Free** and region is **Singapore**. Do not approve paid resources or paid upgrades.
6. Create the Blueprint. Render will provision the service and build the app.

The Blueprint creates a Node.js web service. It uses Render's generated `RENDER_EXTERNAL_URL` as the production origin unless an explicit `APP_ORIGIN` override is configured.

## 3. Add the database connection

1. In Render, open the `nexcloud-preview` service and select **Environment**.
2. Add `DATABASE_URL` with the Neon pooled connection string. Do not share it in chat or GitHub.
3. Keep `NODE_ENV=production`, `CSRF_SECRET`, `SESSION_COOKIE_NAME`, and `TRUST_PROXY_HOPS` as configured by the Blueprint.
4. Save and deploy the environment changes.

## 4. Verify the preview

After Render reports a successful deploy:

1. Open the service's generated HTTPS URL.
2. Visit `/api/health`. Expected response: HTTP 200 with `status: "ok"` and `database: "connected"`.
3. Open the dashboard and verify CSS and JavaScript load.
4. Test account registration with a throwaway test account, then login and logout.
5. Create a project and confirm it appears in the project list.
6. Confirm a different test account cannot see the first account's project.
7. Check the browser console and Render logs for errors. Never paste secrets or private logs into public issues.

If health returns 503, check the database URL and confirm `schema.sql` ran successfully. If the service fails to start, inspect the Render deploy logs and fix the error before sharing the URL.

## Free preview limitations

- Render Free web services sleep after 15 minutes without inbound traffic; waking can take about a minute. Free services can restart and have ephemeral local filesystems.
- Neon Free compute scales to zero after inactivity and is subject to compute, storage, and network limits.
- Free tiers are for testing and preview, not production uptime or durability. Keep an export of any test data you need.
- Do not advertise NexCloud as production-ready, globally distributed, or as providing security certifications.

## Completion record

Only mark the preview deployed after the actual Render URL has been opened and the health, database, authentication, and project tests above have passed. Record the deployment URL and test date in the project release notes, but never record credentials.
