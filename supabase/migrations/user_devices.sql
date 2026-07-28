-- Framely Studio — device-binding schema, replaces the separate license-key system
-- (licenses.sql). Gates the app using the SAME Supabase login the Next.js app already
-- uses, instead of a standalone serial key — a device just registers itself against the
-- logged-in user's own account, capped at p_max_devices per account.

create table if not exists public.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  machine_id text not null,
  activated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked boolean not null default false,
  unique (user_id, machine_id)
);

alter table public.user_devices enable row level security;

-- No direct table access for authenticated — everything goes through register_device
-- (security definer), which uses auth.uid() from the caller's own JWT so a user can only
-- ever register/see their own devices, and the per-account device limit is enforced
-- atomically server-side instead of trusting the client.

create or replace function public.register_device(p_machine_id text, p_max_devices int default 2)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'not_authenticated');
  end if;

  -- Already registered on this machine — treat as success (re-installs, restarts) and
  -- just bump last_seen_at.
  if exists (
    select 1 from user_devices where user_id = v_uid and machine_id = p_machine_id and not revoked
  ) then
    update user_devices set last_seen_at = now()
      where user_id = v_uid and machine_id = p_machine_id;
    return jsonb_build_object('ok', true);
  end if;

  -- This machine was registered before and got revoked — must reject cleanly here, before
  -- the insert below, since (user_id, machine_id) is unique and a revoked row already
  -- occupies that slot. Without this check the insert hits the unique-violation and the RPC
  -- returns a raw Postgres error instead of a clean device_revoked response.
  if exists (
    select 1 from user_devices where user_id = v_uid and machine_id = p_machine_id and revoked
  ) then
    return jsonb_build_object('ok', false, 'error', 'device_revoked');
  end if;

  select count(*) into v_count from user_devices where user_id = v_uid and not revoked;
  if v_count >= p_max_devices then
    return jsonb_build_object('ok', false, 'error', 'device_limit_reached');
  end if;

  insert into user_devices (user_id, machine_id) values (v_uid, p_machine_id);
  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.register_device(text, int) to authenticated;
