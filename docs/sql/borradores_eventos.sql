begin;
alter table public.events add column if not exists published boolean not null default true;
drop policy if exists "Eventos publicados o staff" on public.events;
create policy "Eventos publicados o staff" on public.events as restrictive
  for select to anon, authenticated using (
    published or case when (select auth.uid()) is not null
      then coalesce(public.is_admin_or_instructor(), false) else false end
  );

drop policy if exists "Entradas de eventos visibles" on public.event_tickets;
create policy "Entradas de eventos visibles" on public.event_tickets as restrictive
  for select to anon, authenticated using (
    exists (select 1 from public.events e where e.id = event_tickets.event_id)
  );

do $$
begin
  if to_regprocedure('public.list_event_seats_unfiltered(uuid)') is null then
    alter function public.list_event_seats(uuid) rename to list_event_seats_unfiltered;
  end if;
end;
$$;
revoke execute on function public.list_event_seats_unfiltered(uuid) from public, anon, authenticated;

create or replace function public.list_event_seats(p_event uuid)
returns table (id uuid, ticket_id uuid, zone text, row_number integer, seat_number integer, status text)
language sql stable security definer set search_path = ''
as $$
  select seats.* from public.list_event_seats_unfiltered(p_event) seats
  where exists (
    select 1 from public.events e where e.id = p_event
      and (e.published or case when auth.uid() is not null
        then coalesce(public.is_admin_or_instructor(), false) else false end)
  )
  order by seats.zone, seats.row_number, seats.seat_number;
$$;
revoke execute on function public.list_event_seats(uuid) from public, anon, authenticated;
grant execute on function public.list_event_seats(uuid) to anon, authenticated;

create or replace function public.notify_new_event() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.published and (tg_op = 'INSERT' or not old.published) then
    insert into public.notifications (title, body, link, icon)
    values ('Nuevo evento', new.title, '/app/congresos/' || new.id, 'local_activity');
  end if;
  return new;
end;
$$;
revoke execute on function public.notify_new_event() from public, anon, authenticated;
drop trigger if exists events_notify on public.events;
create trigger events_notify after insert or update of published on public.events
  for each row execute function public.notify_new_event();
commit;
