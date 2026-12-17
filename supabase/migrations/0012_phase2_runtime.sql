-- 0012_phase2_runtime.sql
-- Columns and indexes the Phase 2 runtime needs (guardrail, channels, inbox). Additive only.

-- Messages deferred by quiet hours carry the time they should go out.
alter table messages add column if not exists scheduled_for timestamptz;
create index if not exists messages_queued_due_idx on messages (scheduled_for) where status = 'queued';
create index if not exists messages_approval_idx on messages (approval_id) where approval_id is not null;

-- Thread flagged for a person (max-unanswered rule, hand-off). Drives the "Needs human" inbox filter.
alter table threads add column if not exists needs_human boolean not null default false;
create index if not exists threads_contact_channel_idx on threads (workspace_id, contact_id, channel);

-- Circuit breaker: first breach warns, a continued breach pauses (spec 13.1 step 5).
alter table agents add column if not exists breaker_warned_at timestamptz;

-- Purchase orders approved through the Supervisor.
alter table supplier_quotes add column if not exists ordered_at timestamptz;

-- Agent runs are stored in workflow_runs (agent_id set); the circuit breaker reads them by agent.
create index if not exists workflow_runs_agent_idx on workflow_runs (agent_id, started_at desc) where agent_id is not null;

-- Inbound webhooks resolve the tenant by the number that was called / texted.
create index if not exists workspaces_twilio_number_idx on workspaces ((integrations -> 'twilio' ->> 'phone_number'));
create index if not exists workspaces_whatsapp_sender_idx on workspaces ((integrations -> 'twilio' ->> 'whatsapp_sender'));

-- Website lead form key (x-lead-key header). Public, per workspace, rotatable from Integrations.
create or replace function public.ensure_website_lead_key() returns trigger
language plpgsql as $$
begin
  if coalesce(new.settings ->> 'website_lead_key', '') = '' then
    new.settings := coalesce(new.settings, '{}'::jsonb)
      || jsonb_build_object('website_lead_key', 'wl_' || replace(gen_random_uuid()::text, '-', ''));
  end if;
  return new;
end;
$$;

drop trigger if exists workspaces_website_lead_key on workspaces;
create trigger workspaces_website_lead_key before insert or update of settings on workspaces
  for each row execute function public.ensure_website_lead_key();

update workspaces set settings = settings where coalesce(settings ->> 'website_lead_key', '') = '';

create unique index if not exists workspaces_website_lead_key_idx on workspaces ((settings ->> 'website_lead_key'));

-- Thread counters, updated atomically by the runtime (service role only).
create or replace function public.record_outbound(p_thread uuid, p_preview text, p_count boolean)
returns int language sql security definer set search_path = public as $$
  update threads
     set last_message_at = now(),
         last_message_preview = left(p_preview, 120),
         unanswered_outbound_count = unanswered_outbound_count + case when p_count then 1 else 0 end,
         updated_at = now()
   where id = p_thread
  returning unanswered_outbound_count;
$$;

create or replace function public.record_inbound(p_thread uuid, p_preview text)
returns void language sql security definer set search_path = public as $$
  update threads
     set last_message_at = now(),
         last_message_preview = left(p_preview, 120),
         unread_count = unread_count + 1,
         unanswered_outbound_count = 0,
         updated_at = now()
   where id = p_thread;
$$;

revoke execute on function public.record_outbound(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public.record_inbound(uuid, text) from public, anon, authenticated;
grant execute on function public.record_outbound(uuid, text, boolean) to service_role;
grant execute on function public.record_inbound(uuid, text) to service_role;
