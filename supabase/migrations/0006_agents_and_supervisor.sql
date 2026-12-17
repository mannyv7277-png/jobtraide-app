-- 0006_agents_and_supervisor.sql (from CLAUDE_BUILD_SPEC.md section 6)
create table agents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key agent_key not null,
  name text not null,
  description text,                                    -- "What it does"
  instructions text,                                   -- owner-editable
  tone text not null default 'friendly_local',
  model_tier model_tier not null default 'fast',
  channels jsonb not null default '{"whatsapp":true,"sms":true,"email":true,"voice":false}'::jsonb,
  color text,                                          -- badge color
  icon text,                                           -- lucide icon name
  status agent_status not null default 'idle',
  current_task text,                                   -- "Reading a new quote from Brookfield Timber"
  progress_pct int,
  handoff_condition text,                              -- "Price is negotiated or a complaint comes in"
  max_unanswered_messages int not null default 3,
  working_hours jsonb not null default '{"mode":"24_7"}'::jsonb,  -- or {"mode":"custom","start":"08:00","end":"18:00","days":[1,2,3,4,5]}
  enabled boolean not null default true,
  paused_at timestamptz,
  paused_reason text,                                  -- 'manual' | 'circuit_breaker' | 'workspace_paused'
  position int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, key, name)
);

alter table messages add constraint messages_agent_fk foreign key (sent_by_agent_id) references agents(id) on delete set null;
alter table enquiries add constraint enquiries_agent_fk foreign key (assigned_agent_id) references agents(id) on delete set null;
alter table threads add constraint threads_agent_fk foreign key (assigned_agent_id) references agents(id) on delete set null;

create table supervisor_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key text not null,                                   -- see defaults below
  label text not null,                                 -- "Quiet hours 9pm to 8am"
  description text,                                    -- "Messages wait until the morning"
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,           -- rule parameters
  position int not null default 0,
  updated_by_user_id uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (workspace_id, key)
);
-- Default rules (seeded per workspace):
-- price_talk_handoff      "Send price talk to {owner}"        "Agents stop and hand it to you"           config {}
-- max_unanswered          "Max 3 messages without a reply"    "Then pause and try another channel"       config { "max": 3 }
-- quiet_hours             "Quiet hours 9pm to 8am"            "Messages wait until the morning"          config { "start": "21:00", "end": "08:00" }
-- ask_discount_late_fee   "Ask before any discount or late fee" "Always up to {owner} to decide"         config {}
-- circuit_breaker         "Pause an agent if errors pass 5%"  "Supervisor alerts the first, then pauses" config { "threshold_pct": 5, "window_hours": 24, "min_runs": 20 }
-- book_without_asking     "Book {site_visit}s without asking" "Inside working hours only"                config { "working_hours_only": true }

create table approvals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind approval_kind not null default 'other',
  title text not null,                                 -- "Add a 2% late fee for Mark & Jo Sutton?"
  summary text,                                        -- "Stage 3 (USD 14,200) is 7 days overdue. Your contract allows it."
  requested_by_agent_id uuid references agents(id) on delete set null,
  rule_key text,                                       -- which guardrail created it
  contact_id uuid references contacts(id) on delete set null,
  thread_id uuid references threads(id) on delete set null,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  quote_id uuid references quotes(id) on delete set null,
  invoice_id uuid references invoices(id) on delete set null,
  workflow_run_id uuid,
  action_payload jsonb not null,                       -- executed ONLY on approve (see 13.4)
  draft_body text,                                     -- editable message draft shown on card
  status approval_status not null default 'pending',
  decided_by_user_id uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  decision_note text,
  executed_at timestamptz,
  execution_error text,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create index on approvals (workspace_id, status, created_at desc);

create table supervisor_decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id uuid references agents(id) on delete set null,
  kind text not null,                                  -- routed | flagged | stopped_sequence | handed_off | fixed | paused_agent | resumed_agent | approval_created | blocked
  title text not null,                                 -- "Site Ops flagged expiring insurance"
  detail text,
  entity_type text,
  entity_id uuid,
  created_at timestamptz not null default now()
);
create index on supervisor_decisions (workspace_id, created_at desc);

create table agent_memory (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id uuid references agents(id) on delete cascade,
  contact_id uuid references contacts(id) on delete cascade,
  thread_id uuid references threads(id) on delete cascade,
  kind text not null default 'summary',                -- summary | fact | preference
  content text not null,
  updated_at timestamptz not null default now()
);
