import { randomUUID } from "node:crypto";
export function redactError(value, env = process.env) {
  let text = String(value);
  for (const [key, secret] of Object.entries(env)) {
    if (
      secret &&
      secret.length >= 8 &&
      /PASSWORD|SECRET|TOKEN|KEY|DATABASE_URL|CLOUDINARY_URL|DSN/.test(key)
    )
      text = text.replaceAll(secret, "[oculto]");
  }
  return text.replace(/postgres(?:ql)?:\/\/[^\s]+/g, "[conexión oculta]");
}
export async function captureError(
  err,
  { env = process.env, request = fetch, logger = console.error } = {},
) {
  const stack = redactError(err?.stack || String(err), env);
  logger(stack);
  if (!env.SENTRY_DSN) return;
  try {
    const dsn = new URL(env.SENTRY_DSN),
      parts = dsn.pathname.split("/").filter(Boolean),
      project = parts.pop();
    if (dsn.protocol !== "https:" || !dsn.username || !/^\d+$/.test(project))
      return;
    const endpoint = new URL(
      "/" + [...parts, "api", project, "envelope", ""].join("/"),
      dsn.origin,
    );
    const event_id = randomUUID().replaceAll("-", "");
    const event = {
      event_id,
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV || "development",
      exception: {
        values: [
          {
            type: err?.name || "Error",
            value: redactError(err?.message || String(err), env),
          },
        ],
      },
      extra: { stack },
    };
    const body =
      [
        JSON.stringify({
          event_id,
          dsn: env.SENTRY_DSN,
          sent_at: new Date().toISOString(),
        }),
        JSON.stringify({ type: "event" }),
        JSON.stringify(event),
      ].join("\n") + "\n";
    const response = await request(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope" },
      body,
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) logger("No se pudo enviar el reporte de error a Sentry");
  } catch {
    logger("No se pudo enviar el reporte de error a Sentry");
  }
}
