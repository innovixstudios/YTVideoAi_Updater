-- Framely Studio — licensing schema. Run this in the Supabase SQL editor of the SAME
-- project storyboard-app already uses (separate tables, doesn't touch anything of the web app).

create table if not exists public.licenses (
  id uuid primary key default gen_random_uuid(),
  key text unique not null,
  owner_email text,
  max_activations int not null default 1,
  status text not null default 'active' check (status in ('active', 'revoked')),
  created_at timestamptz not null default now()
);

create table if not exists public.license_activations (
  id uuid primary key default gen_random_uuid(),
  license_id uuid not null references public.licenses(id) on delete cascade,
  machine_id text not null,
  activated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked boolean not null default false,
  unique (license_id, machine_id)
);

alter table public.licenses enable row level security;
alter table public.license_activations enable row level security;

-- No direct table access for anon/authenticated — everything goes through the RPC
-- functions below, which run as the table owner (security definer) and enforce the
-- activation-limit logic atomically. This means the distributed app's anon key can call
-- activate_license/validate_license but can never read raw license keys or activation rows.

-- Attempts to activate a license on a machine. Succeeds if the license is active and
-- under its activation limit (or the machine was already activated on it — idempotent).
create or replace function public.activate_license(p_key text, p_machine_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_license licenses%rowtype;
  v_count int;
begin
  select * into v_license from licenses where key = p_key;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'license_not_found');
  end if;
  if v_license.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'license_revoked');
  end if;

  -- Already activated on this machine — treat as success (re-installs, reactivations)
  if exists (
    select 1 from license_activations
    where license_id = v_license.id and machine_id = p_machine_id and not revoked
  ) then
    update license_activations set last_seen_at = now()
      where license_id = v_license.id and machine_id = p_machine_id;
    return jsonb_build_object('ok', true);
  end if;

  select count(*) into v_count from license_activations
    where license_id = v_license.id and not revoked;
  if v_count >= v_license.max_activations then
    return jsonb_build_object('ok', false, 'error', 'activation_limit_reached');
  end if;

  insert into license_activations (license_id, machine_id) values (v_license.id, p_machine_id);
  return jsonb_build_object('ok', true);
end;
$$;

-- Re-validates an already-activated machine — called periodically by the app so a
-- revocation (done by you, manually, via the admin scripts) takes effect without the
-- user needing to do anything.
create or replace function public.validate_license(p_key text, p_machine_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_license licenses%rowtype;
  v_activation license_activations%rowtype;
begin
  select * into v_license from licenses where key = p_key;
  if not found or v_license.status <> 'active' then
    return jsonb_build_object('ok', false, 'error', 'license_revoked');
  end if;

  select * into v_activation from license_activations
    where license_id = v_license.id and machine_id = p_machine_id;
  if not found or v_activation.revoked then
    return jsonb_build_object('ok', false, 'error', 'activation_revoked');
  end if;

  update license_activations set last_seen_at = now() where id = v_activation.id;
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.activate_license(text, text) to anon, authenticated;
grant execute on function public.validate_license(text, text) to anon, authenticated;
