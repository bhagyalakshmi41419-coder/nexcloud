import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import pg from "pg";

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 4000);
const isProduction = process.env.NODE_ENV === "production";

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

app.get("/", (_req, res) => {
  res.type("text").send("NexCloud API foundation");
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
