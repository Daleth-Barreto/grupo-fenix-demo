begin;

create table if not exists public.event_seats (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  ticket_id uuid not null references public.event_tickets(id) on delete restrict,
  zone text not null,
  row_number integer not null check (row_number between 1 and 50),
  seat_number integer not null check (seat_number between 1 and 60),
  blocked boolean not null default false,
  unique (event_id, zone, row_number, seat_number)
);
alter table public.event_seats enable row level security;
create index if not exists event_seats_ticket_idx on public.event_seats(ticket_id);
create unique index if not exists orders_active_seat_idx
  on public.orders ((metadata->>'seat_id'))
  where metadata ? 'seat_id' and status in ('pendiente', 'pagado');

create or replace function public.list_event_seats(p_event uuid)
returns table (id uuid, ticket_id uuid, zone text, row_number integer, seat_number integer, status text)
language sql stable security definer set search_path = ''
as $$
  select s.id, s.ticket_id, s.zone, s.row_number, s.seat_number,
    case when o.status = 'pagado' then 'vendido'
      when o.user_id = auth.uid() then 'propio'
      when o.status = 'pendiente' then 'reservado'
      when s.blocked then 'bloqueado'
      else 'disponible' end
  from public.event_seats s
  left join public.orders o on o.metadata->>'seat_id' = s.id::text
    and o.metadata ? 'seat_id' and o.status in ('pendiente', 'pagado')
    and (o.stripe_session_id is not null or o.created_at >= now() - interval '5 minutes' or o.status = 'pagado')
  where s.event_id = p_event
  order by s.zone, s.row_number, s.seat_number;
$$;

create or replace function public.add_event_seat_zone(
  p_event uuid, p_ticket uuid, p_zone text, p_rows integer, p_seats integer
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin_or_instructor(), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  if p_zone is null or char_length(btrim(p_zone)) not between 1 and 40
    or p_rows is null or p_rows not between 1 and 50
    or p_seats is null or p_seats not between 1 and 60 then
    raise exception 'Especifica una zona, de 1 a 50 filas y de 1 a 60 asientos por fila';
  end if;
  perform 1 from public.events where id = p_event for update;
  perform 1 from public.event_tickets where id = p_ticket and event_id = p_event
    and kind = 'admision' and price > 0 for update;
  if not found then raise exception 'Selecciona una entrada de admisión con precio'; end if;
  if exists (select 1 from public.event_seats
             where event_id = p_event and lower(zone) = lower(btrim(p_zone))) then
    raise exception 'Ya existe una zona con ese nombre';
  end if;
  if exists (select 1 from public.orders where metadata->>'ticket_id' = p_ticket::text
             and not (metadata ? 'seat_id') and status in ('pendiente', 'pagado')) then
    raise exception 'Este tipo ya tiene compras sin asiento. Crea un tipo de entrada nuevo';
  end if;
  insert into public.event_seats(event_id, ticket_id, zone, row_number, seat_number)
    select p_event, p_ticket, btrim(p_zone), r, s
    from generate_series(1, p_rows) r cross join generate_series(1, p_seats) s;
end;
$$;

create or replace function public.set_event_seat_block(p_event uuid, p_seat uuid, p_blocked boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin_or_instructor(), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  perform 1 from public.events where id = p_event for update;
  if exists (select 1 from public.orders where metadata->>'seat_id' = p_seat::text
             and status in ('pendiente', 'pagado')
             and (stripe_session_id is not null or created_at >= now() - interval '5 minutes' or status = 'pagado')) then
    raise exception 'El asiento tiene una reserva o venta activa';
  end if;
  update public.event_seats set blocked = p_blocked where event_id = p_event and id = p_seat;
  if not found then raise exception 'Asiento no encontrado'; end if;
end;
$$;

create or replace function public.remove_event_seat_zone(p_event uuid, p_zone text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin_or_instructor(), false) then
    raise exception 'Sin permiso' using errcode = '42501';
  end if;
  perform 1 from public.events where id = p_event for update;
  if exists (
    select 1 from public.event_seats s join public.orders o on o.metadata->>'seat_id' = s.id::text
    where s.event_id = p_event and s.zone = p_zone and o.status in ('pendiente', 'pagado')
  ) then
    raise exception 'La zona tiene reservas o ventas. Sus asientos deben conservarse';
  end if;
  delete from public.event_seats where event_id = p_event and zone = p_zone;
end;
$$;

revoke execute on function public.list_event_seats(uuid),
  public.add_event_seat_zone(uuid, uuid, text, integer, integer),
  public.set_event_seat_block(uuid, uuid, boolean),
  public.remove_event_seat_zone(uuid, text) from public, anon, authenticated;
grant execute on function public.list_event_seats(uuid) to anon, authenticated;
grant execute on function public.add_event_seat_zone(uuid, uuid, text, integer, integer),
  public.set_event_seat_block(uuid, uuid, boolean),
  public.remove_event_seat_zone(uuid, text) to authenticated;

create or replace function public.reserve_event_ticket(
  p_event uuid, p_ticket uuid, p_user uuid, p_price numeric, p_metadata jsonb
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_ticket public.event_tickets%rowtype;
  v_seat public.event_seats%rowtype;
  v_order uuid;
  v_label text;
  v_metadata jsonb := p_metadata - 'seat_id' - 'seat_label';
begin
  perform 1 from public.events where id = p_event for update;
  select * into v_ticket from public.event_tickets
    where event_id = p_event and id = p_ticket for update;

  if not found or v_ticket.sold_out then
    return jsonb_build_object('status', 'agotada');
  end if;
  if v_ticket.price <> p_price or v_ticket.kind <> p_metadata->>'ticket_kind' then
    return jsonb_build_object('status', 'cambio');
  end if;

  if exists (select 1 from public.event_seats where ticket_id = p_ticket) then
    if p_metadata->>'seat_id' is null then
      return jsonb_build_object('status', 'elige_asiento');
    end if;
    select * into v_seat from public.event_seats where event_id = p_event and ticket_id = p_ticket
      and id = (p_metadata->>'seat_id')::uuid and not blocked;
    if not found then return jsonb_build_object('status', 'asiento_ocupado'); end if;
    v_label := format('%s · Fila %s · Asiento %s', v_seat.zone, v_seat.row_number, v_seat.seat_number);
    v_metadata := v_metadata || jsonb_build_object('seat_id', v_seat.id, 'seat_label', v_label);
  elsif p_metadata ? 'seat_id' then
    return jsonb_build_object('status', 'asiento_ocupado');
  elsif v_ticket.capacity is null then
    return jsonb_build_object('status', 'sin_cupo');
  end if;

  update public.orders set status = 'cancelado'
    where status = 'pendiente' and stripe_session_id is null
      and metadata @> jsonb_build_object('event_id', p_event, 'capacity_managed', true)
      and created_at < now() - interval '5 minutes';

  if v_seat.id is not null and exists (
    select 1 from public.orders where metadata->>'seat_id' = v_seat.id::text
      and metadata ? 'seat_id' and status in ('pendiente', 'pagado')
  ) then
    return jsonb_build_object('status', 'asiento_ocupado');
  end if;
  if exists (
    select 1 from public.orders where user_id = p_user and metadata->>'event_id' = p_event::text
      and (status = 'pendiente' or (status = 'pagado' and metadata->>'ticket_kind' = 'admision'))
  ) then
    return jsonb_build_object('status', 'pendiente');
  end if;
  if v_ticket.capacity is not null and (select count(*) from public.orders
        where metadata->>'ticket_id' = p_ticket::text and status in ('pendiente', 'pagado')) >= v_ticket.capacity then
    return jsonb_build_object('status', 'agotada');
  end if;

  insert into public.orders (user_id, amount, currency, status, metadata)
    values (p_user, v_ticket.price, 'mxn', 'pendiente',
      v_metadata || jsonb_build_object('capacity_managed', true))
    returning id into v_order;
  return jsonb_build_object('status', 'reservada', 'order_id', v_order, 'seat_label', v_label);
end;
$$;

commit;
