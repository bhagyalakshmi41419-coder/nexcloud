export function resolveAppOrigin(env = process.env) {
  const origin = env.APP_ORIGIN || env.RENDER_EXTERNAL_URL;
  if (!origin) {
    throw new Error("APP_ORIGIN or RENDER_EXTERNAL_URL is required in production");
  }

  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    throw new Error("Application origin must be a valid HTTPS origin");
  }

  if (parsed.protocol !== "https:" || parsed.origin !== origin) {
    throw new Error("Application origin must be an exact HTTPS origin without a trailing slash");
  }

  return origin;
}
