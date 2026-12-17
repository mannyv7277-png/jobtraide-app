-- 0005_messaging.sql (from CLAUDE_BUILD_SPEC.md section 6)
create table threads (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid not null references contacts(id) on delete cascade,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  channel channel_type not null,
  subject text,
  status_label text,                                   -- chip: "New lead","Qualifying","Survey booked","Quote sent","Nurturing","Won","Lost","Supplier"
  ai_enabled boolean not null default true,            -- human takeover sets false
  takeover_by_user_id uuid references profiles(id) on delete set null,
  assigned_agent_id uuid,
  unread_count int not null default 0,
  unanswered_outbound_count int not null default 0,    -- resets on inbound; used by max-unanswered rule
  last_message_at timestamptz,
  last_message_preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on threads (workspace_id, last_message_at desc);

create table messages (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  thread_id uuid not null references threads(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  direction message_direction not null,
  channel channel_type not null,
  status message_status not null default 'queued',
  body text,
  html_body text,
  attachments jsonb not null default '[]'::jsonb,      -- [{path, mime, name, size}]
  sent_by_agent_id uuid,                               -- NOT NULL => show purple AI sparkle badge
  sent_by_user_id uuid references profiles(id) on delete set null,
  approval_id uuid,                                    -- if held for approval
  is_dry_run boolean not null default false,           -- workflow test runner
  provider_message_id text,                            -- Twilio SID / Resend id
  provider_meta jsonb not null default '{}'::jsonb,
  error text,
  sent_at timestamptz,
  delivered_at timestamptz,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on messages (thread_id, created_at);
create index on messages (workspace_id, provider_message_id);

create table call_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  contact_id uuid references contacts(id) on delete set null,
  direction message_direction not null default 'inbound',
  from_number text not null,
  to_number text not null,
  twilio_call_sid text unique,
  status text,                                         -- no-answer | busy | failed | completed
  missed boolean not null default false,
  text_back_sent_at timestamptz,                        -- Missed calls saved KPI
  duration_seconds int,
  recording_url text,
  transcript text,
  created_at timestamptz not null default now()
);
