import type { ChannelAdapter, WorkspaceChannelConfig } from "./types";

/** Outbound email via Resend's REST API, from the tenant's verified sender. */
export function resendEmailAdapter(cfg: WorkspaceChannelConfig): ChannelAdapter {
  return {
    channel: "email",
    async send(msg) {
      const key = process.env.RESEND_API_KEY;
      if (!key) throw new Error("Email is not configured (RESEND_API_KEY)");
      const address = cfg.email?.from_address ?? process.env.RESEND_DEFAULT_FROM;
      if (!address) throw new Error("No sender address is set for this workspace");
      const from = cfg.email?.from_name ? `${cfg.email.from_name} <${address}>` : address;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [msg.to],
          subject: msg.subject ?? "Message",
          text: msg.body,
          reply_to: cfg.email?.reply_to,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok || !json.id) throw new Error(`Resend error ${res.status}: ${json.message ?? res.statusText}`);
      return { providerMessageId: json.id, status: "sent" };
    },
  };
}
