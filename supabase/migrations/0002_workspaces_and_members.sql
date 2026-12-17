-- 0002_workspaces_and_members.sql (from CLAUDE_BUILD_SPEC.md section 6)
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  phone text,
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name text not null,
  custom_domain text unique,
  branding jsonb not null default '{}'::jsonb,
  trade_preset text not null default 'general_contracting',
  divisions jsonb not null default '[]'::jsonb,        -- Division[]
  terminology jsonb not null default '{}'::jsonb,
  qualification_questions jsonb not null default '[]'::jsonb,
  currency char(3) not null default 'USD',
  locale text not null default 'en-US',
  timezone text not null default 'America/Los_Angeles',
  service_area jsonb not null default '{}'::jsonb,
  weather jsonb not null default '{}'::jsonb,          -- { lat, lon, rules }
  quiet_hours jsonb not null default '{"start":"21:00","end":"08:00"}'::jsonb,
  supervisor_mode supervisor_mode not null default 'ask_before_sending',
  owner_display_name text,
  plan_name text not null default 'Business plan',
  seat_limit int not null default 20,
  integrations jsonb not null default '{}'::jsonb,     -- encrypted secrets inside
  settings jsonb not null default '{}'::jsonb,         -- misc feature flags, ROI assumptions
  is_demo boolean not null default false,
  suspended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role member_role not null default 'office',
  display_name text,
  title text,                                          -- "Owner", "Office manager"
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create index on workspace_members (user_id);

create table workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  email text not null,
  role member_role not null default 'office',
  token text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

-- Field team / crews (may or may not have logins)
create table field_team_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  user_id uuid references profiles(id) on delete set null,
  full_name text not null,
  role_title text,                                     -- "Crew lead", "Installer"
  phone text,
  crew_name text,
  color text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on field_team_members (workspace_id);
