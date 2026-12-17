"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type AuthState = { error?: string; message?: string } | undefined;

const safeNext = (v: FormDataEntryValue | null) => {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : "/overview";
};

const PasswordSchema = z.object({ email: z.email(), password: z.string().min(6) });

export async function signInWithPassword(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = PasswordSchema.safeParse({ email: form.get("email"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter a valid email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: "That email and password didn't match." };
  redirect(safeNext(form.get("next")));
}

export async function signInWithMagicLink(_: AuthState, form: FormData): Promise<AuthState> {
  const email = z.email().safeParse(form.get("email"));
  if (!email.success) return { error: "Enter a valid email." };
  const h = await headers();
  const origin = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: email.data,
    options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(safeNext(form.get("next")))}` },
  });
  if (error) return { error: "We couldn't send a sign-in link to that email." };
  return { message: "Check your email for a sign-in link." };
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

const AcceptSchema = z.object({ token: z.string().min(10), full_name: z.string().min(1).max(120), password: z.string().min(8) });

/**
 * Accept an invite: create (or reuse) the auth user for the invited email, add membership,
 * mark the invite accepted, then sign in. Uses the service role because the invitee has no
 * session yet; the token is the authorization.
 */
export async function acceptInvite(_: AuthState, form: FormData): Promise<AuthState> {
  const parsed = AcceptSchema.safeParse({ token: form.get("token"), full_name: form.get("full_name"), password: form.get("password") });
  if (!parsed.success) return { error: "Enter your name and a password of at least 8 characters." };
  const admin = createAdminClient();
  const { data: invite } = await admin
    .from("workspace_invites")
    .select("id, workspace_id, email, role, expires_at, accepted_at")
    .eq("token", parsed.data.token)
    .maybeSingle();
  if (!invite || invite.accepted_at || new Date(invite.expires_at) < new Date()) return { error: "This invite is no longer valid." };

  let userId: string | null = null;
  const created = await admin.auth.admin.createUser({
    email: invite.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: { full_name: parsed.data.full_name },
  });
  if (created.data.user) userId = created.data.user.id;
  else {
    // Existing account: they must sign in with their own password to accept.
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email: invite.email, password: parsed.data.password });
    if (error || !data.user) return { error: "You already have an account. Enter your existing password to accept." };
    userId = data.user.id;
  }

  const { count } = await admin.from("workspace_members").select("id", { count: "exact", head: true }).eq("workspace_id", invite.workspace_id);
  const { data: ws } = await admin.from("workspaces").select("seat_limit").eq("id", invite.workspace_id).single();
  if (ws && (count ?? 0) >= ws.seat_limit) return { error: "This workspace has no free seats. Ask the owner to add seats." };

  await admin
    .from("workspace_members")
    .upsert(
      { workspace_id: invite.workspace_id, user_id: userId, role: invite.role, display_name: parsed.data.full_name },
      { onConflict: "workspace_id,user_id" },
    );
  await admin.from("workspace_invites").update({ accepted_at: new Date().toISOString() }).eq("id", invite.id);

  const supabase = await createClient();
  await supabase.auth.signInWithPassword({ email: invite.email, password: parsed.data.password });
  redirect("/overview");
}
