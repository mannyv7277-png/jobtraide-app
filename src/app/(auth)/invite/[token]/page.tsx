import { createAdminClient } from "@/lib/supabase/admin";
import { resolveBranding } from "@/lib/tenant/branding";
import type { Branding } from "@/lib/tenant/types";
import { BrandMark } from "@/components/shell/brand-mark";
import { InviteForm } from "./invite-form";

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();
  const { data: invite } = await admin
    .from("workspace_invites")
    .select("email, role, expires_at, accepted_at, workspaces(name, branding)")
    .eq("token", token)
    .maybeSingle();
  const ws = invite?.workspaces as unknown as { name: string; branding: Branding } | null;
  const valid = invite && !invite.accepted_at && new Date(invite.expires_at) > new Date();
  const b = resolveBranding({ app_name: ws?.name, ...(ws?.branding ?? {}) });

  return (
    <main className="flex min-h-screen items-center justify-center p-6" style={{}}>
      <div className="card w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <BrandMark branding={b} size={40} />
          <p className="text-lg font-semibold">{b.app_name}</p>
        </div>
        {valid ? (
          <>
            <h1 className="text-xl font-semibold">Join {ws?.name}</h1>
            <p className="mb-6 mt-1 text-sm text-ink-muted">
              You were invited as <strong>{invite.role}</strong> with {invite.email}.
            </p>
            <InviteForm token={token} />
          </>
        ) : (
          <p className="text-sm text-ink-muted">This invite has expired or was already used. Ask your admin for a new one.</p>
        )}
      </div>
    </main>
  );
}
