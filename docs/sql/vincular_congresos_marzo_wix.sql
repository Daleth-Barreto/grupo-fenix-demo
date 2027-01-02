-- Cambio de canal de venta para dos fichas existentes. No modifica published.
-- Los boletos locales quedan conservados, fuera del checkout mientras se usa Wix.
begin;
do $$
declare
  x record;
  base constant text := 'https://www.eventosgrupofenix.com/event-details/';
begin
  perform pg_advisory_xact_lock(83172213);
  for x in select * from (values
    ('58472112-858a-43a2-b9dc-d677cbe94c20'::uuid,'3a0d23e8-fbda-4bae-ad15-f972207cb16a'::uuid,
      '1er-congreso-nacional-de-psicooncologia-1','626e813f-d055-478a-abfd-60e7cbc29d99',
      '72f22367-1052-49ff-8d2d-2819bec54ba5','ae5898a6-2ba5-4ccb-bb28-41e385817ae9'),
    ('08cd27d7-3016-46dc-84b5-2614c33b77d5','bae0c2dc-4a77-4a33-b22c-820cec4219cc',
      '2do-congreso-nacional-de-tanatologia','f8c635b0-8fdf-450e-a4da-a7713340b09c',
      '1da212af-a08a-4c24-82eb-865ccb0b16b1','4a2b5e35-b179-409c-a034-0b809748b648')
  ) as fichas(eid,wid,slug,anticipo,hotel,acceso) loop
    if exists(select 1 from public.events where id=x.eid and wix_event_id=x.wid
      and wix_event_url=base||x.slug and wix_tarifas is not null) then continue; end if;
    update public.events e set wix_event_url=base||x.slug, price=2250, updated_at=now(),
      wix_tarifas=jsonb_build_array(
        jsonb_build_object('id',x.anticipo,'name','RESERVACIÓN','price',500,'deposit',true,
          'options','[]'::jsonb,'fee',true,'status','SALE_STARTED'),
        jsonb_build_object('id',x.acceso,'name','SOLO ADMISIÓN','price',2250,'deposit',false,
          'options','[]'::jsonb,'fee',true,'status','SALE_STARTED'),
        jsonb_build_object('id',x.hotel,'name','HOTEL SUBSEDE + ACCESO','price',5300,'deposit',false,
          'options','[{"name":"HAB. CUÁDRUPLE","price":5300},{"name":"HAB. DOBLE","price":6500}]'::jsonb,
          'fee',true,'status','SALE_STARTED'))
    where e.id=x.eid and e.wix_event_id=x.wid and e.start_date='2027-03-18'
      and not e.seatjs_enabled and e.wix_event_url is null and e.wix_tarifas is null
      and not exists(select 1 from public.enrollments where event_id=e.id)
      and not exists(select 1 from public.event_seats where event_id=e.id)
      and not exists(select 1 from fenix_seats.orders where event_id=e.id);
    if not found then raise exception 'Revisar ficha y compras de % antes de cambiar el canal',x.eid; end if;
  end loop;
end $$;
commit;
