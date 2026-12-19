/**
 * Demo seed (spec section 19). Creates:
 *  - platform admin admin@example.com
 *  - "Summit Ridge Builders" (general contracting, autopilot, 13 seats used)
 *  - "Desert Bloom Landscaping" (landscaping, ask before sending, different branding)
 *
 * Usage:
 *   DATABASE_URL=postgres://... [SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...] pnpm seed
 *
 * With SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, users are created through the Supabase Auth
 * admin API (so they can log in). Without them, users are inserted straight into auth.users
 * (plain-Postgres test mode, see supabase/local/auth_stub.sql).
 *
 * Re-running is safe: demo workspaces (by slug) and demo users (@example.com) are replaced.
 */
import { createClient } from "@supabase/supabase-js";
import { fromZonedTime } from "date-fns-tz";
import { Client } from "pg";
import { buildProvisioningCatalog } from "../src/lib/provisioning";
import { getTradePreset } from "../src/config/trade-presets";

const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
/** Local demo password for every seeded user. Override with SEED_PASSWORD. */
const PASSWORD = process.env.SEED_PASSWORD ?? "demo-password-123";

// ---------------------------------------------------------------------------
// Deterministic randomness so every seed looks the same
let rngState = 42;
function rand(): number {
  rngState = (rngState * 1664525 + 1013904223) % 4294967296;
  return rngState / 4294967296;
}
const randInt = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;

const FIRST = [
  "Imran",
  "Fiona",
  "Daniel",
  "Chloe",
  "Peter",
  "Owen",
  "Priya",
  "Marcus",
  "Elena",
  "Tyler",
  "Grace",
  "Hector",
  "Nina",
  "Ryan",
  "Sofia",
  "Caleb",
  "Maya",
  "Luis",
  "Hannah",
  "Derek",
  "Aisha",
  "Brandon",
  "Olivia",
  "Victor",
  "Jasmine",
  "Kevin",
  "Rosa",
  "Trevor",
  "Megan",
  "Andre",
];
const LAST = [
  "Shah",
  "Grant",
  "Okafor",
  "Bennett",
  "Walsh",
  "Price",
  "Nair",
  "Johnson",
  "Ramirez",
  "Nguyen",
  "Fisher",
  "Castillo",
  "Patel",
  "Brooks",
  "Delgado",
  "Kim",
  "Lopez",
  "Carter",
  "Hughes",
  "Morales",
  "Reed",
  "Foster",
  "Tran",
  "Sullivan",
  "Ortiz",
  "Coleman",
  "Bishop",
  "Chavez",
  "Lee",
  "Harper",
];
const SOURCES = ["website", "meta_ads", "google_lsa", "missed_call", "referral", "whatsapp", "website", "meta_ads"];
const CHANNEL_FOR_SOURCE: Record<string, string> = {
  website: "email",
  meta_ads: "meta",
  google_lsa: "google",
  missed_call: "sms",
  referral: "sms",
  whatsapp: "whatsapp",
};

const DAY = 86_400_000;
const now = new Date();
const daysAgo = (d: number, hour = 10) => {
  const t = new Date(now.getTime() - d * DAY);
  t.setUTCHours(hour + 8, randInt(0, 59), 0, 0); // roughly business hours Pacific
  return t;
};
const isoDate = (d: Date) => d.toISOString().slice(0, 10);
/** Workspace-local calendar date (America/* zones are all behind UTC). */
function localDate(tz: string, offsetDays = 0): string {
  const d = new Date(now.getTime() + offsetDays * DAY);
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

// ---------------------------------------------------------------------------
type Db = Client;

async function createUser(db: Db, email: string, fullName: string): Promise<string> {
  if (SUPABASE_URL && SERVICE_KEY) {
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    if (error) throw new Error(`createUser ${email}: ${error.message}`);
    return data.user.id;
  }
  const { rows } = await db.query(`insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('full_name', $2::text)) returning id`, [
    email,
    fullName,
  ]);
  return rows[0].id;
}

async function deleteDemoData(db: Db) {
  await db.query(`delete from workspaces where slug in ('summit-ridge','desert-bloom')`);
  if (SUPABASE_URL && SERVICE_KEY) {
    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
    const { rows } = await db.query(`select id from auth.users where email like '%@example.com' or email like '%.example.com'`);
    for (const r of rows) await admin.auth.admin.deleteUser(r.id);
  } else {
    await db.query(`delete from auth.users where email like '%@example.com' or email like '%.example.com'`);
  }
}

async function insert(db: Db, table: string, row: Record<string, unknown>): Promise<string> {
  const keys = Object.keys(row);
  const vals = keys.map((k) => {
    const v = row[k];
    if (v === null || typeof v !== "object" || v instanceof Date) return v;
    // Arrays of primitives map to Postgres arrays (text[]); objects / arrays of objects to jsonb.
    if (Array.isArray(v) && v.every((x) => typeof x !== "object" || x === null)) return v;
    return JSON.stringify(v);
  });
  const { rows } = await db.query(`insert into ${table} (${keys.join(",")}) values (${keys.map((_, i) => `$${i + 1}`).join(",")}) returning id`, vals);
  return rows[0].id;
}

// ---------------------------------------------------------------------------
interface TenantSpec {
  slug: string;
  name: string;
  preset: string;
  mode: "autopilot" | "ask_before_sending";
  timezone: string;
  emailDomain: string;
  owner: { first: string; last: string };
  branding: Record<string, unknown>;
  serviceArea: Record<string, unknown>;
  twilioNumber: string;
  staff: { first: string; last: string; role: "admin" | "office" | "field" | "viewer"; title: string }[];
  crews: { name: string; members: string[] }[];
  scale: number; // 1 = full reference volume
  totalWonCents: number;
  jobsInProgress: { title: string; division: number; value: number; progress: number; client: string; outdoor: boolean }[];
  suppliers: string[];
  approvals: boolean;
}

const SUMMIT: TenantSpec = {
  slug: "summit-ridge",
  name: "Summit Ridge Builders",
  preset: "general_contracting",
  mode: "autopilot",
  timezone: "America/Los_Angeles",
  emailDomain: "summitridge.example.com",
  owner: { first: "Jordan", last: "Reyes" },
  branding: {
    app_name: "Summit Ridge Builders",
    app_subtitle: "Control center",
    logo_mark_url: null,
    colors: {
      sidebar_from: "#0B2A6B",
      sidebar_via: "#0E4FA8",
      sidebar_to: "#12A3B5",
      primary: "#1F5FE0",
      accent: "#7C5CFF",
      ai_badge: "#7C5CFF",
      chart_1: "#BFD3F7",
      chart_2: "#8FB4F2",
      chart_3: "#3E7BE6",
      chart_4: "#1F5FE0",
    },
    radius: "16px",
    show_powered_by: true,
  },
  serviceArea: { center_zip: "94110", radius_miles: 35, zip_allowlist: [], states: ["CA"] },
  twilioNumber: "+14155550100",
  staff: [
    { first: "Priya", last: "Nair", role: "admin", title: "Office manager" },
    { first: "Sam", last: "Whitaker", role: "office", title: "Estimator" },
    { first: "Lena", last: "Park", role: "office", title: "Project coordinator" },
    { first: "Carlos", last: "Mendez", role: "field", title: "Site manager" },
    { first: "Dana", last: "Ellis", role: "field", title: "Site manager" },
    { first: "Mike", last: "Odom", role: "field", title: "Crew lead" },
    { first: "Tasha", last: "Greene", role: "field", title: "Crew lead" },
    { first: "Ben", last: "Alvarez", role: "field", title: "Carpenter" },
    { first: "Jake", last: "Sorensen", role: "field", title: "Carpenter" },
    { first: "Rita", last: "Chou", role: "office", title: "Bookkeeper" },
    { first: "Omar", last: "Haddad", role: "field", title: "Electrician" },
    { first: "Kara", last: "Lindqvist", role: "viewer", title: "Accountant" },
  ],
  crews: [
    { name: "North crew", members: ["Carlos Mendez", "Ben Alvarez", "Luis Ortega"] },
    { name: "South crew", members: ["Dana Ellis", "Jake Sorensen", "Reggie Banks"] },
    { name: "Finish crew", members: ["Mike Odom", "Andre Fields"] },
    { name: "Framing crew", members: ["Tasha Greene", "Omar Haddad", "Wes Pruitt"] },
  ],
  scale: 1,
  totalWonCents: 140_000_000,
  jobsInProgress: [
    { title: "Rear kitchen extension", division: 0, value: 18_600_000, progress: 62, client: "Mark & Jo Sutton", outdoor: false },
    { title: "Primary bath remodel", division: 1, value: 4_800_000, progress: 35, client: "The Fishers", outdoor: false },
    { title: "Backyard ADU", division: 3, value: 24_500_000, progress: 48, client: "Elena Ramirez", outdoor: true },
    { title: "Second-story addition", division: 2, value: 31_200_000, progress: 20, client: "Marcus Johnson", outdoor: true },
    { title: "Whole-home refresh", division: 4, value: 12_900_000, progress: 81, client: "Grace Hughes", outdoor: false },
    { title: "Dental office tenant improvement", division: 5, value: 16_400_000, progress: 55, client: "Bayview Dental Group", outdoor: false },
  ],
  suppliers: ["Brookfield Timber", "Bay Area Lumber Co.", "Pacific Tile Supply"],
  approvals: true,
};

const DESERT: TenantSpec = {
  slug: "desert-bloom",
  name: "Desert Bloom Landscaping",
  preset: "landscaping",
  mode: "ask_before_sending",
  timezone: "America/Phoenix",
  emailDomain: "desertbloom.example.com",
  owner: { first: "Alex", last: "Moreno" },
  branding: {
    app_name: "Desert Bloom Landscaping",
    app_subtitle: "Ops hub",
    logo_mark_url: null,
    colors: {
      sidebar_from: "#3B2314",
      sidebar_via: "#8A4B22",
      sidebar_to: "#D98E32",
      primary: "#C2621B",
      accent: "#2F855A",
      ai_badge: "#2F855A",
      chart_1: "#F6D8B8",
      chart_2: "#EDB27A",
      chart_3: "#DB8A3E",
      chart_4: "#C2621B",
    },
    radius: "12px",
    show_powered_by: true,
  },
  serviceArea: { center_zip: "85251", radius_miles: 30, zip_allowlist: [], states: ["AZ"] },
  twilioNumber: "+14805550100",
  staff: [
    { first: "Bianca", last: "Ruiz", role: "admin", title: "Office manager" },
    { first: "Theo", last: "Marsh", role: "field", title: "Crew lead" },
    { first: "Ivy", last: "Chen", role: "office", title: "Designer" },
  ],
  crews: [
    { name: "Install crew", members: ["Theo Marsh", "Ramon Vega", "Eli Stone"] },
    { name: "Hardscape crew", members: ["Gabe Torres", "Nico Baca"] },
  ],
  scale: 0.35,
  totalWonCents: 42_000_000,
  jobsInProgress: [
    { title: "Front yard xeriscape", division: 0, value: 2_800_000, progress: 40, client: "The Callahans", outdoor: true },
    { title: "Alumawood patio cover", division: 1, value: 1_650_000, progress: 70, client: "Rosa Delgado", outdoor: true },
    { title: "Paver pool deck", division: 2, value: 3_900_000, progress: 15, client: "Victor Kim", outdoor: true },
  ],
  suppliers: ["Sonoran Stone Supply", "Valley Irrigation Wholesale"],
  approvals: true,
};

// ---------------------------------------------------------------------------
async function seedTenant(db: Db, spec: TenantSpec, adminUserId: string) {
  const preset = getTradePreset(spec.preset);
  const ownerName = `${spec.owner.first} ${spec.owner.last}`;
  const tz = spec.timezone;

  const wsId = await insert(db, "workspaces", {
    slug: spec.slug,
    name: spec.name,
    branding: spec.branding,
    trade_preset: spec.preset,
    timezone: tz,
    service_area: spec.serviceArea,
    quiet_hours: { start: "21:00", end: "08:00" },
    supervisor_mode: spec.mode,
    owner_display_name: spec.owner.first,
    plan_name: "Business plan",
    seat_limit: 20,
    is_demo: true,
    settings: { google_review_url: `https://g.page/r/${spec.slug}/review` },
    // Demo numbers (555 range). Inbound Twilio webhooks find the workspace by the number called.
    integrations: { twilio: { phone_number: spec.twilioNumber, whatsapp_sender: spec.twilioNumber } },
  });

  // provision_workspace: stages, agents, rules, automations, divisions, terminology
  const catalog = buildProvisioningCatalog(spec.preset, { ownerDisplayName: spec.owner.first });
  await db.query(`select provision_workspace($1, $2::jsonb)`, [wsId, JSON.stringify(catalog)]);
  // Weather location + a mock forecast (mock mode): tomorrow is a bad day for outdoor work.
  const coords = spec.slug === "summit-ridge" ? { lat: 37.76, lon: -122.42 } : { lat: 33.49, lon: -111.93 };
  const badDay =
    spec.slug === "summit-ridge"
      ? { rain_probability_pct: 85, wind_mph: 18, temp_min_f: 52, temp_max_f: 60 }
      : { rain_probability_pct: 5, wind_mph: 6, temp_min_f: 82, temp_max_f: 106 };
  await db.query(`update workspaces set weather = weather || $2::jsonb where id = $1`, [
    wsId,
    JSON.stringify({ ...coords, mock_forecast: { [localDate(tz, 1)]: badDay } }),
  ]);

  // People ---------------------------------------------------------------------------------
  const ownerEmail = `${spec.owner.first.toLowerCase()}@${spec.emailDomain}`;
  const ownerId = await createUser(db, ownerEmail, ownerName);
  await insert(db, "workspace_members", { workspace_id: wsId, user_id: ownerId, role: "owner", display_name: ownerName, title: "Owner" });
  const staffIds: Record<string, string> = {};
  for (const s of spec.staff) {
    const id = await createUser(db, `${s.first.toLowerCase()}@${spec.emailDomain}`, `${s.first} ${s.last}`);
    staffIds[`${s.first} ${s.last}`] = id;
    await insert(db, "workspace_members", { workspace_id: wsId, user_id: id, role: s.role, display_name: `${s.first} ${s.last}`, title: s.title });
  }
  const reviewerId = Object.values(staffIds)[0] ?? ownerId;

  const fieldIds: string[] = [];
  const crewLead: Record<string, string> = {};
  for (const crew of spec.crews) {
    for (const [i, m] of crew.members.entries()) {
      const id = await insert(db, "field_team_members", {
        workspace_id: wsId,
        user_id: staffIds[m] ?? null,
        full_name: m,
        role_title: i === 0 ? "Crew lead" : "Crew member",
        phone: `+1415555${String(1000 + fieldIds.length).slice(-4)}`,
        crew_name: crew.name,
        active: true,
      });
      fieldIds.push(id);
      if (i === 0) crewLead[crew.name] = id;
    }
  }

  // Lookups --------------------------------------------------------------------------------
  const stages = (await db.query(`select id, key from pipeline_stages where workspace_id = $1`, [wsId])).rows as { id: string; key: string }[];
  const stageId = (k: string) => stages.find((s) => s.key === k)!.id;
  const agents = (await db.query(`select id, key from agents where workspace_id = $1`, [wsId])).rows as { id: string; key: string }[];
  const agentId = (k: string) => agents.find((a) => a.key === k)!.id;
  const divs = preset.divisions;

  // Contacts helper
  const phoneFor = (n: number) => `+1${spec.slug === "summit-ridge" ? "415" : "480"}555${String(2000 + n).slice(-4)}`;
  let contactN = 0;
  async function contact(fullName: string, type: string, extra: Record<string, unknown> = {}) {
    contactN++;
    const email = `${fullName
      .toLowerCase()
      .replace(/[^a-z]+/g, ".")
      .replace(/^\.|\.$/g, "")}@mail.example.com`;
    return insert(db, "contacts", {
      workspace_id: wsId,
      type,
      full_name: fullName,
      email,
      phone: phoneFor(contactN),
      city:
        spec.slug === "summit-ridge"
          ? pick(["San Francisco", "Oakland", "Daly City", "San Mateo", "Berkeley"])
          : pick(["Scottsdale", "Tempe", "Mesa", "Phoenix"]),
      state: spec.slug === "summit-ridge" ? "CA" : "AZ",
      zip: spec.slug === "summit-ridge" ? pick(["94110", "94607", "94015", "94401", "94704"]) : pick(["85251", "85281", "85201", "85016"]),
      sms_consent: true,
      division_key: pick(divs).key,
      ...extra,
    });
  }

  // Wins + completed jobs over 12 months -----------------------------------------------------
  const monthWeights = [0.6, 0.65, 0.7, 0.8, 0.85, 0.9, 0.95, 1.0, 1.05, 1.1, 1.15, 1.25]; // oldest → newest
  const weightSum = monthWeights.reduce((a, b) => a + b, 0);
  let winCount = 0;
  for (let m = 11; m >= 0; m--) {
    const monthTotal = Math.round((spec.totalWonCents * monthWeights[11 - m]!) / weightSum);
    const n = Math.max(2, Math.round(spec.scale * 7 * monthWeights[11 - m]!));
    for (let i = 0; i < n; i++) {
      const value = Math.round(((monthTotal / n) * (0.6 + rand() * 0.8)) / 10000) * 10000;
      const div = pick(divs);
      const clientName = `${pick(FIRST)} ${pick(LAST)}`;
      const cId = await contact(clientName, m > 2 ? "past_client" : "client", { source: pick(SOURCES), division_key: div.key });
      // month m ago: spread inside the month, never in the future
      const day = m === 0 ? randInt(1, Math.max(1, Number(localDate(tz).slice(8, 10)))) : randInt(1, 28);
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, day, 18));
      const wonOn = isoDate(d);
      const jobId = await insert(db, "jobs", {
        workspace_id: wsId,
        contact_id: cId,
        title: `${div.label.replace(/s$/, "")} for ${clientName.split(" ")[1]}`,
        division_key: div.key,
        status: m > 3 ? "completed" : "scheduled",
        contract_value_cents: value,
        won_at: d,
        completed_at: m > 3 ? new Date(d.getTime() + 60 * DAY) : null,
        progress_pct: m > 3 ? 100 : 0,
        weather_sensitive: !!div.weather_sensitive,
      });
      await insert(db, "wins", {
        workspace_id: wsId,
        job_id: jobId,
        contact_id: cId,
        division_key: div.key,
        value_cents: value,
        won_on: wonOn,
        recorded_by_user_id: ownerId,
      });
      winCount++;
    }
  }

  // Jobs in progress + on site today -----------------------------------------------------------
  const today = localDate(tz);
  const jobIds: Record<string, string> = {};
  const contactIds: Record<string, string> = {};
  for (const [i, j] of spec.jobsInProgress.entries()) {
    const div = divs[j.division % divs.length]!;
    const cId = await contact(j.client, "client", { source: "referral", division_key: div.key });
    contactIds[j.client] = cId;
    const crew = spec.crews[i % spec.crews.length]!;
    const jobId = await insert(db, "jobs", {
      workspace_id: wsId,
      contact_id: cId,
      title: j.title,
      division_key: div.key,
      status: "in_progress",
      contract_value_cents: j.value,
      budget_materials_cents: Math.round(j.value * 0.32),
      site_zip: "94110",
      start_date: localDate(tz, -randInt(10, 60)),
      end_date: localDate(tz, randInt(10, 60)),
      progress_pct: j.progress,
      weather_sensitive: j.outdoor,
      lead_field_member_id: crewLead[crew.name],
      won_at: daysAgo(randInt(20, 70)),
    });
    jobIds[j.title] = jobId;
    if (i < Math.max(3, spec.crews.length)) {
      const members = (await db.query(`select id from field_team_members where workspace_id = $1 and crew_name = $2`, [wsId, crew.name])).rows;
      for (const m of members) {
        await db.query(
          `insert into job_assignments (workspace_id, job_id, field_member_id, work_date, task_label, outdoor) values ($1,$2,$3,$4,$5,$6) on conflict do nothing`,
          [wsId, jobId, m.id, today, pick(["Framing", "Drywall", "Tile set", "Rough-in", "Install", "Demo"]), j.outdoor],
        );
      }
      await insert(db, "job_updates", {
        workspace_id: wsId,
        job_id: jobId,
        author_field_member_id: crewLead[crew.name],
        progress_pct: j.progress,
        notes: pick(["Cabinets hung, counters templated.", "Framing inspection passed.", "Tile set in shower, grout tomorrow.", "Roof sheathing complete."]),
        photo_paths: [`${wsId}/jobs/${jobId}/placeholder-1.jpg`],
        created_at: daysAgo(0, 7),
      });
    }
  }

  // Enquiries: ~46 in the last 7 days, ~38 in the 7 before, plus older ones in each stage -------
  const stageMix = ["new_enquiry", "contacted", "qualified", "site_visit_booked", "site_visit_done", "quote_sent", "negotiation", "lost"];
  const enquiryRows: { id: string; contactId: string; name: string; source: string; createdAt: Date }[] = [];
  async function enquiry(age: number, stageKey: string) {
    const name = `${pick(FIRST)} ${pick(LAST)}`;
    const source = pick(SOURCES);
    const createdAt = new Date(now.getTime() - age * DAY - randInt(0, 20) * 3600_000);
    const cId = await contact(name, "lead", {
      source,
      preferred_channel: CHANNEL_FOR_SOURCE[source] === "meta" || CHANNEL_FOR_SOURCE[source] === "google" ? "sms" : CHANNEL_FOR_SOURCE[source],
      created_at: createdAt,
      last_inbound_at: createdAt,
    });
    const div = pick(divs);
    const budget = randInt(8, 220) * 100_000 * (spec.slug === "summit-ridge" ? 1 : 0.4);
    const id = await insert(db, "enquiries", {
      workspace_id: wsId,
      contact_id: cId,
      stage_id: stageId(stageKey),
      division_key: div.key,
      summary: `${div.label} inquiry`,
      estimated_value_cents: Math.round(budget),
      budget_cents: Math.round(budget * 0.9),
      qualification_score: randInt(30, 95),
      qualified: stageKey !== "new_enquiry" && stageKey !== "lost" ? true : null,
      in_service_area: rand() > 0.1,
      assigned_agent_id: agentId("lead_responder"),
      first_response_seconds: randInt(4, 14),
      created_at: createdAt,
      lost_at: stageKey === "lost" ? new Date(createdAt.getTime() + 3 * DAY) : null,
      lost_reason: stageKey === "lost" ? pick(["Went with another contractor", "Budget", "Project postponed"]) : null,
    });
    enquiryRows.push({ id, contactId: cId, name, source, createdAt });
    return { id, cId, source, createdAt };
  }
  const recent = Math.round(46 * spec.scale);
  const prior = Math.round(38 * spec.scale);
  for (let i = 0; i < recent; i++) await enquiry(rand() * 6.9, pick(["new_enquiry", "new_enquiry", "contacted", "qualified", "site_visit_booked"]));
  for (let i = 0; i < prior; i++) await enquiry(7 + rand() * 6.9, pick(stageMix));
  for (let i = 0; i < Math.round(20 * spec.scale); i++) await enquiry(14 + rand() * 120, pick(stageMix));

  // Missed calls with text-back
  for (const e of enquiryRows.filter((r) => r.source === "missed_call")) {
    await insert(db, "call_logs", {
      workspace_id: wsId,
      contact_id: e.contactId,
      from_number: phoneFor(1),
      to_number: spec.twilioNumber,
      status: "no-answer",
      missed: true,
      text_back_sent_at: new Date(e.createdAt.getTime() + randInt(4, 9) * 1000),
      created_at: e.createdAt,
    });
  }

  // Threads + messages ----------------------------------------------------------------------------
  const convo: { name: string; channel: string; status: string; agent: string; lines: [string, string, boolean?][] }[] = [
    {
      name: enquiryRows[0]!.name,
      channel: "whatsapp",
      status: "Qualifying",
      agent: "lead_responder",
      lines: [
        ["in", `Hi, I'm looking at getting a quote for a ${divs[0]!.label.toLowerCase().replace(/s$/, "")}.`],
        ["ai", `Hi ${enquiryRows[0]!.name.split(" ")[0]}, thanks for reaching out to ${spec.name}! Happy to help. What's the ZIP code of the property?`],
        ["in", "94110"],
        ["ai", "Great, that's in our area. Could you send a couple of photos of the space? It helps us prepare for the visit."],
      ],
    },
    {
      name: enquiryRows[1]!.name,
      channel: "sms",
      status: "New lead",
      agent: "lead_responder",
      lines: [
        ["ai", `Sorry we missed your call! This is ${spec.name}. How can we help?`],
        ["in", "Hey, wanted to ask about pricing for a project"],
      ],
    },
    {
      name: enquiryRows[2]!.name,
      channel: "email",
      status: `${preset.terminology.site_visit} booked`,
      agent: "scheduler",
      lines: [
        ["in", "Thursday morning works for me."],
        ["ai", `Perfect, you're booked for your ${preset.terminology.site_visit.toLowerCase()} on Thursday at 10:00 AM. See you then!`],
        ["human", "Looking forward to meeting you. I'll bring some samples."],
      ],
    },
    {
      name: enquiryRows[3]!.name,
      channel: "sms",
      status: "Nurturing",
      agent: "nurture",
      lines: [["ai", "Hi! Just checking in. Are you still thinking about your project this spring?"]],
    },
    {
      name: enquiryRows[4]!.name,
      channel: "meta",
      status: "Quote sent",
      agent: "sequence",
      lines: [
        ["ai", `Hi! Just making sure you received your ${preset.terminology.quote.toLowerCase()}. Any questions I can answer?`],
        ["in", "Got it, reviewing with my wife this weekend."],
      ],
    },
  ];
  const threadIds: string[] = [];
  for (const [i, c] of convo.entries()) {
    const e = enquiryRows[i]!;
    const lastAt = new Date(now.getTime() - (i * 47 + 5) * 60_000);
    const threadId = await insert(db, "threads", {
      workspace_id: wsId,
      contact_id: e.contactId,
      enquiry_id: e.id,
      channel: c.channel,
      status_label: c.status,
      assigned_agent_id: agentId(c.agent),
      unread_count: c.lines.at(-1)![0] === "in" ? 1 : 0,
      last_message_at: lastAt,
      last_message_preview: c.lines.at(-1)![1].slice(0, 120),
      ai_enabled: !c.lines.some((l) => l[0] === "human"),
      takeover_by_user_id: c.lines.some((l) => l[0] === "human") ? ownerId : null,
    });
    threadIds.push(threadId);
    for (const [j, [who, body]] of c.lines.entries()) {
      const at = new Date(lastAt.getTime() - (c.lines.length - j) * 4 * 60_000);
      await insert(db, "messages", {
        workspace_id: wsId,
        thread_id: threadId,
        contact_id: e.contactId,
        direction: who === "in" ? "inbound" : "outbound",
        channel: c.channel,
        status: who === "in" ? "delivered" : "sent",
        body,
        sent_by_agent_id: who === "ai" ? agentId(c.agent) : null,
        sent_by_user_id: who === "human" ? ownerId : null,
        sent_at: at,
        created_at: at,
      });
    }
  }

  // Agent statuses (spec 9.4) ---------------------------------------------------------------------
  const n = (i: number) => enquiryRows[i]?.name ?? "a new lead";
  const firstJob = spec.jobsInProgress[0]!;
  const supplier0 = spec.suppliers[0]!;
  const agentState: Record<string, [string, string, number]> = {
    lead_responder: ["working", `Asking ${n(0)} for photos of the back of the house`, 40],
    nurture: ["working", `Nurturing ${n(3)} · day 3 of 21`, 15],
    sequence: ["working", `Queued day-5 message for ${n(4)}`, 50],
    scheduler: ["working", `Booking a ${preset.terminology.site_visit.toLowerCase()} for ${n(2)} · Thu 10:00`, 70],
    payments: ["needs_you", `Chasing ${firstJob.client} · day 7 reminder`, 85],
    site_ops: ["working", `Writing today's update for ${spec.jobsInProgress[1]?.client ?? firstJob.client} · 14 photos`, 60],
    supplier: ["working", `Reading a new quote from ${supplier0}`, 30],
    reputation: ["idle", `Asking ${n(5)} for a Google review`, 0],
  };
  for (const [key, [status, task, pct]] of Object.entries(agentState)) {
    await db.query(`update agents set status = $3, current_task = $4, progress_pct = $5 where workspace_id = $1 and key = $2`, [wsId, key, status, task, pct]);
  }

  // Money: quotes, invoices, payments ---------------------------------------------------------------
  const qWord = preset.terminology.quote.charAt(0);
  let qn = 2030;
  for (let i = 0; i < Math.max(2, Math.round(6 * spec.scale)); i++) {
    const e = enquiryRows[10 + i]!;
    const total = randInt(15, 90) * 100_000;
    const status = i < 3 ? "in_review" : pick(["sent", "viewed", "accepted"]);
    await insert(db, "quotes", {
      workspace_id: wsId,
      number: `${qWord}-${qn++}`,
      contact_id: e.contactId,
      enquiry_id: e.id,
      status,
      subtotal_cents: total,
      total_cents: total,
      cost_cents: Math.round(total * 0.88),
      margin_pct: 12,
      line_items: [{ description: "Labor and materials", qty: 1, unit: "lot", unit_price_cents: total, total_cents: total }],
      prepared_by_user_id: reviewerId,
      sent_at: status === "in_review" ? null : daysAgo(randInt(1, 9)),
      created_at: daysAgo(randInt(0, 3)),
    });
  }
  const suttonQuoteContact = contactIds[firstJob.client]!;
  let inv = 1040;
  const invoiceDefs: { contact: string; job?: string; stage: string; amount: number; status: string; dueOffset: number; paid?: number }[] = [
    {
      contact: suttonQuoteContact,
      job: jobIds[firstJob.title],
      stage: "Stage 3",
      amount: spec.slug === "summit-ridge" ? 1_420_000 : 640_000,
      status: "overdue",
      dueOffset: -7,
    },
    {
      contact: suttonQuoteContact,
      job: jobIds[firstJob.title],
      stage: "Stage 2",
      amount: spec.slug === "summit-ridge" ? 1_860_000 : 500_000,
      status: "paid",
      dueOffset: -40,
      paid: 1,
    },
  ];
  for (const [i, j] of spec.jobsInProgress.slice(1).entries()) {
    invoiceDefs.push({
      contact: contactIds[j.client]!,
      job: jobIds[j.title],
      stage: "Stage 1",
      amount: Math.round(j.value * 0.3),
      status: i % 3 === 0 ? "overdue" : i % 3 === 1 ? "sent" : "paid",
      dueOffset: i % 3 === 0 ? -randInt(3, 20) : randInt(2, 14) * (i % 3 === 1 ? 1 : -1),
      paid: i % 3 === 2 ? 1 : 0,
    });
  }
  let suttonInvoiceId = "";
  for (const d of invoiceDefs) {
    const id = await insert(db, "invoices", {
      workspace_id: wsId,
      number: `INV-${inv++}`,
      contact_id: d.contact,
      job_id: d.job ?? null,
      stage_label: d.stage,
      status: d.status,
      amount_cents: d.amount,
      paid_cents: d.paid ? d.amount : 0,
      issued_on: localDate(tz, d.dueOffset - 14),
      due_on: localDate(tz, d.dueOffset),
      paid_at: d.paid ? daysAgo(Math.max(1, -d.dueOffset)) : null,
      reminder_count: d.status === "overdue" ? 2 : 0,
    });
    if (!suttonInvoiceId) suttonInvoiceId = id;
    if (d.paid)
      await insert(db, "payments", {
        workspace_id: wsId,
        invoice_id: id,
        amount_cents: d.amount,
        method: "ach",
        received_at: daysAgo(Math.max(1, -d.dueOffset)),
      });
  }

  // Subcontractors, suppliers, supplier quotes -----------------------------------------------------
  const subs =
    spec.slug === "summit-ridge"
      ? [
          ["Golden Gate Electric", "Electrical", 20],
          ["Mission Plumbing", "Plumbing", 140],
          ["Bay Drywall Pros", "Drywall", 210],
          ["Cypress HVAC", "HVAC", 95],
        ]
      : [
          ["Saguaro Irrigation", "Irrigation", 20],
          ["Mesa Concrete", "Concrete", 180],
        ];
  for (const [name, trade, expDays] of subs) {
    await insert(db, "subcontractors", {
      workspace_id: wsId,
      company_name: name,
      trade,
      contact_name: `${pick(FIRST)} ${pick(LAST)}`,
      phone: phoneFor(900 + randInt(1, 99)),
      coi_carrier: "Hartford",
      coi_policy_number: `GL-${randInt(100000, 999999)}`,
      coi_expires_on: localDate(tz, Number(expDays)),
      license_expires_on: localDate(tz, Number(expDays) + 200),
      w9_on_file: true,
      rating: 4.5,
    });
  }
  let firstSupplierQuote = "";
  for (const [i, s] of spec.suppliers.entries()) {
    const sid = await insert(db, "suppliers", {
      workspace_id: wsId,
      name: s,
      contact_name: `${pick(FIRST)} ${pick(LAST)}`,
      email: `quotes@${s.toLowerCase().replace(/[^a-z]+/g, "")}.example.com`,
      categories: ["materials"],
    });
    const budget = randInt(30, 90) * 100_000;
    const variance = i === 0 ? 6 : randInt(-3, 3);
    const q = await insert(db, "supplier_quotes", {
      workspace_id: wsId,
      supplier_id: sid,
      job_id: jobIds[firstJob.title],
      budget_cents: budget,
      total_cents: Math.round(budget * (1 + variance / 100)),
      variance_pct: variance,
      flagged: variance > 5,
      parsed_by_agent_id: agentId("supplier"),
      items: [{ description: "Framing lumber package", qty: 1, unit: "lot", unit_price_cents: budget }],
      received_at: daysAgo(i, 8),
    });
    if (!firstSupplierQuote) firstSupplierQuote = q;
  }

  // Approvals (spec 19) ---------------------------------------------------------------------------
  if (spec.approvals) {
    const money = (c: number) => `USD ${(c / 100).toLocaleString("en-US")}`;
    const priceContact = enquiryRows[4]!;
    const priceFirst = priceContact.name.split(" ")[0];
    const clientFirst = firstJob.client.replace(/^The /, "").split(/[ &]/)[0];
    // Approval payloads use the spec 13.4 format: { action, follow_up_message }.
    await insert(db, "approvals", {
      workspace_id: wsId,
      kind: "late_fee",
      title: `Add a 2% late fee for ${firstJob.client}?`,
      summary: `Stage 3 (${money(invoiceDefs[0]!.amount)}) is 7 days overdue. Your contract allows it.`,
      requested_by_agent_id: agentId("payments"),
      rule_key: "ask_discount_late_fee",
      contact_id: suttonQuoteContact,
      invoice_id: suttonInvoiceId,
      job_id: jobIds[firstJob.title],
      action_payload: {
        action: { type: "apply_late_fee", invoiceId: suttonInvoiceId, feePct: 2 },
        follow_up_message: {
          channel: "sms",
          contactId: suttonQuoteContact,
          body: `Hi ${clientFirst}, a quick note from ${spec.name}: Stage 3 is now 7 days overdue, so a 2% late fee has been added per the contract. Reply here if you have any questions.`,
        },
      },
      draft_body: `Hi ${clientFirst}, a quick note from ${spec.name}: Stage 3 is now 7 days overdue, so a 2% late fee has been added per the contract. Reply here if you have any questions.`,
      expires_at: new Date(now.getTime() + 7 * DAY),
      created_at: new Date(now.getTime() - 25 * 60_000),
    });
    const discountQuote = await insert(db, "quotes", {
      workspace_id: wsId,
      number: `${qWord}-${qn++}`,
      contact_id: priceContact.contactId,
      enquiry_id: priceContact.id,
      status: "sent",
      subtotal_cents: 4_200_000,
      total_cents: 4_200_000,
      cost_cents: 3_780_000,
      margin_pct: 10,
      line_items: [{ description: "Labor and materials", qty: 1, unit: "lot", unit_price_cents: 4_200_000, total_cents: 4_200_000 }],
      prepared_by_user_id: reviewerId,
      sent_at: daysAgo(5),
      created_at: daysAgo(6),
    });
    const discountBody = `Good news ${priceFirst}, we can take 5% off if you'd like to go ahead this month.`;
    await insert(db, "approvals", {
      workspace_id: wsId,
      kind: "discount",
      title: `Offer ${priceContact.name} a 5% saving?`,
      summary: "They have a cheaper quote. Your margin would drop from 10% to 5%.",
      requested_by_agent_id: agentId("sequence"),
      rule_key: "ask_discount_late_fee",
      contact_id: priceContact.contactId,
      enquiry_id: priceContact.id,
      quote_id: discountQuote,
      action_payload: {
        action: { type: "apply_discount", quoteId: discountQuote, discountPct: 5 },
        follow_up_message: { channel: "sms", contactId: priceContact.contactId, body: discountBody },
      },
      draft_body: discountBody,
      expires_at: new Date(now.getTime() + 7 * DAY),
      created_at: new Date(now.getTime() - 70 * 60_000),
    });
    const outdoorJob = spec.jobsInProgress.find((j) => j.outdoor) ?? firstJob;
    // The weather reschedule needs a real appointment: tomorrow 7 AM local, crew day on the outdoor job.
    const tomorrow = localDate(tz, 1);
    const apptStart = fromZonedTime(`${tomorrow}T07:00:00`, tz);
    const appointmentId = await insert(db, "appointments", {
      workspace_id: wsId,
      contact_id: contactIds[outdoorJob.client],
      job_id: jobIds[outdoorJob.title],
      kind: "job_day",
      title: spec.slug === "summit-ridge" ? "Riverside concrete pour" : outdoorJob.title,
      starts_at: apptStart,
      ends_at: new Date(apptStart.getTime() + 8 * 3600_000),
      assigned_field_member_id: fieldIds[0] ?? null,
      booked_by_agent_id: agentId("scheduler"),
    });
    let monday = 1;
    while (new Date(`${localDate(tz, monday)}T12:00:00Z`).getUTCDay() !== 1) monday++;
    const newStart = fromZonedTime(`${localDate(tz, monday)}T07:00:00`, tz);
    await insert(db, "approvals", {
      workspace_id: wsId,
      kind: "reschedule",
      title: spec.slug === "summit-ridge" ? "Move the Riverside concrete pour to Monday?" : `Move ${outdoorJob.title.toLowerCase()} to Monday?`,
      summary: "Forecast shows 85% rain. Crew and client would be told once you approve.",
      requested_by_agent_id: agentId("scheduler"),
      rule_key: "weather",
      contact_id: contactIds[outdoorJob.client] ?? null,
      job_id: jobIds[outdoorJob.title],
      action_payload: {
        action: { type: "reschedule_appointment", appointmentId, newStartsAt: newStart.toISOString(), reason: "85% rain forecast" },
        follow_up_message: null,
      },
      expires_at: new Date(now.getTime() + 7 * DAY),
      created_at: new Date(now.getTime() - 3 * 3600_000),
    });

    // Ask-first tenants also show an AI reply waiting for an OK in the inbox (spec 9.7).
    if (spec.mode === "ask_before_sending") {
      const e = enquiryRows[1]!;
      const body = `Happy to help with pricing, ${e.name.split(" ")[0]}! It depends on the ${preset.terminology.site_visit.toLowerCase()}, so we'd want to take a look first. What's the ZIP code of the property?`;
      const approvalId = await insert(db, "approvals", {
        workspace_id: wsId,
        kind: "send_message",
        title: `Send this text to ${e.name}?`,
        summary: "Ask before sending is on",
        requested_by_agent_id: agentId("lead_responder"),
        rule_key: "ask_before_sending",
        contact_id: e.contactId,
        thread_id: threadIds[1],
        enquiry_id: e.id,
        action_payload: { action: { type: "send_message", channel: "sms", contactId: e.contactId, threadId: threadIds[1], body }, follow_up_message: null },
        draft_body: body,
        expires_at: new Date(now.getTime() + 7 * DAY),
        created_at: new Date(now.getTime() - 4 * 60_000),
      });
      const messageId = await insert(db, "messages", {
        workspace_id: wsId,
        thread_id: threadIds[1],
        contact_id: e.contactId,
        direction: "outbound",
        channel: "sms",
        status: "pending_approval",
        body,
        sent_by_agent_id: agentId("lead_responder"),
        approval_id: approvalId,
        created_at: new Date(now.getTime() - 4 * 60_000),
      });
      await db.query(`update approvals set action_payload = jsonb_set(action_payload, '{action,messageId}', to_jsonb($2::text)) where id = $1`, [
        approvalId,
        messageId,
      ]);
    }
  }

  // Supervisor decisions + activity feed -----------------------------------------------------------
  const decisions: [string, string, string, string, number][] = [
    ["routed", "Gave the Lead Responder a new Meta lead", `${n(6)} · ${divs[1]!.label}`, "lead_responder", 4],
    ["flagged", "Supplier Agent read a new quote", `${supplier0} · prices up 6%`, "supplier", 18],
    ["flagged", "Site Ops flagged expiring insurance", `${subs[0]![0]} · COI expires in 20 days`, "site_ops", 55],
    ["stopped_sequence", "Stopped a sequence early", `${n(7)} replied and booked a call`, "sequence", 120],
    ["routed", `Lead Responder qualified ${n(0)}`, `${divs[0]!.label} · in service area`, "lead_responder", 160],
    ["fixed", "Retried a failed WhatsApp send", "Delivered on the second attempt", "lead_responder", 240],
    ["handed_off", `Handed ${n(8)} to ${spec.owner.first}`, "Asked for a firm price", "lead_responder", 300],
    ["approval_created", "Asked for your OK on a late fee", firstJob.client, "payments", 25],
  ];
  for (const [kind, title, detail, agentKey, mins] of decisions) {
    await insert(db, "supervisor_decisions", {
      workspace_id: wsId,
      agent_id: agentId(agentKey),
      kind,
      title,
      detail,
      created_at: new Date(now.getTime() - mins * 60_000),
    });
  }
  const feed: [string, string, string | null, string, number][] = [
    ["system", "call.text_back", "lead_responder", "Missed call texted back", 9],
    ["agent", "invoice.reminder_sent", "payments", `Payments Agent sent a reminder · ${firstJob.client}`, 32],
    ["agent", "appointment.booked", "scheduler", `${preset.terminology.site_visit} booked by AI · ${n(2)}`, 75],
    ["system", "invoice.paid", null, `Stage 2 invoice paid · ${firstJob.client}`, 140],
    ["user", "quote.submitted", null, `${spec.staff[0]!.first} ${spec.staff[0]!.last} submitted ${qWord}-2030 for review`, 200],
  ];
  for (const [actor, action, agentKey, summary, mins] of feed) {
    await insert(db, "activity_logs", {
      workspace_id: wsId,
      actor_type: actor,
      actor_agent_id: agentKey ? agentId(agentKey) : null,
      actor_user_id: actor === "user" ? reviewerId : null,
      action,
      summary,
      created_at: new Date(now.getTime() - mins * 60_000),
    });
  }

  // Tasks, announcements, notifications -------------------------------------------------------------
  const tasks: [string, string, number, string | null][] = [
    [`Call ${n(8)} about pricing`, "high", -1, "lead_responder"],
    [`Renew COI reminder for ${subs[0]![0]}`, "normal", 5, "site_ops"],
    [`Review ${qWord}-2030`, "high", 0, "sequence"],
    ["Order tile samples", "normal", 2, null],
    ["Confirm dumpster swap", "low", 1, null],
    [`Follow up on ${firstJob.client} overdue invoice`, "urgent", -2, "payments"],
  ];
  for (const [title, priority, dueDays, agentKey] of tasks) {
    await insert(db, "tasks", {
      workspace_id: wsId,
      title,
      priority,
      due_at: new Date(now.getTime() + dueDays * DAY),
      assigned_user_id: ownerId,
      created_by_agent_id: agentKey ? agentId(agentKey) : null,
    });
  }
  await insert(db, "announcements", {
    workspace_id: wsId,
    title: "Holiday schedule",
    body: "Office closed Dec 24–26. Crews: site photos still due daily.",
    audience: "all",
    author_user_id: ownerId,
  });
  await insert(db, "announcements", {
    workspace_id: wsId,
    title: "New safety checklist",
    body: "Use the new ladder checklist on every site from Monday.",
    audience: "field",
    author_user_id: ownerId,
  });
  await insert(db, "notifications", {
    workspace_id: wsId,
    user_id: null,
    title: "3 things need your OK",
    body: "Late fee, discount and a weather reschedule.",
    link: "/supervisor",
  });
  await insert(db, "notifications", { workspace_id: wsId, user_id: ownerId, title: `${qWord}-2030 is ready for review`, link: "/quote-review" });

  // Automations: 17 of 18 on for Summit Ridge; Desert Bloom keeps preset defaults
  if (spec.slug === "summit-ridge") {
    await db.query(`update automations set enabled = (key <> 'review_reply_drafts') where workspace_id = $1`, [wsId]);
  }

  // Provisioning created one active workflow per automation; the web-lead one is the seed graph (14.4).
  const wfId = (await db.query(`select workflow_id as id from automations where workspace_id = $1 and key = 'web_lead_intake'`, [wsId])).rows[0]?.id as string;
  await db.query(`update workflows set created_by_user_id = $2 where workspace_id = $1`, [wsId, ownerId]);

  // Workflow runs this month (~2,190 at ~98.6% success for the full-scale tenant) — generated in SQL
  const totalRuns = Math.round(2190 * spec.scale);
  await db.query(
    `with a as (select id, agent_id, workflow_id, row_number() over (order by position) - 1 as rn, count(*) over () as cnt
                from automations where workspace_id = $1 and enabled)
     insert into workflow_runs (workspace_id, automation_id, agent_id, status, trigger_event, started_at, finished_at, needed_human, pipeline_value_cents, workflow_id)
     select $1, a.id, a.agent_id,
            case when g % 71 = 0 then 'failed'::run_status else 'succeeded'::run_status end,
            'seed',
            ts, ts + interval '40 seconds',
            (g % 37 = 0),
            case when g % 5 = 0 then (g % 9 + 1) * 250000 else null end,
            a.workflow_id
     from generate_series(1, $2::int) g
     join a on a.rn = g % a.cnt
     cross join lateral (select date_trunc('month', now()) + (random() * (now() - date_trunc('month', now()))) as ts) t`,
    [wsId, totalRuns],
  );
  void wfId;

  // Showcase extras for the full-scale tenant: a busier inbox, calendar, invoice history,
  // reviews and a longer activity trail, so every screen looks like a working business.
  if (spec.scale === 1) {
    const site = preset.terminology.site_visit.toLowerCase();
    const extraConvos: { channel: string; status: string; agent: string; needsHuman?: boolean; lines: [string, string][] }[] = [
      {
        channel: "sms",
        status: "Qualifying",
        agent: "lead_responder",
        lines: [
          ["in", "Hi, do you do garage conversions? Thinking of turning ours into a home office."],
          ["ai", `We do! Garage conversions are one of our most popular projects. Is the garage attached to the house, and roughly how big is it?`],
          ["in", "Attached, 2 car, about 400 sq ft"],
          ["ai", "Perfect, thanks. Do you have a budget range in mind? It helps us suggest the right options."],
        ],
      },
      {
        channel: "email",
        status: "Quote sent",
        agent: "sequence",
        lines: [
          ["ai", `Hi! Your ${preset.terminology.quote.toLowerCase()} for the bathroom remodel is attached. It includes demo, new tile, a walk-in shower and a double vanity.`],
          ["in", "Thanks! Can we swap the tub for a larger shower? What would that do to the price?"],
          ["ai", "Great question. Swapping the tub for a larger walk-in shower usually adds $1,800 to $2,400. I've asked our estimator to send a revised price today."],
        ],
      },
      {
        channel: "whatsapp",
        status: `${preset.terminology.site_visit} booked`,
        agent: "scheduler",
        lines: [
          ["in", "Can someone come look at the deck this week?"],
          ["ai", `Absolutely. We have openings Wednesday at 2:00 PM or Friday at 9:00 AM for a ${site}. Which works better?`],
          ["in", "Friday 9 works"],
          ["ai", `You're booked for Friday at 9:00 AM. Sam, our estimator, will text when he's on the way.`],
        ],
      },
      {
        channel: "sms",
        status: "Needs you",
        agent: "lead_responder",
        needsHuman: true,
        lines: [
          ["in", "My contractor walked off the job halfway through a kitchen remodel. Can you take over an unfinished project?"],
          ["ai", "I'm sorry to hear that. We do take over unfinished projects. I'm getting the owner to call you personally today."],
        ],
      },
      {
        channel: "google",
        status: "New lead",
        agent: "lead_responder",
        lines: [
          ["in", "Looking for a quote on a second-story addition. 3 bed 2 bath home in Daly City."],
          ["ai", `Thanks for reaching out to ${spec.name}! Second-story additions are a specialty of ours. Have you already had plans drawn up, or would you need design help too?`],
        ],
      },
      {
        channel: "meta",
        status: "Nurturing",
        agent: "nurture",
        lines: [
          ["in", "Just browsing for now, maybe next year."],
          ["ai", "No problem at all! I'll send a few photos of recent projects now and then. Reply any time when you're ready to talk."],
          ["ai", "Here's a kitchen we just finished in Noe Valley. Thought you might like the layout!"],
        ],
      },
      {
        channel: "email",
        status: "Job in progress",
        agent: "site_ops",
        lines: [
          ["ai", "Today's update: drywall is hung in the kitchen and the electrician finished the rough-in. Taping starts tomorrow. 12 photos attached."],
          ["in", "Looks great! Can we add two more outlets on the island?"],
          ["human", "Yes, we can. I'll add it as a small change order, about $380. I'll send it over for you to sign."],
        ],
      },
      {
        channel: "sms",
        status: "Payment reminder",
        agent: "payments",
        lines: [
          ["ai", "Hi! A friendly reminder that Stage 2 is due Friday. You can pay securely here any time."],
          ["in", "Paid it this morning, thanks!"],
          ["ai", "Got it, thank you! A receipt is on its way to your email."],
        ],
      },
      {
        channel: "web",
        status: "Qualifying",
        agent: "lead_responder",
        lines: [
          ["in", "Website form: Need a price for replacing 14 windows, single-family home."],
          ["ai", "Thanks for your inquiry! Are the windows standard sizes, and are you after vinyl, wood or fiberglass frames?"],
        ],
      },
      {
        channel: "sms",
        status: "Review requested",
        agent: "reputation",
        lines: [
          ["ai", `Hi! Thanks again for choosing ${spec.name}. If you were happy with your project, would you mind leaving us a quick Google review?`],
          ["in", "Of course! You guys were amazing. Done."],
          ["ai", "Thank you so much, that really helps a small business like ours!"],
        ],
      },
      {
        channel: "whatsapp",
        status: "Negotiation",
        agent: "sequence",
        lines: [
          ["in", "We got another quote that's about 8% lower. Any wiggle room?"],
          ["ai", "Thanks for letting us know. Let me check with the team on what we can do and get back to you shortly."],
        ],
      },
      {
        channel: "voice",
        status: "Missed call",
        agent: "lead_responder",
        lines: [
          ["ai", `Sorry we missed your call! This is ${spec.name}. How can we help today?`],
          ["in", "Need someone to look at water damage under the kitchen sink, it's spreading into the floor"],
          ["ai", `That sounds urgent. I can get someone out tomorrow morning for a ${site}. Does 8:00 AM work?`],
        ],
      },
    ];
    for (const [i, c] of extraConvos.entries()) {
      const e = enquiryRows[20 + i];
      if (!e) break;
      const lastAt = new Date(now.getTime() - (i * 95 + 260) * 60_000);
      const human = c.lines.some((l) => l[0] === "human");
      const threadId = await insert(db, "threads", {
        workspace_id: wsId,
        contact_id: e.contactId,
        enquiry_id: e.id,
        channel: c.channel === "voice" ? "sms" : c.channel,
        status_label: c.status,
        assigned_agent_id: agentId(c.agent),
        unread_count: c.lines.at(-1)![0] === "in" ? 1 : 0,
        needs_human: !!c.needsHuman,
        last_message_at: lastAt,
        last_message_preview: c.lines.at(-1)![1].slice(0, 120),
        ai_enabled: !human,
        takeover_by_user_id: human ? ownerId : null,
      });
      for (const [j, [who, body]] of c.lines.entries()) {
        const at = new Date(lastAt.getTime() - (c.lines.length - 1 - j) * 6 * 60_000);
        await insert(db, "messages", {
          workspace_id: wsId,
          thread_id: threadId,
          contact_id: e.contactId,
          direction: who === "in" ? "inbound" : "outbound",
          channel: c.channel === "voice" ? "sms" : c.channel,
          status: who === "in" ? "delivered" : "sent",
          body,
          sent_by_agent_id: who === "ai" ? agentId(c.agent) : null,
          sent_by_user_id: who === "human" ? ownerId : null,
          sent_at: at,
          created_at: at,
        });
      }
    }

    // Calendar: upcoming site visits for leads at that stage
    const booked = (
      await db.query(
        `select e.id, e.contact_id, c.full_name from enquiries e join contacts c on c.id = e.contact_id
         where e.workspace_id = $1 and e.stage_id = $2 order by e.created_at desc limit 8`,
        [wsId, stageId("site_visit_booked")],
      )
    ).rows as { id: string; contact_id: string; full_name: string }[];
    for (const [i, b] of booked.entries()) {
      const start = fromZonedTime(`${localDate(tz, 1 + Math.floor(i / 2))}T${i % 2 ? "14" : "09"}:00:00`, tz);
      await insert(db, "appointments", {
        workspace_id: wsId,
        contact_id: b.contact_id,
        enquiry_id: b.id,
        kind: "site_visit",
        title: `${preset.terminology.site_visit} · ${b.full_name}`,
        starts_at: start,
        ends_at: new Date(start.getTime() + 3600_000),
        assigned_user_id: Object.values(staffIds)[1] ?? ownerId,
        booked_by_agent_id: agentId("scheduler"),
      });
    }

    // Invoice history: completed jobs billed and paid; a few open and part-paid
    const completed = (
      await db.query(
        `select id, contact_id, contract_value_cents, completed_at from jobs where workspace_id = $1 and status = 'completed' order by completed_at desc limit 18`,
        [wsId],
      )
    ).rows as { id: string; contact_id: string; contract_value_cents: string; completed_at: Date }[];
    for (const [i, j] of completed.entries()) {
      const amount = Math.round(Number(j.contract_value_cents) * 0.25);
      const done = new Date(Math.min(new Date(j.completed_at).getTime(), now.getTime() - 3 * DAY));
      const status = i === 2 ? "partially_paid" : i === 5 ? "sent" : "paid";
      const paidCents = status === "paid" ? amount : status === "partially_paid" ? Math.round(amount / 2) : 0;
      const id = await insert(db, "invoices", {
        workspace_id: wsId,
        number: `INV-${inv++}`,
        contact_id: j.contact_id,
        job_id: j.id,
        stage_label: "Final payment",
        status,
        amount_cents: amount,
        paid_cents: paidCents,
        issued_on: isoDate(new Date(done.getTime() - 14 * DAY)),
        due_on: status === "paid" ? isoDate(done) : localDate(tz, 10 + i),
        paid_at: status === "paid" ? done : null,
        receipt_sent_at: status === "paid" ? done : null,
      });
      if (paidCents)
        await insert(db, "payments", {
          workspace_id: wsId,
          invoice_id: id,
          amount_cents: paidCents,
          method: pick(["ach", "card", "check"]),
          received_at: status === "paid" ? done : daysAgo(4),
        });
    }

    // Reviews
    const reviewText: [number, string, string | null][] = [
      [5, "Summit Ridge built our ADU and the whole thing was smooth from start to finish. Daily photo updates were a nice touch.", null],
      [5, "On time, on budget, and the crew cleaned up every single day. Would hire again.", null],
      [5, "Our kitchen looks incredible. Communication was fast, even on weekends.", null],
      [4, "Great work on the bathroom. One delay on tile delivery, but they kept us in the loop.", "Thanks for the kind words! Sorry again about the tile delay, and enjoy the new bathroom."],
      [5, "They took over a project another contractor abandoned and fixed everything. Lifesavers.", null],
      [5, "Professional from the first call. The estimate was detailed and the final price matched it.", null],
      [3, "Good quality, but scheduling the final walkthrough took longer than I hoped.", "Thanks for the honest feedback. We've added more walkthrough slots so this doesn't happen again."],
      [5, "Second-story addition came out beautifully. Permits, inspections, all handled.", null],
      [5, "Fast responses, fair pricing, and a crew that respects your home.", null],
      [4, "Very happy with our deck. Would recommend.", null],
    ];
    for (const [i, [rating, body, reply]] of reviewText.entries()) {
      const j = completed[i];
      await insert(db, "reviews", {
        workspace_id: wsId,
        contact_id: j?.contact_id ?? null,
        job_id: j?.id ?? null,
        source: "google",
        author_name: `${pick(FIRST)} ${pick(LAST).charAt(0)}.`,
        rating,
        body,
        reply_draft: reply,
        replied_at: reply && i !== 6 ? daysAgo(i * 4 + 1) : null,
        created_at: daysAgo(i * 4 + 2),
      });
    }

    // A longer activity trail over the last week
    const trail: [string, string, string | null, string][] = [
      ["agent", "lead.qualified", "lead_responder", `Lead Responder qualified ${n(11)} · in service area`],
      ["agent", "appointment.booked", "scheduler", `${preset.terminology.site_visit} booked by AI · ${n(12)}`],
      ["agent", "quote.follow_up", "sequence", `Quote follow-up sent · ${n(13)}`],
      ["agent", "invoice.reminder_sent", "payments", `Payment reminder sent · ${spec.jobsInProgress[2]?.client ?? firstJob.client}`],
      ["system", "invoice.paid", null, `Invoice paid by card · ${spec.jobsInProgress[4]?.client ?? firstJob.client}`],
      ["agent", "job.update_sent", "site_ops", `Daily update sent with 9 photos · ${spec.jobsInProgress[3]?.client ?? firstJob.client}`],
      ["agent", "review.requested", "reputation", `Asked ${n(14)} for a Google review`],
      ["system", "review.added", null, "New 5-star Google review"],
      ["agent", "supplier_quote.parsed", "supplier", `Read a quote from ${spec.suppliers[1] ?? supplier0} · within budget`],
      ["user", "quote.approved", null, `${spec.owner.first} approved a ${preset.terminology.quote.toLowerCase()} for ${n(15)}`],
      ["system", "call.text_back", "lead_responder", "Missed call texted back in 6 seconds"],
      ["agent", "lead.nurture_step", "nurture", `Nurture message sent · ${n(16)} · day 7 of 21`],
      ["supervisor", "supervisor.routed", null, `Supervisor routed a new Google lead to the Lead Responder`],
      ["agent", "appointment.reminder_sent", "scheduler", `Reminder sent for tomorrow's ${site} · ${n(17)}`],
      ["user", "job.completed", null, `${spec.staff[3]?.first ?? spec.owner.first} marked a job complete`],
    ];
    for (let k = 0; k < 45; k++) {
      const [actor, action, agentKey, summary] = trail[k % trail.length]!;
      await insert(db, "activity_logs", {
        workspace_id: wsId,
        actor_type: actor,
        actor_agent_id: agentKey ? agentId(agentKey) : null,
        actor_user_id: actor === "user" ? ownerId : null,
        action,
        summary,
        created_at: new Date(now.getTime() - (240 + k * 215 + randInt(0, 90)) * 60_000),
      });
    }
  }

  // Platform admin can see every workspace via RLS; no membership needed.
  void adminUserId;
  return { wsId, ownerEmail, winCount };
}

// ---------------------------------------------------------------------------
async function main() {
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    console.log("Resetting demo data…");
    await deleteDemoData(db);

    const adminId = await createUser(db, "admin@example.com", "Platform Admin");
    await db.query(`update profiles set is_platform_admin = true where id = $1`, [adminId]);

    await db.query("begin");
    const a = await seedTenant(db, SUMMIT, adminId);
    rngState = 7;
    const b = await seedTenant(db, DESERT, adminId);
    await db.query("commit");

    console.log("\nSeed complete. Demo logins (local only, password from SEED_PASSWORD or the default in scripts/seed.ts):");
    console.log(`  Platform admin:            admin@example.com`);
    console.log(`  Summit Ridge Builders:     ${a.ownerEmail}  (owner, ${a.winCount} wins)`);
    console.log(`  Desert Bloom Landscaping:  ${b.ownerEmail}  (owner, ${b.winCount} wins)`);
  } catch (err) {
    await db.query("rollback").catch(() => {});
    throw err;
  } finally {
    await db.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
