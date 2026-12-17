"use client";
import { toast } from "sonner";

/** Call a JSON API route ({ ok, data } | { ok: false, error }); errors are shown as a toast. */
export async function api<T = unknown>(url: string, method: "POST" | "PATCH", body?: unknown, opts: { quiet?: boolean } = {}): Promise<T | null> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = (await res.json().catch(() => ({ ok: false, error: res.statusText }))) as { ok: boolean; data?: T; error?: string };
    if (!json.ok) {
      if (!opts.quiet) toast.error(json.error ?? "Something went wrong");
      return null;
    }
    return (json.data ?? null) as T;
  } catch (e) {
    if (!opts.quiet) toast.error(e instanceof Error ? e.message : "Network error");
    return null;
  }
}
