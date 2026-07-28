-- Run this once in the Supabase SQL Editor (Dashboard → SQL Editor → New query).
-- Stores each user's AI provider API keys, encrypted at the application layer (AES-256-GCM)
-- before they ever reach the database — the encryption key lives only in the server's
-- CONFIG_ENCRYPTION_KEY env var, never in Supabase, so a DB leak alone doesn't expose usable keys.

create table if not exists public.user_api_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  gemini_api_key text default '',
  elevenlabs_api_key text default '',
  huggingface_api_key text default '',
  deepseek_api_key text default '',
  updated_at timestamptz not null default now()
);

alter table public.user_api_keys enable row level security;

-- The app server uses the service-role key (which bypasses RLS) and always filters by the
-- caller's own verified user id, so these policies are defense-in-depth for any future
-- client-side/anon-key access, not the primary access control.
drop policy if exists "user can read own keys" on public.user_api_keys;
create policy "user can read own keys" on public.user_api_keys
  for select using (auth.uid() = user_id);

drop policy if exists "user can insert own keys" on public.user_api_keys;
create policy "user can insert own keys" on public.user_api_keys
  for insert with check (auth.uid() = user_id);

drop policy if exists "user can update own keys" on public.user_api_keys;
create policy "user can update own keys" on public.user_api_keys
  for update using (auth.uid() = user_id);
