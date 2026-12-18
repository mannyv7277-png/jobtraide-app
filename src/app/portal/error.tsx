"use client";

import { ErrorView } from "@/components/shared/error-view";

export default function PortalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorView error={error} reset={reset} title="This page couldn't load" />;
}
