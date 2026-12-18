-- Phase 4: payment links, public portal tokens, payment idempotency, domains.

-- Invoices get a public token for the client portal (view + pay), like quotes.
alter table invoices add column if not exists public_token text unique;
update invoices set public_token = replace(gen_random_uuid()::text, '-', '') where public_token is null;
alter table invoices alter column public_token set default replace(gen_random_uuid()::text, '-', '');

-- Quotes: every quote gets a token so it can be shared once sent.
update quotes set public_token = replace(gen_random_uuid()::text, '-', '') where public_token is null;
alter table quotes alter column public_token set default replace(gen_random_uuid()::text, '-', '');
alter table quotes add column if not exists accepted_name text;
alter table quotes add column if not exists decline_reason text;

-- A provider payment (Stripe payment intent, QuickBooks payment) is recorded once per workspace.
create unique index if not exists payments_external_unique on payments (workspace_id, external_id) where external_id is not null;
create index if not exists payments_received on payments (workspace_id, received_at);

-- Custom domains are matched case-insensitively.
create unique index if not exists workspaces_custom_domain_lower on workspaces (lower(custom_domain)) where custom_domain is not null;

-- Reports read these by month.
create index if not exists enquiries_created on enquiries (workspace_id, created_at);
create index if not exists ai_usage_created on ai_usage (workspace_id, created_at);

-- Record a payment against an invoice atomically: insert once (idempotent by external_id), then
-- recompute paid_cents / status from all payments. Returns the payment id, or null if it was a repeat.
create or replace function public.record_invoice_payment(
  p_workspace_id uuid, p_invoice_id uuid, p_amount_cents bigint, p_method text, p_external_id text, p_received_at timestamptz default now()
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_paid bigint;
  v_amount bigint;
  v_late bigint;
begin
  insert into payments (workspace_id, invoice_id, amount_cents, method, external_id, received_at)
  values (p_workspace_id, p_invoice_id, p_amount_cents, p_method, p_external_id, coalesce(p_received_at, now()))
  on conflict (workspace_id, external_id) where external_id is not null do nothing
  returning id into v_id;
  if v_id is null then
    return null;
  end if;
  select coalesce(sum(amount_cents), 0) into v_paid from payments where invoice_id = p_invoice_id and workspace_id = p_workspace_id;
  select amount_cents, coalesce(late_fee_cents, 0) into v_amount, v_late from invoices where id = p_invoice_id and workspace_id = p_workspace_id for update;
  update invoices
     set paid_cents = v_paid,
         status = case when v_paid >= v_amount + v_late then 'paid'::invoice_status
                       when v_paid > 0 then 'partially_paid'::invoice_status
                       else status end,
         paid_at = case when v_paid >= v_amount + v_late then coalesce(paid_at, now()) else paid_at end,
         updated_at = now()
   where id = p_invoice_id and workspace_id = p_workspace_id;
  return v_id;
end $$;
revoke all on function public.record_invoice_payment(uuid, uuid, bigint, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.record_invoice_payment(uuid, uuid, bigint, text, text, timestamptz) to service_role;

-- Platform admin: AI usage and cost per workspace for a period. Security invoker, so RLS applies:
-- a platform admin sees every workspace, anyone else only their own.
create or replace function public.ai_usage_by_workspace(p_from timestamptz, p_to timestamptz)
returns table (workspace_id uuid, calls bigint, input_tokens bigint, output_tokens bigint, cost_usd_micros bigint)
language sql stable security invoker set search_path = public as $$
  select u.workspace_id, count(*)::bigint, coalesce(sum(u.input_tokens), 0)::bigint, coalesce(sum(u.output_tokens), 0)::bigint,
         coalesce(sum(u.cost_usd_micros), 0)::bigint
    from ai_usage u
   where u.created_at >= p_from and u.created_at < p_to
   group by u.workspace_id
$$;
revoke all on function public.ai_usage_by_workspace(timestamptz, timestamptz) from public, anon;
grant execute on function public.ai_usage_by_workspace(timestamptz, timestamptz) to authenticated, service_role;
