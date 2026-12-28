begin;

alter table public.event_tickets
  add column if not exists capacity integer check (capacity >= 0);

create index if not exists orders_ticket_capacity_idx
  on public.orders ((metadata->>'ticket_id'))
  where status in ('pendiente', 'pagado');

-- El congreso serializa las reservas, incluso entre distintos tipos de entrada.
create or replace function public.reserve_event_ticket(
  p_event uuid, p_ticket uuid, p_user uuid, p_price numeric, p_metadata jsonb
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_ticket public.event_tickets%rowtype;
  v_order uuid;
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
  if v_ticket.capacity is null then
    return jsonb_build_object('status', 'sin_cupo');
  end if;

  -- Solo se recuperan reservas que nunca se entregaron a un comprador.
  -- Una sesión vinculada conserva su lugar hasta que Stripe confirma su cierre.
  update public.orders set status = 'cancelado'
    where status = 'pendiente' and stripe_session_id is null
      and metadata @> jsonb_build_object('event_id', p_event, 'capacity_managed', true)
      and created_at < now() - interval '5 minutes';

  if exists (
    select 1 from public.orders
      where user_id = p_user and status = 'pendiente'
        and metadata->>'event_id' = p_event::text
  ) then
    return jsonb_build_object('status', 'pendiente');
  end if;

  if (select count(*) from public.orders
        where metadata->>'ticket_id' = p_ticket::text
          and status in ('pendiente', 'pagado')) >= v_ticket.capacity then
    return jsonb_build_object('status', 'agotada');
  end if;

  insert into public.orders (user_id, amount, currency, status, metadata)
    values (p_user, v_ticket.price, 'mxn', 'pendiente',
      p_metadata || jsonb_build_object('capacity_managed', true))
    returning id into v_order;

  return jsonb_build_object('status', 'reservada', 'order_id', v_order);
end;
$$;

revoke execute on function public.reserve_event_ticket(uuid, uuid, uuid, numeric, jsonb)
  from public, anon, authenticated;
grant execute on function public.reserve_event_ticket(uuid, uuid, uuid, numeric, jsonb)
  to service_role;

commit;
