import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { integrationsMode } from "@/lib/channels";
import { db, type FullWorkspace } from "@/lib/supervisor/store";
import type { Json } from "@/types/database";
import { decryptSecret, encryptSecret } from "./crypto";

/**
 * Spec 15.4: per-workspace Google Calendar over OAuth (REST, no SDK). The refresh token is stored
 * encrypted in workspaces.integrations.google_calendar. Availability subtracts Google busy times;
 * bookings and moves are mirrored as events. Mock mode uses internal appointments only.
 */
const SCOPES = ["https://www.googleapis.com/auth/calendar.events", "https://www.googleapis.com/auth/calendar.freebusy"];

export interface GoogleCalendarConfig {
  calendar_id?: string;
  refresh_token_encrypted?: string;
  connected_email?: string | null;
  connected_at?: string;
}

export function googleConfigured(): boolean {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REDIRECT_URI);
}

export function calendarConfig(ws: { integrations: Record<string, unknown> }): GoogleCalendarConfig {
  return (ws.integrations?.google_calendar ?? {}) as GoogleCalendarConfig;
}

export function calendarLive(ws: { integrations: Record<string, unknown> }): boolean {
  return integrationsMode() === "live" && googleConfigured() && !!calendarConfig(ws).refresh_token_encrypted;
}

// OAuth state: workspace + user, signed so the callback can't be forged.
function sign(v: string) {
  return createHmac("sha256", process.env.APP_ENCRYPTION_KEY ?? "dev-only")
    .update(v)
    .digest("base64url");
}
export function makeState(workspaceId: string, userId: string): string {
  const v = `${workspaceId}.${userId}.${Date.now()}`;
  return `${Buffer.from(v).toString("base64url")}.${sign(v)}`;
}
export function readState(state: string): { workspaceId: string; userId: string } | null {
  const [b64, mac] = state.split(".");
  if (!b64 || !mac) return null;
  const v = Buffer.from(b64, "base64url").toString();
  const expected = Buffer.from(sign(v));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  const [workspaceId, userId, ts] = v.split(".");
  if (!workspaceId || !userId || Date.now() - Number(ts) > 15 * 60_000) return null;
  return { workspaceId, userId };
}

export function authUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES.join(" "),
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, ...body }),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; id_token?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(`Google token error: ${json.error_description ?? json.error ?? res.status}`);
  return json;
}

/** OAuth callback: store the encrypted refresh token on the workspace. */
export async function connectCalendar(workspaceId: string, code: string) {
  const tok = await tokenRequest({ code, grant_type: "authorization_code", redirect_uri: process.env.GOOGLE_REDIRECT_URI! });
  if (!tok.refresh_token) throw new Error("Google didn't return a refresh token. Remove the app's access in your Google account and connect again.");
  let email: string | null = null;
  if (tok.id_token) {
    try {
      email = (JSON.parse(Buffer.from(tok.id_token.split(".")[1]!, "base64url").toString()) as { email?: string }).email ?? null;
    } catch {
      email = null;
    }
  }
  const { data: ws } = await db().from("workspaces").select("integrations").eq("id", workspaceId).single();
  const integrations = (ws?.integrations ?? {}) as Record<string, unknown>;
  const google_calendar: GoogleCalendarConfig = {
    ...calendarConfig({ integrations }),
    calendar_id: calendarConfig({ integrations }).calendar_id ?? "primary",
    refresh_token_encrypted: encryptSecret(tok.refresh_token),
    connected_email: email,
    connected_at: new Date().toISOString(),
  };
  await db()
    .from("workspaces")
    .update({ integrations: { ...integrations, google_calendar } as unknown as NonNullable<Json> })
    .eq("id", workspaceId);
}

async function accessToken(ws: { integrations: Record<string, unknown> }): Promise<string> {
  const enc = calendarConfig(ws).refresh_token_encrypted;
  if (!enc) throw new Error("Google Calendar is not connected");
  const tok = await tokenRequest({ refresh_token: decryptSecret(enc), grant_type: "refresh_token" });
  return tok.access_token!;
}

/** Busy intervals [start, end) in ms from Google, or [] when not connected / mock mode. */
export async function googleBusy(ws: FullWorkspace, from: Date, to: Date): Promise<[number, number][]> {
  if (!calendarLive(ws)) return [];
  const calendarId = calendarConfig(ws).calendar_id ?? "primary";
  const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken(ws)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ timeMin: from.toISOString(), timeMax: to.toISOString(), items: [{ id: calendarId }] }),
  });
  if (!res.ok) throw new Error(`Google freeBusy ${res.status}`);
  const json = (await res.json()) as { calendars?: Record<string, { busy?: { start: string; end: string }[] }> };
  return (json.calendars?.[calendarId]?.busy ?? []).map((b) => [Date.parse(b.start), Date.parse(b.end)]);
}

/** Create or move the Google event for an appointment (live mode with a connected calendar). */
export async function syncAppointment(ws: FullWorkspace, appointmentId: string): Promise<string | null> {
  if (!calendarLive(ws)) return null;
  const { data: a } = await db()
    .from("appointments")
    .select("id, title, starts_at, ends_at, google_event_id, status, contacts(full_name, phone, email, address_line1, city)")
    .eq("workspace_id", ws.id)
    .eq("id", appointmentId)
    .maybeSingle();
  if (!a) return null;
  const c = a.contacts as { full_name?: string; phone?: string; email?: string; address_line1?: string; city?: string } | null;
  const calendarId = encodeURIComponent(calendarConfig(ws).calendar_id ?? "primary");
  const event = {
    summary: a.title,
    description: [c?.full_name, c?.phone, c?.email].filter(Boolean).join("\n"),
    location: [c?.address_line1, c?.city].filter(Boolean).join(", ") || undefined,
    start: { dateTime: a.starts_at, timeZone: ws.timezone },
    end: { dateTime: a.ends_at, timeZone: ws.timezone },
  };
  const base = `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`;
  const res = await fetch(a.google_event_id ? `${base}/${encodeURIComponent(a.google_event_id)}` : base, {
    method: a.google_event_id ? "PATCH" : "POST",
    headers: { Authorization: `Bearer ${await accessToken(ws)}`, "Content-Type": "application/json" },
    body: JSON.stringify(event),
  });
  if (!res.ok) throw new Error(`Google event ${res.status}`);
  const json = (await res.json()) as { id: string };
  if (!a.google_event_id) await db().from("appointments").update({ google_event_id: json.id }).eq("id", a.id);
  return json.id;
}
