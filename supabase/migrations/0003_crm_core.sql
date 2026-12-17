-- 0003_crm_core.sql (from CLAUDE_BUILD_SPEC.md section 6)
create table contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  type contact_type not null default 'lead',
  full_name text,
  company_name text,
  email text,
  phone text,                                          -- E.164
  address_line1 text,
  city text,
  state text,
  zip text,
  source text,                                         -- 'missed_call','website','meta_ads','google_lsa','referral','whatsapp',...
  preferred_channel channel_type,
  division_key text,
  tags text[] not null default '{}',
  sms_consent boolean not null default false,          -- TCPA
  sms_opted_out_at timestamptz,                         -- STOP
  email_opted_out_at timestamptz,
  do_not_contact boolean not null default false,
  last_inbound_at timestamptz,
  last_outbound_at timestamptz,
  last_activity_at timestamptz,
  notes text,
  custom jsonb not null default '{}'::jsonb,           -- preset qualification answers
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on contacts (workspace_id, phone);
create index on contacts (workspace_id, email);
create index on contacts (workspace_id, type);
create index on contacts using gin (full_name gin_trgm_ops);

create table pipeline_stages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key text not null,
  label text not null,
  position int not null,
  is_won boolean not null default false,
  is_lost boolean not null default false,
  unique (workspace_id, key)
);

-- An enquiry = a lead opportunity moving through the pipeline
create table enquiries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  stage_id uuid references pipeline_stages(id) on delete set null,
  division_key text,
  summary text,
  estimated_value_cents bigint,
  budget_cents bigint,
  qualification jsonb not null default '{}'::jsonb,    -- answers
  qualification_score int,                             -- 0-100
  qualified boolean,
  in_service_area boolean,
  assigned_user_id uuid references profiles(id) on delete set null,
  assigned_agent_id uuid,                              -- fk added after agents table
  ai_enabled boolean not null default true,            -- false = human takeover
  lost_reason text,
  won_at timestamptz,
  lost_at timestamptz,
  first_response_seconds int,                          -- for Avg first reply KPI
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on enquiries (workspace_id, stage_id);
create index on enquiries (workspace_id, created_at desc);

create table jobs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete restrict,
  enquiry_id uuid references enquiries(id) on delete set null,
  title text not null,                                 -- "Rear kitchen extension"
  division_key text,
  status job_status not null default 'scheduled',
  contract_value_cents bigint not null default 0,
  budget_materials_cents bigint,
  site_address text,
  site_zip text,
  start_date date,
  end_date date,
  progress_pct int not null default 0 check (progress_pct between 0 and 100),
  weather_sensitive boolean not null default false,
  lead_field_member_id uuid references field_team_members(id) on delete set null,
  won_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on jobs (workspace_id, status);
create index on jobs (workspace_id, won_at);

create table job_assignments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  field_member_id uuid not null references field_team_members(id) on delete cascade,
  work_date date not null,
  task_label text,                                     -- "Pour", "Install", "Demo"
  outdoor boolean not null default false,
  unique (job_id, field_member_id, work_date)
);
create index on job_assignments (workspace_id, work_date);

create table job_updates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  author_field_member_id uuid references field_team_members(id) on delete set null,
  author_user_id uuid references profiles(id) on delete set null,
  progress_pct int,
  notes text,
  photo_paths text[] not null default '{}',            -- storage paths
  shared_with_client_at timestamptz,
  created_at timestamptz not null default now()
);

create table appointments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  kind text not null default 'site_visit',             -- site_visit | job_day | follow_up
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  assigned_user_id uuid references profiles(id) on delete set null,
  assigned_field_member_id uuid references field_team_members(id) on delete set null,
  google_event_id text,
  status text not null default 'booked',               -- booked | confirmed | completed | no_show | cancelled | rescheduled
  reminder_24h_sent_at timestamptz,
  reminder_morning_sent_at timestamptz,
  booked_by_agent_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on appointments (workspace_id, starts_at);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  description text,
  status task_status not null default 'open',
  priority text not null default 'normal',             -- low | normal | high | urgent
  due_at timestamptz,
  assigned_user_id uuid references profiles(id) on delete set null,
  created_by_agent_id uuid,
  contact_id uuid references contacts(id) on delete set null,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  title text not null,
  body text not null,
  audience text not null default 'all',                -- all | office | field
  author_user_id uuid references profiles(id) on delete set null,
  published_at timestamptz not null default now()
);
