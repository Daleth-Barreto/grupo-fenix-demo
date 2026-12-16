begin;

create or replace function public.stamp_live_transition()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'en_vivo' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.started_at := now();
    new.ended_at := null;
  elsif new.status in ('finalizado', 'cancelado')
    and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    new.ended_at := coalesce(new.ended_at, now());
  end if;
  return new;
end;
$$;

drop trigger if exists stamp_live_transition on public.lives;
create trigger stamp_live_transition before insert or update of status on public.lives
  for each row execute function public.stamp_live_transition();

commit;
