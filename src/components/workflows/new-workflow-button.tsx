"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api/client";

export function NewWorkflowButton({ disabled }: { disabled?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={disabled || pending}
      onClick={() =>
        start(async () => {
          const res = await api<{ id: string }>("/api/workflows", "POST", { name: "New workflow" });
          if (res) router.push(`/workflows/${res.id}`);
        })
      }
    >
      <Plus /> New workflow
    </Button>
  );
}
