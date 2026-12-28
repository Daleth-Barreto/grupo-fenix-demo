begin;
alter table public.events add column if not exists seatjs_enabled boolean not null default false;
create schema if not exists fenix_seats;
revoke all on schema fenix_seats from public, anon, authenticated;
create table if not exists fenix_seats.settings (id boolean primary key default true check(id), digest text not null);
create table if not exists fenix_seats.maps (
  event_id uuid primary key references public.events(id) on delete cascade,
  revision int not null default 1, design jsonb not null
);
create table if not exists fenix_seats.orders (
  id uuid primary key default gen_random_uuid(), event_id uuid not null references fenix_seats.maps(event_id) on delete cascade,
  buyer uuid not null, seats text[] not null, total int not null, session_id text unique,
  state text not null default 'held' check(state in ('held','paid','released')),
  created_at timestamptz not null default now()
);
create index if not exists seatjs_event_orders on fenix_seats.orders(event_id,state);
alter table fenix_seats.orders add column if not exists labels jsonb not null default '{}';
create index if not exists seatjs_buyer on fenix_seats.orders(buyer,state);
create table if not exists fenix_seats.tickets (
  code uuid primary key default gen_random_uuid(),
  order_id uuid not null references fenix_seats.orders(id) on delete cascade,
  place text not null, unique(order_id,place)
);
insert into fenix_seats.tickets(order_id,place)
select id,p from fenix_seats.orders cross join lateral unnest(seats) p where state='paid'
on conflict do nothing;

create or replace function public.fenix_seatjs(token text, operation text, eid uuid, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_map fenix_seats.maps;
  item fenix_seats.orders;
  selected text[];
begin
  if not exists (select 1 from fenix_seats.settings where digest=encode(sha256(convert_to(token,'UTF8')),'hex')) then
    raise exception 'Sin permiso';
  end if;
  if operation='wallet' then
    return jsonb_build_object(
      'pending',coalesce((select jsonb_agg(to_jsonb(o)) from fenix_seats.orders o
        where o.buyer=(args->>'buyer')::uuid and o.state='held' and session_id is not null),'[]'),
      'tickets',coalesce((select jsonb_agg(jsonb_build_object(
        'code',t.code,'place',coalesce(o.labels->>t.place,t.place),'title',e.title,
        'date',e.start_date,'location',e.location) order by o.created_at desc,t.place)
        from fenix_seats.orders o join fenix_seats.tickets t on t.order_id=o.id
        join public.events e on e.id=o.event_id
        where o.buyer=(args->>'buyer')::uuid and o.state='paid'),'[]')
    );
  end if;
  perform 1 from public.events where id=eid for update;
  if not found then raise exception 'Evento inexistente'; end if;
  select * into current_map from fenix_seats.maps where event_id=eid;
  update fenix_seats.orders set state='released' where event_id=eid and state='held'
    and session_id is null and created_at < now()-interval '5 minutes';
  if operation='save' then
    if coalesce(current_map.revision,0) <> (args->>'revision')::int then raise exception 'Versión distinta'; end if;
    if exists(select 1 from fenix_seats.orders where event_id=eid and state='held') then raise exception 'Hay apartados activos'; end if;
    insert into fenix_seats.maps(event_id,design) values(eid,args->'design')
    on conflict(event_id) do update set design=excluded.design,revision=fenix_seats.maps.revision+1
    returning * into current_map;
    return jsonb_build_object('revision',current_map.revision);
  elsif operation='load' then
    return jsonb_build_object('revision',coalesce(current_map.revision,0),'design',current_map.design,
      'orders',coalesce((select jsonb_agg(to_jsonb(o)) from fenix_seats.orders o where event_id=eid and state <> 'released'),'[]'));
  elsif operation='hold' then
    if current_map.revision is distinct from (args->>'revision')::int then raise exception 'Versión distinta'; end if;
    select array_agg(s) into selected from jsonb_array_elements_text(args->'seats') s;
    if exists(select 1 from fenix_seats.orders where event_id=eid and state <> 'released' and seats && selected)
      or (select count(*) from fenix_seats.orders where event_id=eid and buyer=(args->>'buyer')::uuid and state='held') >= 2
      then raise exception 'Lugar apartado o límite de apartados'; end if;
    insert into fenix_seats.orders(event_id,buyer,seats,total,labels)
    values(eid,(args->>'buyer')::uuid,selected,(args->>'total')::int,coalesce(args->'labels','{}')) returning * into item;
    return to_jsonb(item);
  elsif operation='attach' then
    update fenix_seats.orders set session_id=args->>'session' where id=(args->>'id')::uuid and event_id=eid
      and state='held' and session_id is null;
    if not found then raise exception 'Apartado vencido'; end if;
  elsif operation in ('paid','released') then
    update fenix_seats.orders set state=operation where id=(args->>'id')::uuid and event_id=eid and state='held'
      and session_id is not distinct from (args->>'session')
      and (operation='released' or session_id like 'cs_test_%') returning * into item;
    if found and operation='paid' then
      insert into fenix_seats.tickets(order_id,place)
        select item.id,unnest(item.seats) on conflict do nothing;
    end if;
  else raise exception 'Operación inválida';
  end if;
  return '{}'::jsonb;
end $$;
revoke all on function public.fenix_seatjs(text,text,uuid,jsonb) from public;
grant execute on function public.fenix_seatjs(text,text,uuid,jsonb) to anon,authenticated;
commit;
