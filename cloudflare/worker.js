const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const cookie = (request, name) => {
  const raw = request.headers.get("Cookie") || "";
  const item = raw.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
};
const bytesToHex = bytes => [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2, "0")).join("");
const randomToken = (length = 32) => {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
};
const sha256 = async value => bytesToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
const passwordHash = async password => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 310000 }, key, 256);
  return `pbkdf2_sha256$310000$${bytesToHex(salt)}$${bytesToHex(bits)}`;
};
const verifyPassword = async (password, stored) => {
  const [algorithm, rounds, saltHex, expected] = String(stored).split("$");
  if (algorithm !== "pbkdf2_sha256" || Number(rounds) !== 310000 || !saltHex || !expected) return false;
  const salt = new Uint8Array(saltHex.match(/.{2}/g).map(x => parseInt(x, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 310000 }, key, 256);
  const actual = bytesToHex(bits);
  return actual.length === expected.length && [...actual].reduce((n, c, i) => n | (c.charCodeAt(0) ^ expected.charCodeAt(i)), 0) === 0;
};
const setCookie = (name, value, maxAge, httpOnly = true) => `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; Secure; SameSite=Strict${httpOnly ? "; HttpOnly" : ""}`;
const clearCookie = name => `${name}=; Path=/; Max-Age=0; Secure; SameSite=Strict; HttpOnly`;
const sameOrigin = request => {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
};
const requireCsrf = request => {
  const c = cookie(request, "nexcloud_csrf");
  const h = request.headers.get("x-csrf-token");
  return Boolean(c && h && c === h);
};
const body = async request => {
  try { return await request.json(); } catch { return null; }
};
async function sessionUser(request, env) {
  const token = cookie(request, "nexcloud_session");
  if (!token) return null;
  const hash = await sha256(token);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(`SELECT u.id, u.email, s.id AS session_id, s.absolute_expires_at
    FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token_hash=? AND s.expires_at>? AND s.absolute_expires_at>? LIMIT 1`).bind(hash, now, now).first();
  if (!row) return null;
  const idle = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  await env.DB.prepare("UPDATE sessions SET expires_at=MIN(?, absolute_expires_at), last_seen_at=? WHERE id=?")
    .bind(idle, now, row.session_id).run();
  return { id: row.id, email: row.email };
}
async function api(request, env) {
  const url = new URL(request.url), path = url.pathname, method = request.method;
  if (path === "/api/health" && method === "GET") {
    try {
      await env.DB.prepare("SELECT 1").first();
      return json({ status: "ok", service: "nexcloud-api", database: "connected", runtime: "cloudflare-workers" });
    } catch {
      return json({ status: "degraded", service: "nexcloud-api", database: "unavailable" }, 503);
    }
  }
  if (path === "/api/csrf" && method === "GET") {
    const token = randomToken();
    return json({ csrfToken: token }, 200, { "set-cookie": setCookie("nexcloud_csrf", token, 7200, false) });
  }
  if (!sameOrigin(request)) return json({ error: "Invalid request origin" }, 403);
  if (["POST", "DELETE", "PUT", "PATCH"].includes(method) && !requireCsrf(request)) return json({ error: "Invalid CSRF token" }, 403);

  if (path === "/api/auth/register" && method === "POST") {
    const data = await body(request);
    const email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    const password = data?.password;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof password !== "string" || password.length < 12 || password.length > 128)
      return json({ error: "Use a valid email and a password of 12–128 characters" }, 400);
    const id = crypto.randomUUID(), hash = await passwordHash(password), now = new Date().toISOString();
    try {
      await env.DB.prepare("INSERT INTO users (id,email,password_hash,created_at) VALUES (?,?,?,?)").bind(id,email,hash,now).run();
    } catch (e) {
      if (String(e).toLowerCase().includes("unique")) return json({ error: "An account with this email already exists" }, 409);
      throw e;
    }
    const token = randomToken(), tokenHash = await sha256(token);
    const expires = new Date(Date.now()+2*60*60*1000).toISOString(), absolute = new Date(Date.now()+24*60*60*1000).toISOString();
    await env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at,absolute_expires_at,last_seen_at,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),id,tokenHash,expires,absolute,now,now).run();
    return json({ user: { id, email } }, 201, { "set-cookie": setCookie("nexcloud_session",token,86400) });
  }
  if (path === "/api/auth/login" && method === "POST") {
    const data = await body(request), email = typeof data?.email === "string" ? data.email.trim().toLowerCase() : "";
    if (typeof data?.password !== "string" || !email) return json({ error: "Invalid email or password" }, 400);
    const user = await env.DB.prepare("SELECT id,email,password_hash FROM users WHERE email=? LIMIT 1").bind(email).first();
    if (!user || !(await verifyPassword(data.password,user.password_hash))) return json({ error: "Invalid email or password" }, 401);
    const token = randomToken(), now = new Date().toISOString(), expires = new Date(Date.now()+7200000).toISOString(), absolute = new Date(Date.now()+86400000).toISOString();
    await env.DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at,absolute_expires_at,last_seen_at,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),user.id,await sha256(token),expires,absolute,now,now).run();
    return json({ user: { id: user.id, email: user.email } }, 200, { "set-cookie": setCookie("nexcloud_session",token,86400) });
  }
  if (path === "/api/auth/me" && method === "GET") {
    const user = await sessionUser(request,env);
    return user ? json({user}) : json({error:"Authentication required"},401);
  }
  if (path === "/api/auth/logout" && method === "POST") {
    const token = cookie(request,"nexcloud_session");
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(await sha256(token)).run();
    return new Response(null,{status:204,headers:{"set-cookie":clearCookie("nexcloud_session")}});
  }
  const user = await sessionUser(request,env);
  if (path === "/api/auth/account" && method === "DELETE") {
    if (!user) return json({error:"Authentication required"},401);
    await env.DB.prepare("DELETE FROM users WHERE id=?").bind(user.id).run();
    return new Response(null,{status:204,headers:{"set-cookie":clearCookie("nexcloud_session")}});
  }
  if (path === "/api/projects" && method === "GET") {
    if (!user) return json({error:"Authentication required"},401);
    const { results } = await env.DB.prepare("SELECT id,name,description,created_at FROM projects WHERE user_id=? ORDER BY created_at DESC LIMIT 100").bind(user.id).all();
    return json({projects:results});
  }
  if (path === "/api/projects" && method === "POST") {
    if (!user) return json({error:"Authentication required"},401);
    const data = await body(request);
    const name = typeof data?.name === "string" ? data.name.trim() : "";
    const description = typeof data?.description === "string" ? data.description.trim() : "";
    if (!name || name.length>80 || description.length>500 || Object.keys(data||{}).some(k=>!["name","description"].includes(k))) return json({error:"Invalid project details"},400);
    const id=crypto.randomUUID(), created_at=new Date().toISOString();
    await env.DB.prepare("INSERT INTO projects (id,user_id,name,description,created_at) VALUES (?,?,?,?,?)").bind(id,user.id,name,description,created_at).run();
    return json({project:{id,name,description,created_at}},201);
  }
  return json({error:"Not found"},404);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      try { return await api(request,env); }
      catch (error) {
        console.error("NexCloud request failed", error?.name || "Error");
        return json({error:"Internal server error"},500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};