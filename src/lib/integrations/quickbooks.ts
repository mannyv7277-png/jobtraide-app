import "server-only";
import { randomUUID } from "node:crypto";
import { integrationsMode } from "@/lib/channels";
import { db } from "@/lib/supervisor/store";
import type { Json } from "@/types/database";
import { decryptSecret, encryptSecret } from "./crypto";

/**
 * Phase 4: QuickBooks Online sync (REST, no SDK). One QBO company per workspace, connected over
 * OAuth; the rotating refresh token is stored encrypted in workspaces.integrations.quickbooks.
 * Invoices are pushed when sent (and on "Sync now"); payments are pushed when recorded and linked to
 * their QBO invoice. QBO ids are kept in invoices.external_ids.{qbo_invoice_id, qbo_payment_ids}.
 * Mock mode: "Connect (demo)" marks the workspace connected and sync writes mock ids, so the flow
 * can be shown without an Intuit developer account.
 */
const AUTH_URL = "https://appcenter.intuit.com/connect/oauth2";
const TOKEN_URL = "https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer";
const SCOPE = "com.intuit.quickbooks.accounting";
const MINOR = "75";

export interface QuickBooksConfig {
  realm_id?: string;
  refresh_token_encrypted?: string;
  /** QBO Item used for invoice lines (defaults to "1", the built-in Services item). */
  item_id?: string;
  mock?: boolean;
  connected_at?: string;
  last_sync_at?: string;
  last_error?: string | null;
}

export function qboConfigured(): boolean {
  return !!(process.env.QBO_CLIENT_ID && process.env.QBO_CLIENT_SECRET && process.env.QBO_REDIRECT_URI);
}

function apiBase() {
  return process.env.QBO_ENVIRONMENT === "production" ? "https://quickbooks.api.intuit.com" : "https://sandbox-quickbooks.api.intuit.com";
}

export function qboConfig(ws: { integrations: Record<string, unknown> | null }): QuickBooksConfig {
  return ((ws.integrations ?? {}) as Record<string, unknown>).quickbooks as QuickBooksConfig ?? {};
}

export function qboConnected(cfg: QuickBooksConfig): "live" | "mock" | null {
  if (cfg.mock && integrationsMode() !== "live") return "mock";
  if (cfg.realm_id && cfg.refresh_token_encrypted && integrationsMode() === "live" && qboConfigured()) return "live";
  return null;
}

export function qboAuthUrl(state: string): string {
  const p = new URLSearchParams({
    client_id: process.env.QBO_CLIENT_ID!,
    redirect_uri: process.env.QBO_REDIRECT_URI!,
    response_type: "code",
    scope: SCOPE,
    state,
  });
  return `${AUTH_URL}?${p}`;
}

async function loadIntegrations(workspaceId: string) {
  const { data } = await db().from("workspaces").select("integrations").eq("id", workspaceId).single();
  return (data?.integrations ?? {}) as Record<string, unknown>;
}

async function saveConfig(workspaceId: string, patch: Partial<QuickBooksConfig> | null) {
  const integrations = await loadIntegrations(workspaceId);
  const next = { ...integrations } as Record<string, unknown>;
  if (patch === null) delete next.quickbooks;
  else next.quickbooks = { ...((integrations.quickbooks ?? {}) as QuickBooksConfig), ...patch };
  await db()
    .from("workspaces")
    .update({ integrations: next as NonNullable<Json> })
    .eq("id", workspaceId);
}

async function tokenRequest(body: Record<string, string>) {
  const basic = Buffer.from(`${process.env.QBO_CLIENT_ID}:${process.env.QBO_CLIENT_SECRET}`).toString("base64");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${basic}`, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  });
  const json = (await res.json()) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(`QuickBooks token error: ${json.error_description ?? json.error ?? res.status}`);
  return json;
}

/** OAuth callback: store the company (realm) and the encrypted refresh token. */
export async function connectQuickBooks(workspaceId: string, code: string, realmId: string) {
  const tok = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: process.env.QBO_REDIRECT_URI! });
  await saveConfig(workspaceId, {
    realm_id: realmId,
    refresh_token_encrypted: encryptSecret(tok.refresh_token!),
    mock: false,
    connected_at: new Date().toISOString(),
    last_error: null,
  });
}

export async function connectQuickBooksDemo(workspaceId: string) {
  await saveConfig(workspaceId, { mock: true, realm_id: "demo-company", connected_at: new Date().toISOString(), last_error: null });
}

export async function disconnectQuickBooks(workspaceId: string) {
  await saveConfig(workspaceId, null);
}

/** Intuit rotates refresh tokens: store the new one every time. */
async function accessToken(workspaceId: string, cfg: QuickBooksConfig): Promise<string> {
  const tok = await tokenRequest({ grant_type: "refresh_token", refresh_token: decryptSecret(cfg.refresh_token_encrypted!) });
  if (tok.refresh_token) await saveConfig(workspaceId, { refresh_token_encrypted: encryptSecret(tok.refresh_token) });
  return tok.access_token!;
}

async function qbo<T>(token: string, realm: string, path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${apiBase()}/v3/company/${encodeURIComponent(realm)}/${path}${sep}minorversion=${MINOR}`, {
    method: init?.method ?? "GET",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json" },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) throw new Error(`QuickBooks ${path.split("?")[0]} ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as T;
}

const qboEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function findOrCreateCustomer(token: string, realm: string, contact: { full_name: string; email: string | null; phone: string | null }) {
  const name = contact.full_name.slice(0, 100) || "Customer";
  const q = await qbo<{ QueryResponse: { Customer?: { Id: string }[] } }>(
    token,
    realm,
    `query?query=${encodeURIComponent(`select Id from Customer where DisplayName = '${qboEscape(name)}'`)}`,
  );
  const found = q.QueryResponse.Customer?.[0];
  if (found) return found.Id;
  const created = await qbo<{ Customer: { Id: string } }>(token, realm, "customer", {
    method: "POST",
    body: {
      DisplayName: name,
      PrimaryEmailAddr: contact.email ? { Address: contact.email } : undefined,
      PrimaryPhone: contact.phone ? { FreeFormNumber: contact.phone } : undefined,
    },
  });
  return created.Customer.Id;
}

type InvoiceRow = {
  id: string;
  number: string;
  amount_cents: number;
  due_on: string | null;
  stage_label: string | null;
  external_ids: Json;
  contacts: { full_name: string; email: string | null; phone: string | null } | null;
};

async function loadInvoice(workspaceId: string, invoiceId: string) {
  const { data } = await db()
    .from("invoices")
    .select("id, number, amount_cents, due_on, stage_label, external_ids, contacts(full_name, email, phone)")
    .eq("workspace_id", workspaceId)
    .eq("id", invoiceId)
    .maybeSingle();
  return data as unknown as InvoiceRow | null;
}

async function setExternalIds(invoiceId: string, current: Json, patch: Record<string, unknown>) {
  const external_ids = { ...((current ?? {}) as Record<string, unknown>), ...patch };
  await db()
    .from("invoices")
    .update({ external_ids: external_ids as NonNullable<Json> })
    .eq("id", invoiceId);
  return external_ids;
}

/** Push one invoice to QuickBooks (once). Returns the QBO invoice id, or null when not connected. */
export async function syncInvoiceToQuickBooks(workspaceId: string, invoiceId: string, token?: string): Promise<string | null> {
  const integrations = await loadIntegrations(workspaceId);
  const cfg = qboConfig({ integrations });
  const mode = qboConnected(cfg);
  if (!mode) return null;
  const inv = await loadInvoice(workspaceId, invoiceId);
  if (!inv) return null;
  const existing = (inv.external_ids as Record<string, unknown> | null)?.qbo_invoice_id as string | undefined;
  if (existing) return existing;

  let qboId: string;
  if (mode === "mock") {
    qboId = `mock-qbo-inv-${randomUUID().slice(0, 8)}`;
  } else {
    const t = token ?? (await accessToken(workspaceId, cfg));
    const customerId = await findOrCreateCustomer(t, cfg.realm_id!, inv.contacts ?? { full_name: "Customer", email: null, phone: null });
    const created = await qbo<{ Invoice: { Id: string } }>(t, cfg.realm_id!, "invoice", {
      method: "POST",
      body: {
        DocNumber: inv.number.slice(0, 21),
        CustomerRef: { value: customerId },
        DueDate: inv.due_on ?? undefined,
        Line: [
          {
            DetailType: "SalesItemLineDetail",
            Amount: inv.amount_cents / 100,
            Description: inv.stage_label ?? `Invoice ${inv.number}`,
            SalesItemLineDetail: { ItemRef: { value: cfg.item_id ?? "1" } },
          },
        ],
      },
    });
    qboId = created.Invoice.Id;
  }
  await setExternalIds(inv.id, inv.external_ids, { qbo_invoice_id: qboId });
  return qboId;
}

/** Push one recorded payment, linked to its QBO invoice. Returns the QBO payment id or null. */
export async function syncPaymentToQuickBooks(workspaceId: string, paymentId: string): Promise<string | null> {
  const integrations = await loadIntegrations(workspaceId);
  const cfg = qboConfig({ integrations });
  const mode = qboConnected(cfg);
  if (!mode) return null;
  const { data: p } = await db().from("payments").select("id, invoice_id, amount_cents, received_at").eq("workspace_id", workspaceId).eq("id", paymentId).maybeSingle();
  if (!p) return null;
  const token = mode === "live" ? await accessToken(workspaceId, cfg) : undefined;
  const qboInvoiceId = await syncInvoiceToQuickBooks(workspaceId, p.invoice_id, token);
  if (!qboInvoiceId) return null;
  const inv = await loadInvoice(workspaceId, p.invoice_id);
  const ext = (inv?.external_ids ?? {}) as Record<string, unknown>;
  const synced = (ext.qbo_payment_ids ?? {}) as Record<string, string>;
  if (synced[p.id]) return synced[p.id]!;

  let qboPaymentId: string;
  if (mode === "mock") {
    qboPaymentId = `mock-qbo-pay-${randomUUID().slice(0, 8)}`;
  } else {
    const customerId = await findOrCreateCustomer(token!, cfg.realm_id!, inv?.contacts ?? { full_name: "Customer", email: null, phone: null });
    const created = await qbo<{ Payment: { Id: string } }>(token!, cfg.realm_id!, "payment", {
      method: "POST",
      body: {
        CustomerRef: { value: customerId },
        TotalAmt: p.amount_cents / 100,
        TxnDate: p.received_at.slice(0, 10),
        Line: [{ Amount: p.amount_cents / 100, LinkedTxn: [{ TxnId: qboInvoiceId, TxnType: "Invoice" }] }],
      },
    });
    qboPaymentId = created.Payment.Id;
  }
  await setExternalIds(p.invoice_id, inv?.external_ids ?? {}, { qbo_payment_ids: { ...synced, [p.id]: qboPaymentId } });
  await saveConfig(workspaceId, { last_sync_at: new Date().toISOString(), last_error: null });
  return qboPaymentId;
}

/** "Sync now": every sent or paid invoice without a QBO id, then their payments. */
export async function syncAllToQuickBooks(workspaceId: string): Promise<{ invoices: number; payments: number; error?: string }> {
  const cfg = qboConfig({ integrations: await loadIntegrations(workspaceId) });
  if (!qboConnected(cfg)) return { invoices: 0, payments: 0, error: "QuickBooks is not connected" };
  let invoices = 0;
  let payments = 0;
  try {
    const { data: invs } = await db()
      .from("invoices")
      .select("id, external_ids")
      .eq("workspace_id", workspaceId)
      .neq("status", "draft")
      .neq("status", "void")
      .limit(500);
    for (const inv of invs ?? []) {
      if (!(inv.external_ids as Record<string, unknown> | null)?.qbo_invoice_id) {
        if (await syncInvoiceToQuickBooks(workspaceId, inv.id)) invoices++;
      }
    }
    const { data: pays } = await db().from("payments").select("id, invoice_id").eq("workspace_id", workspaceId).limit(1000);
    for (const p of pays ?? []) {
      const before = (invs?.find((i) => i.id === p.invoice_id)?.external_ids as Record<string, unknown> | null)?.qbo_payment_ids as
        | Record<string, string>
        | undefined;
      if (before?.[p.id]) continue;
      if (await syncPaymentToQuickBooks(workspaceId, p.id)) payments++;
    }
    await saveConfig(workspaceId, { last_sync_at: new Date().toISOString(), last_error: null });
    return { invoices, payments };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await saveConfig(workspaceId, { last_error: error.slice(0, 300) });
    return { invoices, payments, error };
  }
}
