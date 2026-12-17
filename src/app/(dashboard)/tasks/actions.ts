"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireWorkspace } from "@/lib/tenant/server";

const CreateTask = z.object({
  title: z.string().trim().min(1).max(200),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  due_on: z.iso.date().optional().or(z.literal("")),
});

export async function createTask(form: FormData) {
  const { workspace, user } = await requireWorkspace();
  const d = CreateTask.parse(Object.fromEntries(form));
  const supabase = await createClient();
  await supabase.from("tasks").insert({
    workspace_id: workspace.id,
    title: d.title,
    priority: d.priority,
    due_at: d.due_on ? new Date(`${d.due_on}T17:00:00Z`).toISOString() : null,
    assigned_user_id: user.id,
  });
  revalidatePath("/tasks");
}

export async function setTaskDone(taskId: string, done: boolean) {
  const { workspace } = await requireWorkspace();
  const supabase = await createClient();
  await supabase
    .from("tasks")
    .update({ status: done ? "done" : "open" })
    .eq("workspace_id", workspace.id)
    .eq("id", z.uuid().parse(taskId));
  revalidatePath("/tasks");
}
