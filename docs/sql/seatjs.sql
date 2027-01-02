begin;
alter table public.events add column if not exists seatjs_enabled boolean not null default false;
alter table public.events add column if not exists wix_event_url text;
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
alter table fenix_seats.tickets add column if not exists sent_at timestamptz;
alter table fenix_seats.tickets add column if not exists claimed_at timestamptz;
insert into fenix_seats.tickets(order_id,place)
select id,p from fenix_seats.orders cross join lateral unnest(seats) p where state='paid'
on conflict do nothing;

-- Solo coordinación de reintentos del comprador. Wix conserva el inventario y el pago.
create table if not exists fenix_seats.wix_pending (
  event_id uuid references public.events(id) on delete cascade,
  buyer uuid not null, attempt uuid not null, seats text[] not null,
  reservation uuid, expires timestamptz not null, primary key(event_id,buyer)
);
revoke all on fenix_seats.wix_pending from public,anon,authenticated;

-- La actualización del congreso y los apartados se serializan en la misma fila.
-- También protege cambios realizados desde el editor general de eventos.
create or replace function fenix_seats.guard_channel() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.seatjs_enabled and nullif(new.wix_event_url,'') is not null then
    raise exception 'Selecciona un solo canal de venta';
  end if;
  if (new.seatjs_enabled is distinct from old.seatjs_enabled or
      nullif(new.wix_event_url,'') is distinct from nullif(old.wix_event_url,''))
    and (exists(select 1 from fenix_seats.orders where event_id=old.id and state<>'released')
      or exists(select 1 from fenix_seats.wix_pending where event_id=old.id and expires>now()))
  then raise exception 'Canal con pedidos activos'; end if;
  return new;
end $$;
drop trigger if exists fenix_guard_channel on public.events;
create trigger fenix_guard_channel before update of seatjs_enabled,wix_event_url on public.events
for each row execute function fenix_seats.guard_channel();

create or replace function public.fenix_seatjs(token text, operation text, eid uuid, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  current_map fenix_seats.maps;
  pending fenix_seats.wix_pending;
  item fenix_seats.orders;
  selected text[];
  mails jsonb;
begin
  if not exists (select 1 from fenix_seats.settings where digest=encode(sha256(convert_to(token,'UTF8')),'hex')) then
    raise exception 'Sin permiso';
  end if;
  if operation='mail' then
    with claimed as (
      update fenix_seats.tickets t set claimed_at=now() from fenix_seats.orders o
      where t.order_id=o.id and o.event_id=eid and o.id=(args->>'id')::uuid
        and o.session_id=args->>'session' and o.state='paid'
        and t.sent_at is null and (t.claimed_at is null or t.claimed_at < now()-interval '2 minutes')
      returning t.code,coalesce(o.labels->>t.place,t.place) as place
    ) select coalesce(jsonb_agg(to_jsonb(c)),'[]') into mails from claimed c;
    return mails;
  elsif operation='mail_done' then
    update fenix_seats.tickets t set sent_at=case when (args->>'sent')::boolean then now() end, claimed_at=null
    from fenix_seats.orders o where o.id=t.order_id and o.event_id=eid and o.id=(args->>'id')::uuid
      and t.code=(args->>'code')::uuid and t.sent_at is null;
    return '{}'::jsonb;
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
  if operation in ('hold','wix_begin') and not exists(
    select 1 from public.events where id=eid and seatjs_enabled and nullif(wix_event_url,'') is null
  ) then raise exception 'Versión distinta'; end if;
  select * into current_map from fenix_seats.maps where event_id=eid;
  update fenix_seats.orders set state='released' where event_id=eid and state='held'
    and session_id is null and created_at < now()-interval '5 minutes';
  if operation in ('wix_simple_begin','wix_begin','wix_attach','wix_clear','wix_lookup','save') then
    delete from fenix_seats.wix_pending where event_id=eid and expires<=now();
  end if;
  if operation in ('wix_simple_begin','wix_begin','wix_lookup') then
    if operation='wix_simple_begin' then
      if not exists(select 1 from public.events where id=eid and published and not seatjs_enabled
        and rtrim(split_part(wix_event_url,'#',1),'/')=rtrim(args->>'url','/')
        and nullif(wix_event_url,'') is not null)
        then raise exception 'Versión distinta'; end if;
    elsif current_map.revision is distinct from (args->>'revision')::int or
       current_map.design->>'cobro'='stripe' or
       nullif(current_map.design#>>'{wix,eventId}','') is null then raise exception 'Versión distinta'; end if;
    select * into pending from fenix_seats.wix_pending where event_id=eid and buyer=(args->>'buyer')::uuid;
    if found or operation='wix_lookup' then return coalesce(to_jsonb(pending),'{}'::jsonb); end if;
    insert into fenix_seats.wix_pending(event_id,buyer,attempt,seats,expires)
      values(eid,(args->>'buyer')::uuid,(args->>'attempt')::uuid,array(select jsonb_array_elements_text(args->'seats')),now()+interval '90 seconds')
      returning * into pending;
    return to_jsonb(pending);
  elsif operation='wix_attach' then
    update fenix_seats.wix_pending set reservation=(args->>'reservation')::uuid,expires=(args->>'expires')::timestamptz
      where event_id=eid and buyer=(args->>'buyer')::uuid and attempt=(args->>'attempt')::uuid and reservation is null;
    if not found then raise exception 'Apartado vencido'; end if;
    return '{}'::jsonb;
  elsif operation='wix_clear' then
    delete from fenix_seats.wix_pending where event_id=eid and buyer=(args->>'buyer')::uuid and attempt=(args->>'attempt')::uuid;
    return '{}'::jsonb;
  elsif operation='save' then
    if exists(select 1 from fenix_seats.wix_pending where event_id=eid) then raise exception 'Hay apartados activos'; end if;
    if coalesce(current_map.revision,0) is distinct from (args->>'revision')::int then raise exception 'Versión distinta'; end if;
    if exists(select 1 from fenix_seats.orders where event_id=eid and state='held') then raise exception 'Hay apartados activos'; end if;
    -- Las referencias de pedidos pagados pertenecen a esta geometría. No aceptar
    -- otra identidad para la misma butaca, incluso con dos admins simultáneos.
    if exists(select 1 from fenix_seats.orders where event_id=eid and state='paid') and
       (current_map.design->'plano' is distinct from args->'design'->'plano'
        or current_map.design->'plano' is null
        or current_map.design->>'cobro' is distinct from args#>>'{design,cobro}'
        or current_map.design#>>'{wix,eventId}' is distinct from args#>>'{design,wix,eventId}') then
      raise exception 'Plano con ventas: solo puedes cambiar precios y bloqueos';
    end if;
    insert into fenix_seats.maps(event_id,design) values(eid,args->'design')
    on conflict(event_id) do update set design=excluded.design,revision=fenix_seats.maps.revision+1
    returning * into current_map;
    return jsonb_build_object('revision',current_map.revision);
  elsif operation='load' then
    return jsonb_build_object('revision',coalesce(current_map.revision,0),'design',current_map.design,
      'orders',coalesce((select jsonb_agg(to_jsonb(o)) from fenix_seats.orders o where event_id=eid and state <> 'released'),'[]'));
  elsif operation='hold' then
    if current_map.revision is null or current_map.revision is distinct from (args->>'revision')::int then raise exception 'Versión distinta'; end if;
    select array_agg(s) into selected from jsonb_array_elements_text(args->'seats') s;
    if jsonb_typeof(current_map.design->'wix')='object' or exists(
      select 1 from jsonb_array_elements(current_map.design->'plano'->'zonas') z where z->>'clave' like 'wix-%'
    ) then
      -- Sólo el servidor que comprobó el cierre y la ocupación puede apartar.
      if current_map.design->>'cobro' is distinct from 'stripe'
        or nullif(args->>'closedEvent','') is null
        or current_map.design#>>'{wix,eventId}' is distinct from args->>'closedEvent'
        or jsonb_typeof(args->'occupied') is distinct from 'array'
        or (args->'occupied') ?| selected
        or exists(select 1 from fenix_seats.wix_pending where event_id=eid and expires>now())
      then raise exception 'Reserva exclusiva en Wix'; end if;
    end if;
    if (current_map.design->'blocked') ?| selected then raise exception 'Lugar apartado o bloqueado'; end if;
    if coalesce(cardinality(selected),0) not between 1 and 8
      or cardinality(selected) <> (select count(distinct s) from unnest(selected) s) then
      raise exception 'Selección inválida';
    end if;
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
