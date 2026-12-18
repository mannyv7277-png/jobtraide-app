import { STAFF, requireApi } from "@/lib/api/session";
import { buildMonthlyReport, currentMonth, reportToCsv } from "@/lib/reports";
import { createClient } from "@/lib/supabase/server";
import { term } from "@/lib/tenant/terminology";

export const runtime = "nodejs";

/** CSV export of the monthly report (spec /reports). Owner, admin and office only. */
export async function GET(req: Request) {
  const auth = await requireApi(STAFF);
  if (!auth.ok) return auth.response;
  const ws = auth.session.workspace!;
  const month = new URL(req.url).searchParams.get("month") ?? currentMonth(ws.timezone);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return Response.json({ ok: false, error: "month must look like 2026-12" }, { status: 400 });
  const supabase = await createClient();
  const report = await buildMonthlyReport(supabase, { id: ws.id, timezone: ws.timezone, divisions: ws.divisions }, month);
  const csv = reportToCsv(report, ws.currency, { site_visit: term(ws.terminology, "site_visit"), quote: term(ws.terminology, "quote") });
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${ws.slug}-report-${month}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
