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
