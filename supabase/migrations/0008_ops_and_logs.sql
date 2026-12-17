-- 0008_ops_and_logs.sql (from CLAUDE_BUILD_SPEC.md section 6)
create table activity_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  actor_type actor_type not null,
  actor_user_id uuid references profiles(id) on delete set null,
  actor_agent_id uuid references agents(id) on delete set null,
  action text not null,                                -- "message.sent", "approval.approved", "job.rescheduled"
  summary text not null,                               -- human readable feed line
  entity_type text,
  entity_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index on activity_logs (workspace_id, created_at desc);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid references profiles(id) on delete cascade,  -- null = all members
  title text not null,
  body text,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create table integration_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  provider text not null,                              -- twilio | resend | postmark | google_calendar | openweather | meta_leads | google_lsa | stripe | quickbooks
  status text not null default 'disconnected',         -- connected | disconnected | error | mock
  config jsonb not null default '{}'::jsonb,           -- non-secret config
  secret_ref text,                                     -- pointer to encrypted secret
  last_checked_at timestamptz,
  last_error text,
  unique (workspace_id, provider)
);

create table webhook_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid references workspaces(id) on delete cascade,
  provider text not null,
  external_id text,                                    -- for idempotency
  payload jsonb not null,
  processed_at timestamptz,
  error text,
  received_at timestamptz not null default now(),
  unique (provider, external_id)
);

create table ai_usage (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  agent_id uuid references agents(id) on delete set null,
  run_id uuid references workflow_runs(id) on delete set null,
  model text not null,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd_micros bigint not null default 0,
  created_at timestamptz not null default now()
);

create table weather_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  forecast_date date not null,
  rain_probability_pct int,
  wind_mph numeric(5,1),
  temp_min_f numeric(5,1),
  temp_max_f numeric(5,1),
  raw jsonb,
  fetched_at timestamptz not null default now(),
  unique (workspace_id, forecast_date)
);
