import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import pg from "pg";
import { z } from "zod";

const { Pool } = pg;
const app = express();
import { createAuthRouter } from "./auth.js";
const port = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === "production";
const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 0);

if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0 || trustProxyHops > 3) {
  throw new Error("TRUST_PROXY_HOPS must be an integer between 0 and 3");
}
app.set("trust proxy", trustProxyHops);

if (isProduction) {
  if (!process.env.APP_ORIGIN) {
    throw new Error("APP_ORIGIN is required in production");
  }
  let configuredOrigin;
  try {
    configuredOrigin = new URL(process.env.APP_ORIGIN);
  } catch {
    throw new Error("APP_ORIGIN must be a valid HTTPS origin");
  }
  if (configuredOrigin.protocol !== "https:" || configuredOrigin.origin !== process.env.APP_ORIGIN) {
    throw new Error("APP_ORIGIN must be an exact HTTPS origin without a trailing slash");
  }
}

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: isProduction ? { rejectUnauthorized: true } : undefined,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000
});

app.disable("x-powered-by");
app.use(helmet());
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());
app.use("/api", rateLimit({
  windowMs: 60_000,
  limit: 100,
  standardHeaders: "draft-7",
  legacyHeaders: false
}));

const auth = createAuthRouter({ pool, env: process.env });
app.use("/api", auth.router);

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.status(200).json({
      status: "ok",
      service: "nexcloud-api",
      database: "connected"
    });
  } catch {
    res.status(503).json({
      status: "degraded",
      service: "nexcloud-api",
      database: "unavailable"
    });
  }
});

app.get("/api/projects", auth.requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, name, description, created_at
       FROM projects WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 100`,
      [req.user.id]
    );
    res.json({ projects: result.rows });
  } catch (error) {
    next(error);
  }
});

const projectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default("")
}).strict();

app.post("/api/projects", auth.requireAuth, auth.requireOrigin, auth.requireCsrf, async (req, res, next) => {
  try {
    const parsed = projectSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid project details" });
    }

    const result = await pool.query(
      `INSERT INTO projects (user_id, name, description)
       VALUES ($1, $2, $3)
       RETURNING id, name, description, created_at`,
      [req.user.id, parsed.data.name, parsed.data.description]
    );
    res.status(201).json({ project: result.rows[0] });
  } catch (error) {
    next(error);
  }
});

app.use(express.static("public", { index: "index.html", etag: true, maxAge: isProduction ? "1h" : 0 }));

app.get("/", (_req, res) => {
  res.status(404).type("text").send("NexCloud page not found");
});

app.use((err, _req, res, _next) => {
  // Do not expose stack traces, SQL errors, or provider credentials.
  console.error("Unhandled request error:", {
    name: err?.name || "Error",
    message: isProduction ? "Request failed" : String(err?.message || "Unknown error")
  });
  res.status(500).json({ error: "Internal server error" });
});

const server = app.listen(port, () => {
  console.log(`NexCloud API listening on port ${port}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}; shutting down`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
