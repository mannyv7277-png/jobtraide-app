/**
 * Tenant isolation check (spec 7.5). Creates two throwaway workspaces with one owner each,
 * fills a row into every tenant table for both, then acts as user A (role `authenticated`,
 * JWT sub = A) and asserts A cannot select, insert, update or delete any of B's rows.
 * Everything runs inside one transaction that is rolled back, so it is safe on any database.
 *
 * Usage: DATABASE_URL=postgres://... pnpm check:rls
 * Exit code 1 on any leak.
 */
import { Client } from "pg";
import { buildProvisioningCatalog } from "../src/lib/provisioning";

export const TENANT_TABLES = [
  "contacts",
  "enquiries",
  "pipeline_stages",
  "jobs",
  "job_assignments",
  "job_updates",
  "appointments",
  "tasks",
  "announcements",
  "quotes",
  "invoices",
  "payments",
  "wins",
  "subcontractors",
  "suppliers",
  "supplier_quotes",
  "threads",
  "messages",
  "call_logs",
  "agents",
  "supervisor_rules",
  "approvals",
  "supervisor_decisions",
  "agent_memory",
  "workflows",
  "automations",
  "workflow_runs",
  "workflow_run_steps",
  "activity_logs",
  "notifications",
  "field_team_members",
  "integration_connections",
  "weather_snapshots",
  "ai_usage",
  "workspace_invites",
  "workspace_members",
  "reviews",
] as const;

async function fixture(db: Client, slug: string) {
  const one = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0]?.id as string;
  const user = await one(`insert into auth.users (id, email, raw_user_meta_data) values (gen_random_uuid(), $1, '{"full_name":"RLS ${slug}"}') returning id`, [
    `${slug}@rls.test`,
  ]);
  const ws = await one(`insert into workspaces (slug, name) values ($1, $2) returning id`, [slug, `RLS ${slug}`]);
  await db.query(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [ws, user]);
  await db.query(`select provision_workspace($1, $2::jsonb)`, [ws, JSON.stringify(buildProvisioningCatalog("roofing"))]);

  const agent = await one(`select id from agents where workspace_id = $1 limit 1`, [ws]);
  const automation = await one(`select id from automations where workspace_id = $1 limit 1`, [ws]);
  const contact = await one(`insert into contacts (workspace_id, full_name) values ($1, 'C') returning id`, [ws]);
  await one(`insert into enquiries (workspace_id, contact_id) values ($1, $2) returning id`, [ws, contact]); // enquiries fixture
  const field = await one(`insert into field_team_members (workspace_id, full_name) values ($1, 'F') returning id`, [ws]);
  const job = await one(`insert into jobs (workspace_id, contact_id, title) values ($1, $2, 'J') returning id`, [ws, contact]);
  await db.query(`insert into job_assignments (workspace_id, job_id, field_member_id, work_date) values ($1, $2, $3, current_date)`, [ws, job, field]);
  await db.query(`insert into job_updates (workspace_id, job_id, notes) values ($1, $2, 'n')`, [ws, job]);
  await db.query(`insert into appointments (workspace_id, contact_id, title, starts_at, ends_at) values ($1, $2, 'A', now(), now() + interval '1 hour')`, [
    ws,
    contact,
  ]);
  await db.query(`insert into tasks (workspace_id, title) values ($1, 'T')`, [ws]);
  await db.query(`insert into announcements (workspace_id, title, body) values ($1, 'A', 'B')`, [ws]);
  const quote = await one(`insert into quotes (workspace_id, number, contact_id) values ($1, 'Q-1', $2) returning id`, [ws, contact]);
  const invoice = await one(`insert into invoices (workspace_id, number, contact_id, amount_cents) values ($1, 'INV-1', $2, 100) returning id`, [ws, contact]);
  await db.query(`insert into payments (workspace_id, invoice_id, amount_cents) values ($1, $2, 100)`, [ws, invoice]);
  await db.query(`insert into wins (workspace_id, value_cents) values ($1, 100)`, [ws]);
  await db.query(`insert into subcontractors (workspace_id, company_name) values ($1, 'S')`, [ws]);
  const supplier = await one(`insert into suppliers (workspace_id, name) values ($1, 'S') returning id`, [ws]);
  await db.query(`insert into supplier_quotes (workspace_id, supplier_id) values ($1, $2)`, [ws, supplier]);
  const thread = await one(`insert into threads (workspace_id, contact_id, channel) values ($1, $2, 'sms') returning id`, [ws, contact]);
  await db.query(`insert into messages (workspace_id, thread_id, direction, channel) values ($1, $2, 'inbound', 'sms')`, [ws, thread]);
  await db.query(`insert into call_logs (workspace_id, from_number, to_number) values ($1, '+1', '+2')`, [ws]);
  await db.query(`insert into approvals (workspace_id, title, action_payload, quote_id) values ($1, 'A', '{}', $2)`, [ws, quote]);
  await db.query(`insert into supervisor_decisions (workspace_id, kind, title) values ($1, 'routed', 'D')`, [ws]);
  await db.query(`insert into agent_memory (workspace_id, agent_id, content) values ($1, $2, 'm')`, [ws, agent]);
  const wf = await one(`insert into workflows (workspace_id, name, trigger_type) values ($1, 'W', 'manual') returning id`, [ws]);
  const run = await one(`insert into workflow_runs (workspace_id, workflow_id, automation_id) values ($1, $2, $3) returning id`, [ws, wf, automation]);
  await db.query(`insert into workflow_run_steps (workspace_id, run_id, node_id, node_type) values ($1, $2, 'n1', 'trigger')`, [ws, run]);
  await db.query(`insert into activity_logs (workspace_id, actor_type, action, summary) values ($1, 'system', 'x', 'y')`, [ws]);
  await db.query(`insert into notifications (workspace_id, title) values ($1, 'N')`, [ws]);
  await db.query(`insert into integration_connections (workspace_id, provider) values ($1, 'twilio')`, [ws]);
  await db.query(`insert into weather_snapshots (workspace_id, forecast_date) values ($1, current_date)`, [ws]);
  await db.query(`insert into ai_usage (workspace_id, model) values ($1, 'm')`, [ws]);
  await db.query(`insert into reviews (workspace_id, contact_id, rating, body) values ($1, $2, 5, 'Great')`, [ws, contact]);
  await db.query(`insert into workspace_invites (workspace_id, email, token, expires_at) values ($1, 'x@y.z', $2, now() + interval '1 day')`, [
    ws,
    `tok-${slug}`,
  ]);
  return { user, ws };
}

async function asUser(db: Client, userId: string) {
  await db.query(`set local role authenticated`);
  await db.query(`select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [
    JSON.stringify({ sub: userId, role: "authenticated" }),
    userId,
  ]);
}

async function asSuperuser(db: Client) {
  await db.query(`reset role`);
  await db.query(`select set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true)`);
}

export async function checkRls(connectionString: string): Promise<string[]> {
  const db = new Client({ connectionString });
  await db.connect();
  const failures: string[] = [];
  try {
    await db.query("begin");
    const suffix = Math.random().toString(36).slice(2, 8);
    const A = await fixture(db, `rls-a-${suffix}`);
    const B = await fixture(db, `rls-b-${suffix}`);

    for (const table of TENANT_TABLES) {
      // B's row as JSON, read with superuser rights, used for the insert attempt
      await asSuperuser(db);
      const bRow = (await db.query(`select to_jsonb(t) as j from ${table} t where workspace_id = $1 limit 1`, [B.ws])).rows[0]?.j;
      if (!bRow) {
        failures.push(`${table}: fixture missing for workspace B`);
        continue;
      }
      delete bRow.id;
      // RLS WITH CHECK runs before unique/FK checks, so a copied row is a fair insert attempt.

      await asUser(db, A.user);
      const ownCount = Number((await db.query(`select count(*) from ${table} where workspace_id = $1`, [A.ws])).rows[0].count);
      if (ownCount === 0) failures.push(`${table}: user A cannot read their own workspace rows`);

      const leak = Number((await db.query(`select count(*) from ${table} where workspace_id = $1`, [B.ws])).rows[0].count);
      if (leak > 0) failures.push(`${table}: user A can SELECT ${leak} row(s) of workspace B`);

      for (const [op, sql] of [
        ["UPDATE", `update ${table} set workspace_id = workspace_id where workspace_id = $1`],
        ["DELETE", `delete from ${table} where workspace_id = $1`],
      ] as const) {
        await db.query("savepoint op");
        try {
          const r = await db.query(sql, [B.ws]);
          if ((r.rowCount ?? 0) > 0) failures.push(`${table}: user A can ${op} workspace B rows`);
        } catch (e) {
          // Any error other than a permission error means the row was visible to the statement.
          failures.push(`${table}: user A's ${op} reached workspace B rows (${(e as { code?: string }).code})`);
        }
        await db.query("rollback to savepoint op");
      }

      await db.query("savepoint ins");
      try {
        await db.query(`insert into ${table} select * from jsonb_populate_record(null::${table}, $1::jsonb || jsonb_build_object('id', gen_random_uuid()))`, [
          JSON.stringify(bRow),
        ]);
        failures.push(`${table}: user A can INSERT into workspace B`);
      } catch (e) {
        const code = (e as { code?: string }).code;
        if (code !== "42501") failures.push(`${table}: insert into B failed with unexpected error ${code}: ${(e as Error).message}`);
      }
      await db.query("rollback to savepoint ins");
    }

    // Workspaces + profiles
    await asUser(db, A.user);
    const wsLeak = Number((await db.query(`select count(*) from workspaces where id = $1`, [B.ws])).rows[0].count);
    if (wsLeak) failures.push("workspaces: user A can read workspace B");
    const wsUpd = await db.query(`update workspaces set name = 'pwned' where id = $1`, [B.ws]);
    if (wsUpd.rowCount) failures.push("workspaces: user A can update workspace B");
    const profLeak = Number((await db.query(`select count(*) from profiles where id = $1`, [B.user])).rows[0].count);
    if (profLeak) failures.push("profiles: user A can read user B's profile");
    await db.query("savepoint promote");
    try {
      const r = await db.query(`update profiles set is_platform_admin = true where id = $1`, [A.user]);
      if (r.rowCount) failures.push("profiles: user can promote themselves to platform admin");
    } catch {
      /* expected: RLS with-check violation */
    }
    await db.query("rollback to savepoint promote");
  } finally {
    await db.query("rollback").catch(() => {});
    await db.end();
  }
  return failures;
}

// CLI entry
if (process.argv[1] && /check-rls\.ts$/.test(process.argv[1])) {
  const url = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  checkRls(url).then((failures) => {
    if (failures.length) {
      console.error(`RLS isolation check FAILED (${failures.length}):`);
      for (const f of failures) console.error(`  ✗ ${f}`);
      process.exit(1);
    }
    console.log(`RLS isolation check passed: ${TENANT_TABLES.length} tenant tables + workspaces + profiles.`);
  });
}
