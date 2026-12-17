"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_WORKSPACE_COOKIE } from "@/lib/tenant/server";

/** Switch active workspace. Membership is re-validated by RLS when reading it back. */
export async function switchWorkspace(workspaceId: string) {
  const id = z.uuid().parse(workspaceId);
  const supabase = await createClient();
  const { data } = await supabase.from("workspaces").select("id").eq("id", id).maybeSingle();
  if (!data) throw new Error("Not a member of that workspace");
  (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, id, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}

export async function markNotificationsRead(workspaceId: string) {
  const id = z.uuid().parse(workspaceId);
  const supabase = await createClient();
  await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("workspace_id", id).is("read_at", null);
  revalidatePath("/", "layout");
}
