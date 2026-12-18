/**
 * Error monitoring (Phase 4). Every server error is logged as one JSON line (searchable in the host's
 * logs). When ERROR_WEBHOOK_URL is set, a short summary is also POSTed there: a Slack or Discord
 * incoming webhook, or any endpoint that accepts JSON. No request bodies, cookies or personal data
 * are sent; only the route, the error message and the digest that the user sees on the error page.
 */
export interface ErrorReport {
  message: string;
  digest?: string;
  path?: string;
  method?: string;
  routeType?: string;
  source: "server" | "client";
}

const recent = new Map<string, number>();

export async function reportError(r: ErrorReport): Promise<void> {
  const line = { level: "error", at: new Date().toISOString(), ...r, message: r.message.slice(0, 500) };
  console.error(JSON.stringify(line));
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  // At most one alert per distinct error per 10 minutes, per server instance.
  const key = `${r.path}|${r.message.slice(0, 120)}`;
  const now = Date.now();
  if ((recent.get(key) ?? 0) > now - 10 * 60_000) return;
  recent.set(key, now);
  if (recent.size > 500) recent.clear();
  const text = `[${process.env.NEXT_PUBLIC_PLATFORM_NAME || "app"}] ${r.source} error on ${r.method ?? ""} ${r.path ?? "?"}: ${line.message}${r.digest ? ` (digest ${r.digest})` : ""}`;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, content: text, ...line }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Monitoring must never break the request.
  }
}
