-- CiteGuard Web Supabase Schema & Strict Row-Level Security (RLS)
-- Compatible with PostgreSQL 15+ / Supabase Auth
-- Billing state mutations MUST occur only via backend service_role (never client-side).

create extension if not exists pgcrypto;

-- 1. User Profiles & Quota / Subscription State
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text,
    tier text not null default 'free' check (tier in ('free', 'pro')),
    stripe_customer_id text unique,
    stripe_subscription_id text,
    subscription_status text not null default 'inactive',
    current_period_end timestamptz,
    single_pass_credits integer not null default 0 check (single_pass_credits >= 0),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view their own profile"
    on public.profiles
    for select
    to authenticated
    using (auth.uid() = id);

-- Explicitly deny direct INSERT/UPDATE/DELETE from client roles so users cannot
-- escalate their own tier or grant themselves single_pass_credits via PostgREST.
revoke insert, update, delete on public.profiles from anon, authenticated;

-- Auto-create profile when a new Supabase user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.profiles (id, email)
    values (new.id, new.email)
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- 2. Manuscript Audits Table
create table if not exists public.audits (
    id text primary key,
    user_id uuid references auth.users(id) on delete set null,
    guest_token_hash text,
    filename text not null,
    file_format text not null,
    total_citations integer not null default 0,
    audited_citations integer not null default 0,
    locked_citations integer not null default 0,
    verified_count integer not null default 0,
    chimera_count integer not null default 0,
    fabricated_count integer not null default 0,
    retracted_count integer not null default 0,
    unavailable_count integer not null default 0,
    integrity_score numeric(5, 2) not null default 100.00,
    is_unlocked boolean not null default false,
    unlock_source text not null default 'free_tier'
        check (unlock_source in ('free_tier', 'single_pass', 'pro', 'stripe_checkout')),
    report_json jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_audits_user_created
    on public.audits (user_id, created_at desc);

alter table public.audits enable row level security;

create policy "Users can read their own audits"
    on public.audits
    for select
    to authenticated
    using (auth.uid() = user_id);

create policy "Users can delete their own audits"
    on public.audits
    for delete
    to authenticated
    using (auth.uid() = user_id);

revoke insert, update on public.audits from anon, authenticated;

-- 3. Single Paper Pass Purchases (€7 one-time unlock)
create table if not exists public.paper_passes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid references auth.users(id) on delete set null,
    audit_id text references public.audits(id) on delete set null,
    stripe_session_id text unique not null,
    amount_eur_cents integer not null default 700,
    currency text not null default 'eur',
    status text not null default 'paid' check (status in ('pending', 'paid', 'consumed', 'refunded')),
    created_at timestamptz not null default now(),
    consumed_at timestamptz
);

alter table public.paper_passes enable row level security;

create policy "Users can view their own paper passes"
    on public.paper_passes
    for select
    to authenticated
    using (auth.uid() = user_id);

revoke insert, update, delete on public.paper_passes from anon, authenticated;

-- 4. Stripe Webhook Idempotency Log (service_role only)
create table if not exists public.stripe_events (
    event_id text primary key,
    event_type text not null,
    payload_summary jsonb,
    processed_at timestamptz not null default now()
);

alter table public.stripe_events enable row level security;
revoke all on public.stripe_events from anon, authenticated;
