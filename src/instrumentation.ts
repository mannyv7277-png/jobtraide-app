import type { Instrumentation } from "next";

export async function register() {}

/** Next.js calls this for every uncaught server error (RSC, route handlers, server actions, middleware). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const { reportError } = await import("@/lib/monitoring/report");
  const e = err as Error & { digest?: string };
  await reportError({
    source: "server",
    message: e?.message ?? String(err),
    digest: e?.digest,
    path: request.path.split("?")[0],
    method: request.method,
    routeType: context.routeType,
  });
};
