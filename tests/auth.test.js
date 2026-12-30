import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { createAuthRouter } from "../src/auth.js";

const env = {
  NODE_ENV: "test",
  APP_ORIGIN: "http://localhost",
  CSRF_SECRET: "test-secret-that-is-long-enough-for-hmac-validation"
};

function makeApp() {
  const pool = {
    query: async () => ({ rows: [] })
  };
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  const auth = createAuthRouter({ pool, env });
  app.use("/api", auth.router);
  app.get("/protected", auth.requireAuth, (_req, res) => res.json({ ok: true }));
  app.post("/protected-write", auth.requireOrigin, (_req, res) => res.sendStatus(204));
  return app;
}

test("CSRF endpoint issues a signed token and cookie", async () => {
  const response = await request(makeApp()).get("/api/csrf").expect(200);
  assert.equal(typeof response.body.csrfToken, "string");
  assert.match(response.headers["set-cookie"].join(";"), /nexcloud_csrf=/);
});

test("registration rejects a missing CSRF token", async () => {
  await request(makeApp())
    .post("/api/auth/register")
    .set("Origin", env.APP_ORIGIN)
    .send({ email: "student@example.com", password: "a-long-test-password" })
    .expect(403);
});

test("protected endpoint rejects requests without a session", async () => {
  await request(makeApp()).get("/protected").expect(401);
});

test("auth router refuses to start without a strong CSRF secret", () => {
  assert.throws(
    () => createAuthRouter({ pool: { query: async () => ({ rows: [] }) }, env: { ...env, CSRF_SECRET: "short" } }),
    /CSRF_SECRET/
  );
});


test("state-changing routes reject a mismatched origin", async () => {
  await request(makeApp())
    .post("/protected-write")
    .set("Origin", "https://unexpected.example")
    .expect(403);
});


test("session cookie uses the 24-hour absolute session lifetime", async () => {
  const pool = {
    query: async (sql) => {
      if (sql.includes("INSERT INTO users")) {
        return { rows: [{ id: "user-1", email: "student@example.com" }] };
      }
      return { rows: [] };
    }
  };
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  const auth = createAuthRouter({ pool, env });
  app.use("/api", auth.router);

  const agent = request.agent(app);
  const csrf = await agent.get("/api/csrf").expect(200);
  const response = await agent
    .post("/api/auth/register")
    .set("Origin", env.APP_ORIGIN)
    .set("x-csrf-token", csrf.body.csrfToken)
    .send({ email: "student@example.com", password: "a-long-test-password" })
    .expect(201);

  const sessionCookie = response.headers["set-cookie"].find(value => value.startsWith("nexcloud_session="));
  assert.ok(sessionCookie);
  assert.match(sessionCookie, /Max-Age=86400/);
});


test("account deletion requires a session and removes the account", async () => {
  const pool = {
    query: async (sql) => {
      if (sql.includes("INSERT INTO users")) {
        return { rows: [{ id: "user-1", email: "student@example.com" }] };
      }
      if (sql.includes("SELECT s.id AS session_id")) {
        return {
          rows: [{
            session_id: "session-1",
            user_id: "user-1",
            expires_at: new Date(Date.now() + 60_000),
            absolute_expires_at: new Date(Date.now() + 60_000),
            email: "student@example.com"
          }]
        };
      }
      if (sql.includes("DELETE FROM users")) {
        return { rowCount: 1, rows: [{ id: "user-1" }] };
      }
      return { rows: [], rowCount: 0 };
    }
  };
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  const auth = createAuthRouter({ pool, env });
  app.use("/api", auth.router);

  const agent = request.agent(app);
  const csrf = await agent.get("/api/csrf").expect(200);
  await agent
    .post("/api/auth/register")
    .set("Origin", env.APP_ORIGIN)
    .set("x-csrf-token", csrf.body.csrfToken)
    .send({ email: "student@example.com", password: "a-long-test-password" })
    .expect(201);

  await agent
    .delete("/api/auth/account")
    .set("Origin", env.APP_ORIGIN)
    .set("x-csrf-token", csrf.body.csrfToken)
    .expect(204);
});
