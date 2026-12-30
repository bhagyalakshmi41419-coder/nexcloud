import { Router } from "express";
import argon2 from "argon2";
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} from "node:crypto";
import { z } from "zod";
import rateLimit from "express-rate-limit";

const emailSchema = z.string().trim().email().max(254).transform(v => v.toLowerCase());
const credentialsSchema = z.object({
  email: emailSchema,
  password: z.string().min(12).max(128)
}).strict();

const hashToken = value =>
  createHash("sha256").update(value).digest("hex");

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

function createCsrfToken(secret) {
  const nonce = randomBytes(32).toString("base64url");
  const signature = createHmac("sha256", secret).update(nonce).digest("base64url");
  return nonce + "." + signature;
}

function verifyCsrfToken(token, secret) {
  if (typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [nonce, signature] = parts;
  const expected = createHmac("sha256", secret).update(nonce).digest("base64url");
  return safeEqual(signature, expected);
}

export function createAuthRouter({ pool, env = process.env }) {
  if (!pool) throw new Error("Auth router requires a database pool");
  if (!env.CSRF_SECRET || env.CSRF_SECRET.length < 32) {
    throw new Error("CSRF_SECRET must contain at least 32 characters");
  }

  const router = Router();
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: "Too many authentication attempts. Try again later." }
  });
  const cookieName = env.SESSION_COOKIE_NAME || "nexcloud_session";
  const secure = env.NODE_ENV === "production";
  const cookieBase = {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: "/"
  };

  function issueSession(res, token) {
    res.cookie(cookieName, token, {
      ...cookieBase,
      // Keep the browser cookie for the same 24-hour absolute lifetime as the DB session.
      // The server still enforces the shorter, sliding 2-hour idle expiry on every request.
      maxAge: 24 * 60 * 60 * 1000
    });
  }

  function clearSession(res) {
    res.clearCookie(cookieName, cookieBase);
  }

  function requireOrigin(req, res, next) {
    const origin = req.get("origin");
    if (env.APP_ORIGIN && origin !== env.APP_ORIGIN) {
      return res.status(403).json({ error: "Invalid request origin" });
    }
    next();
  }

  function requireCsrf(req, res, next) {
    const cookieToken = req.cookies?.nexcloud_csrf;
    const headerToken = req.get("x-csrf-token");
    if (!cookieToken || !headerToken ||
        !safeEqual(cookieToken, headerToken) ||
        !verifyCsrfToken(cookieToken, env.CSRF_SECRET)) {
      return res.status(403).json({ error: "Invalid CSRF token" });
    }
    next();
  }

  async function requireAuth(req, res, next) {
    try {
      const token = req.cookies?.[cookieName];
      if (!token) return res.status(401).json({ error: "Authentication required" });

      const result = await pool.query(
        `SELECT s.id AS session_id, s.user_id, s.expires_at,
                s.absolute_expires_at, u.email
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1
           AND s.expires_at > NOW()
           AND s.absolute_expires_at > NOW()
         LIMIT 1`,
        [hashToken(token)]
      );

      const session = result.rows[0];
      if (!session) {
        clearSession(res);
        return res.status(401).json({ error: "Session expired" });
      }

      await pool.query(
        `UPDATE sessions
         SET expires_at = LEAST(NOW() + INTERVAL '2 hours', absolute_expires_at),
             last_seen_at = NOW()
         WHERE id = $1`,
        [session.session_id]
      );

      req.user = { id: session.user_id, email: session.email };
      next();
    } catch (error) {
      next(error);
    }
  }

  router.get("/csrf", (_req, res) => {
    const token = createCsrfToken(env.CSRF_SECRET);
    res.cookie("nexcloud_csrf", token, {
      httpOnly: false,
      secure,
      sameSite: "strict",
      path: "/",
      maxAge: 2 * 60 * 60 * 1000
    });
    res.json({ csrfToken: token });
  });

  router.post("/auth/register", authLimiter, requireOrigin, requireCsrf, async (req, res, next) => {
    try {
      const parsed = credentialsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Use a valid email and a password of 12–128 characters" });
      }

      const passwordHash = await argon2.hash(parsed.data.password, {
        type: argon2.argon2id
      });
      const inserted = await pool.query(
        `INSERT INTO users (email, password_hash)
         VALUES ($1, $2)
         RETURNING id, email`,
        [parsed.data.email, passwordHash]
      );

      const user = inserted.rows[0];
      const token = randomBytes(32).toString("base64url");
      await pool.query(
        `INSERT INTO sessions
         (user_id, token_hash, expires_at, absolute_expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '2 hours', NOW() + INTERVAL '24 hours')`,
        [user.id, hashToken(token)]
      );

      issueSession(res, token);
      return res.status(201).json({ user });
    } catch (error) {
      if (error?.code === "23505") {
        return res.status(409).json({ error: "An account with this email already exists" });
      }
      next(error);
    }
  });

  router.post("/auth/login", authLimiter, requireOrigin, requireCsrf, async (req, res, next) => {
    try {
      const parsed = credentialsSchema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: "Invalid email or password" });

      const result = await pool.query(
        "SELECT id, email, password_hash FROM users WHERE email = $1 LIMIT 1",
        [parsed.data.email]
      );
      const user = result.rows[0];
      const valid = user
        ? await argon2.verify(user.password_hash, parsed.data.password)
        : false;

      if (!valid) return res.status(401).json({ error: "Invalid email or password" });

      const token = randomBytes(32).toString("base64url");
      await pool.query(
        `INSERT INTO sessions
         (user_id, token_hash, expires_at, absolute_expires_at)
         VALUES ($1, $2, NOW() + INTERVAL '2 hours', NOW() + INTERVAL '24 hours')`,
        [user.id, hashToken(token)]
      );

      issueSession(res, token);
      return res.json({ user: { id: user.id, email: user.email } });
    } catch (error) {
      next(error);
    }
  });

  router.get("/auth/me", requireAuth, (req, res) => {
    res.json({ user: req.user });
  });

  router.delete("/auth/account", requireAuth, requireOrigin, requireCsrf, async (req, res, next) => {
    try {
      const deleted = await pool.query(
        "DELETE FROM users WHERE id = $1 RETURNING id",
        [req.user.id]
      );
      if (deleted.rowCount === 0) {
        clearSession(res);
        return res.status(404).json({ error: "Account not found" });
      }

      clearSession(res);
      res.clearCookie("nexcloud_csrf", {
        secure,
        sameSite: "strict",
        path: "/"
      });
      return res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  router.post("/auth/logout", requireOrigin, requireCsrf, async (req, res, next) => {
    try {
      const token = req.cookies?.[cookieName];
      if (token) {
        await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
      }
      clearSession(res);
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  return { router, requireAuth, requireCsrf, requireOrigin };
}
