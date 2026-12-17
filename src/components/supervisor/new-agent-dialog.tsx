"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { api } from "@/lib/api/client";
import { AgentIdentityFields, type AgentForm } from "./agent-fields";

const EMPTY: AgentForm = {
  name: "",
  description: "",
  instructions: "",
  tone: "friendly_local",
  model_tier: "workspace_default",
  channels: { whatsapp: true, sms: true, email: true, voice: false },
};

/** "+ New agent": a custom agent that reports to the Supervisor like the built-in ones. */
export function NewAgentDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const router = useRouter();
  const [form, setForm] = useState<AgentForm>(EMPTY);
  const [busy, start] = useTransition();
  const create = () =>
    start(async () => {
      const r = await api("/api/agents", "POST", {
        ...form,
        description: form.description || null,
        instructions: form.instructions || null,
        handoff_condition: "Anything about money",
        max_unanswered_messages: 3,
        working_hours: { mode: "24_7" },
      });
      if (r) {
        toast.success(`${form.name} created`);
        setForm(EMPTY);
        onOpenChange(false);
        router.refresh();
      }
    });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="New agent" description="It follows the same rules and Supervisor checks as the built-in agents.">
        <div className="space-y-4">
          <AgentIdentityFields form={form} set={(p) => setForm((f) => ({ ...f, ...p }))} />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={create} disabled={busy || !form.name.trim()}>
            Create agent
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
