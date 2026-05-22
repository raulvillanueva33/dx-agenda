-- DX Agenda — Supabase schema
-- Run this in Supabase SQL editor.

create extension if not exists "pgcrypto";

-- ============ USERS ============
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  name text,
  ack_mode text not null default 'suggest' check (ack_mode in ('off','suggest','auto')),
  created_at timestamptz not null default now()
);

-- ============ GMAIL CONNECTIONS ============
create table if not exists public.gmail_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  email text not null,
  access_token text not null,        -- encrypted
  refresh_token text not null,       -- encrypted
  expiry timestamptz not null,
  history_id text,
  watch_expiration timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, email)
);

-- ============ MESSAGES ============
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  gmail_id text not null,
  thread_id text not null,
  "from" text not null,
  from_domain text,
  subject text,
  snippet text,
  body_text text,
  received_at timestamptz not null,
  category text not null default 'otros'
    check (category in ('negocio','proveedor','finanzas','publicidad','otros')),
  priority text not null default 'normal'
    check (priority in ('low','normal','high','urgent')),
  summary text,
  gmail_is_unread boolean not null default true,
  status text not null default 'new'
    check (status in ('new','reviewing','worked')),
  worked_at timestamptz,
  worked_by uuid references public.users(id),
  ack_sent boolean not null default false,
  ack_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(user_id, gmail_id)
);

create index if not exists messages_user_status_idx on public.messages(user_id, status);
create index if not exists messages_user_unread_idx on public.messages(user_id, gmail_is_unread);
create index if not exists messages_user_category_idx on public.messages(user_id, category);
create index if not exists messages_received_idx on public.messages(received_at desc);

-- ============ AUDIT LOG ============
create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references public.messages(id) on delete cascade,
  user_id uuid references public.users(id) on delete set null,
  action text not null,             -- e.g. 'sync.created','status.reviewing','status.worked','gmail.unread.removed','ack.sent'
  actor text not null default 'system', -- 'system' | 'user' | 'webhook'
  metadata jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_log_message_idx on public.audit_log(message_id);
create index if not exists audit_log_user_idx on public.audit_log(user_id);

-- ============ RULES (hard rules for classifier) ============
create table if not exists public.rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.users(id) on delete cascade,
  match_type text not null check (match_type in ('domain','sender','keyword')),
  match_value text not null,
  category text not null check (category in ('negocio','proveedor','finanzas','publicidad','otros')),
  auto_ack boolean not null default false,
  priority text check (priority in ('low','normal','high','urgent')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists rules_user_idx on public.rules(user_id, active);

-- ============ updated_at trigger ============
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end; $$ language plpgsql;

drop trigger if exists trg_messages_updated on public.messages;
create trigger trg_messages_updated before update on public.messages
  for each row execute function public.set_updated_at();

drop trigger if exists trg_conn_updated on public.gmail_connections;
create trigger trg_conn_updated before update on public.gmail_connections
  for each row execute function public.set_updated_at();

-- ============ Default rules seed (example, optional) ============
-- insert into public.rules (user_id, match_type, match_value, category, auto_ack)
-- values (null, 'keyword', 'unsubscribe', 'publicidad', false);
