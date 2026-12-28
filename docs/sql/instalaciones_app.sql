begin;

create table if not exists public.app_installations (
  user_id uuid not null references auth.users(id) on delete cascade,
  installation_id uuid not null,
  platform text not null check (platform in ('web', 'ios', 'android')),
  app_version text check (char_length(app_version) between 1 and 64),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, installation_id)
);

alter table public.app_installations enable row level security;
revoke all on public.app_installations from public, anon, authenticated;
grant select on public.app_installations to authenticated;
drop policy if exists "Ver instalaciones propias" on public.app_installations;
create policy "Ver instalaciones propias" on public.app_installations
  for select to authenticated using ((select auth.uid()) = user_id);

create or replace function public.register_app_installation(
  p_user_id uuid, p_installation_id uuid, p_platform text, p_app_version text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or v_user is distinct from p_user_id then
    raise exception 'Se requiere una sesión' using errcode = '42501';
  end if;
  insert into public.app_installations as current_installation
    (user_id, installation_id, platform, app_version)
  values (v_user, p_installation_id, p_platform, p_app_version)
  on conflict (user_id, installation_id) do update
    set last_seen_at = now(), platform = excluded.platform, app_version = excluded.app_version
    where current_installation.last_seen_at < now() - interval '15 minutes'
      or current_installation.platform is distinct from excluded.platform
      or current_installation.app_version is distinct from excluded.app_version;
end;
$$;

revoke execute on function public.register_app_installation(uuid, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.register_app_installation(uuid, uuid, text, text) to authenticated;

commit;
