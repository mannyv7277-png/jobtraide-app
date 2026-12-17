-- 0004_money.sql (from CLAUDE_BUILD_SPEC.md section 6)
create table quotes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  number text not null,                                -- "Q-2039"
  contact_id uuid not null references contacts(id) on delete restrict,
  enquiry_id uuid references enquiries(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  status quote_status not null default 'draft',
  subtotal_cents bigint not null default 0,
  discount_cents bigint not null default 0,
  tax_cents bigint not null default 0,
  total_cents bigint not null default 0,
  cost_cents bigint,                                   -- internal cost, for margin
  margin_pct numeric(5,2),
  line_items jsonb not null default '[]'::jsonb,       -- [{description, qty, unit, unit_price_cents, total_cents}]
  pdf_path text,
  public_token text unique,
  prepared_by_user_id uuid references profiles(id) on delete set null,
  reviewed_by_user_id uuid references profiles(id) on delete set null,
  sent_at timestamptz,
  viewed_at timestamptz,
  decided_at timestamptz,
  valid_until date,
  follow_up_step int not null default 0,               -- 0,1,2,3 for day 2/5/10 sequence
  last_follow_up_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number)
);
create index on quotes (workspace_id, status);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  number text not null,                                -- "INV-1042"
  contact_id uuid not null references contacts(id) on delete restrict,
  job_id uuid references jobs(id) on delete set null,
  quote_id uuid references quotes(id) on delete set null,
  stage_label text,                                    -- "Stage 3" progress billing
  status invoice_status not null default 'draft',
  amount_cents bigint not null,
  paid_cents bigint not null default 0,
  late_fee_cents bigint not null default 0,
  issued_on date,
  due_on date,
  paid_at timestamptz,
  reminder_count int not null default 0,
  last_reminder_at timestamptz,
  payment_link_url text,
  external_ids jsonb not null default '{}'::jsonb,     -- { stripe_invoice_id, qbo_invoice_id }
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, number)
);
create index on invoices (workspace_id, status, due_on);

create table payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  invoice_id uuid not null references invoices(id) on delete cascade,
  amount_cents bigint not null,
  method text,                                         -- card | ach | check | cash
  received_at timestamptz not null default now(),
  external_id text
);

-- "Record a win"
create table wins (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  job_id uuid references jobs(id) on delete set null,
  contact_id uuid references contacts(id) on delete set null,
  division_key text,
  value_cents bigint not null,
  won_on date not null default current_date,
  note text,
  recorded_by_user_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on wins (workspace_id, won_on);

create table subcontractors (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  company_name text not null,
  trade text,
  contact_name text,
  phone text,
  email text,
  license_number text,
  license_expires_on date,
  coi_carrier text,
  coi_policy_number text,
  coi_expires_on date,                                 -- Site Ops flags expiring insurance
  coi_document_path text,
  w9_on_file boolean not null default false,
  rating numeric(2,1),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on subcontractors (workspace_id, coi_expires_on);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null,                                  -- "Brookfield Timber"
  contact_name text,
  email text,
  phone text,
  categories text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table supplier_quotes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  supplier_id uuid references suppliers(id) on delete set null,
  job_id uuid references jobs(id) on delete set null,
  source_message_id uuid,                              -- inbound email message
  items jsonb not null default '[]'::jsonb,            -- parsed [{sku, description, qty, unit, unit_price_cents}]
  total_cents bigint,
  budget_cents bigint,
  variance_pct numeric(6,2),                           -- vs budget or previous price
  flagged boolean not null default false,
  parsed_by_agent_id uuid,
  received_at timestamptz not null default now()
);
