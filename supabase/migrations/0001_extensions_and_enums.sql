-- 0001_extensions_and_enums.sql (from CLAUDE_BUILD_SPEC.md section 6)
create extension if not exists "pgcrypto";
create extension if not exists "pg_trgm";

create type member_role as enum ('owner', 'admin', 'office', 'field', 'viewer');
create type supervisor_mode as enum ('autopilot', 'ask_before_sending', 'paused');
create type contact_type as enum ('lead', 'client', 'past_client', 'supplier', 'subcontractor', 'other');
create type channel_type as enum ('sms', 'whatsapp', 'email', 'voice', 'web', 'meta', 'google', 'internal');
create type message_direction as enum ('inbound', 'outbound');
create type message_status as enum ('queued', 'pending_approval', 'sent', 'delivered', 'read', 'failed', 'cancelled', 'draft');
create type agent_key as enum ('lead_responder', 'nurture', 'sequence', 'scheduler', 'payments', 'site_ops', 'supplier', 'reputation', 'supervisor', 'custom');
create type agent_status as enum ('working', 'needs_you', 'idle', 'paused', 'error');
create type model_tier as enum ('fast', 'best', 'workspace_default');
create type approval_status as enum ('pending', 'approved', 'declined', 'expired', 'cancelled');
create type approval_kind as enum ('send_message', 'late_fee', 'discount', 'reschedule', 'price_change', 'purchase_order', 'refund', 'other');
create type workflow_status as enum ('draft', 'active', 'paused', 'archived');
create type run_status as enum ('queued', 'running', 'waiting', 'needs_approval', 'succeeded', 'failed', 'cancelled', 'skipped');
create type automation_category as enum ('leads', 'nurture_sequences', 'jobs_site', 'money', 'reviews');
create type job_status as enum ('scheduled', 'in_progress', 'on_hold', 'completed', 'cancelled');
create type quote_status as enum ('draft', 'in_review', 'sent', 'viewed', 'accepted', 'declined', 'expired');
create type invoice_status as enum ('draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void');
create type task_status as enum ('open', 'in_progress', 'done', 'cancelled');
create type actor_type as enum ('user', 'agent', 'supervisor', 'system', 'contact');
