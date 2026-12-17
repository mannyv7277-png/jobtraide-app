-- 0007_workflows.sql (from CLAUDE_BUILD_SPEC.md section 6)
create table workflows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,                                  -- "New lead → qualify → book survey"
  description text,
  owner_agent_id uuid references agents(id) on delete set null,
  status workflow_status not null default 'draft',
  trigger_type text not null,                          -- lead_received | missed_call | inbound_message | schedule | weather | quote_sent | invoice_overdue | job_completed | manual | ...
  trigger_config jsonb not null default '{}'::jsonb,
  graph_json jsonb not null default '{"nodes":[],"edges":[],"viewport":{}}'::jsonb,
  version int not null default 1,
  published_graph_json jsonb,                          -- active version used by executor
  created_by_user_id uuid references profiles(id) on delete set null,
  created_by_ai boolean not null default false,        -- "Build with AI"
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table automations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key text not null,                                   -- catalog key, Section 11
  name text not null,
  description text,
  category automation_category not null,
  agent_id uuid references agents(id) on delete set null,
  workflow_id uuid references workflows(id) on delete set null,
  icon text,
  color text,
  enabled boolean not null default false,
  minutes_saved_per_run numeric(6,2) not null default 5, -- for "Office hours saved"
  position int not null default 0,
  unique (workspace_id, key)
);

create table workflow_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  workflow_id uuid references workflows(id) on delete set null,
  automation_id uuid references automations(id) on delete set null,
  agent_id uuid references agents(id) on delete set null,
  status run_status not null default 'queued',
  trigger_event text,
  trigger_payload jsonb not null default '{}'::jsonb,
  context jsonb not null default '{}'::jsonb,          -- variables passed between nodes
  is_dry_run boolean not null default false,
  pipeline_value_cents bigint,                         -- for "Pipeline it touched"
  needed_human boolean not null default false,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on workflow_runs (workspace_id, started_at desc);
create index on workflow_runs (automation_id, started_at desc);

create table workflow_run_steps (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  run_id uuid not null references workflow_runs(id) on delete cascade,
  node_id text not null,
  node_type text not null,
  status run_status not null default 'queued',
  input jsonb,
  output jsonb,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on workflow_run_steps (run_id, started_at);

alter table approvals add constraint approvals_run_fk foreign key (workflow_run_id) references workflow_runs(id) on delete set null;
