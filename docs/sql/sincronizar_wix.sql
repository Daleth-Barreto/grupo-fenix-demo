-- Sincronización automática de congresos desde Wix Events.
-- El servidor lee Wix con WIX_API_KEY y entrega aquí la lista ya convertida.
-- Solo se llama con SEATJS_SERVER_KEY (misma llave del servidor que usa el plano de asientos).
begin;
alter table public.events add column if not exists wix_event_id uuid;
alter table public.events add column if not exists wix_tarifas jsonb;
alter table fenix_seats.maps add column if not exists wix_sync_revision int;
create unique index if not exists events_wix_event_id_key on public.events(wix_event_id);

-- Coincidencia literal por palabras completas, sin comodines LIKE.
create or replace function fenix_seats.mismo_titulo(a text,b text)
returns boolean language sql immutable strict set search_path='' as $$
  with nombres as (
    select lower(trim(regexp_replace(a,'\s+',' ','g'))) x,
           lower(trim(regexp_replace(b,'\s+',' ','g'))) y
  )
  select x<>'' and y<>'' and (x=y or
    (least(length(x),length(y))>=8 and
      (strpos(' '||x||' ',' '||y||' ')>0 or strpos(' '||y||' ',' '||x||' ')>0)))
  from nombres
$$;
revoke all on function fenix_seats.mismo_titulo(text,text) from public;

create or replace function public.fenix_wix_events_sync(token text, items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  it jsonb; wid uuid; eid uuid; creados int := 0; actualizados int := 0; enlazados int := 0; ocultados int := 0;
  candidatos uuid[]; enlace text; revisar text[] := '{}';
  planos int := 0; tarifas int := 0; pendientes int := 0;
  anterior fenix_seats.maps; ficha public.events; nuevo jsonb; minimo numeric;
begin
  if not exists(select 1 from fenix_seats.settings where digest=encode(sha256(convert_to(token,'UTF8')),'hex')) then
    raise exception 'Sin permiso';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then
    raise exception 'Lista inválida';
  end if;
  perform pg_advisory_xact_lock(83172213);
  for it in select value from jsonb_array_elements(items) loop
    wid := (it->>'wix_event_id')::uuid;
    if wid is null or nullif(trim(it->>'title'),'') is null then continue; end if;

    -- Cancelado en Wix: se oculta en la app, nunca se borra.
    if coalesce((it->>'canceled')::boolean,false) then
      update public.events set published=false, updated_at=now() where wix_event_id=wid and published;
      if found then ocultados := ocultados + 1; end if;
      continue;
    end if;

    select id into eid from public.events where wix_event_id=wid for update;
    if eid is null then
      -- Los identificadores y la URL tienen prioridad. Una colisión requiere revisión.
      enlace := rtrim(split_part(nullif(it->>'wix_event_url',''),'#',1),'/');
      select array_agg(e.id) into candidatos
        from public.events e left join fenix_seats.maps m on m.event_id=e.id
        where e.id=(it->>'app_id')::uuid or m.design#>>'{wix,eventId}'=wid::text
           or rtrim(split_part(e.wix_event_url,'#',1),'/')=enlace;

      if candidatos is null and it->>'app_id' is null then
        -- Un nombre nunca basta por sí solo. Si hay otro enlace se revisa abajo.
        select array_agg(e.id) into candidatos
          from public.events e
          where e.start_date=nullif(it->>'start_date','')::date
            and lower(e.category::text)='congreso' and e.wix_event_id is null
            and fenix_seats.mismo_titulo(e.title,it->>'title');
        -- Evitar que el orden de la lista decida cuál de dos eventos se queda con la ficha.
        if cardinality(candidatos)=1 and exists(
          select 1 from public.events e cross join jsonb_array_elements(items) otro
          where e.id=candidatos[1] and (otro->>'wix_event_id')::uuid<>wid
            and not coalesce((otro->>'canceled')::boolean,false)
            and ((otro->>'app_id')::uuid=e.id or
              (otro->>'start_date'=it->>'start_date' and fenix_seats.mismo_titulo(e.title,otro->>'title')))
        ) then
          revisar := array_append(revisar,it->>'title');
          continue;
        end if;
      end if;

      if candidatos is not null or it->>'app_id' is not null then
        if cardinality(candidatos)=1 then
          select e.id into eid from public.events e left join fenix_seats.maps m on m.event_id=e.id
            where e.id=candidatos[1] and e.wix_event_id is null
              and (it->>'app_id' is null or e.id=(it->>'app_id')::uuid)
              and coalesce(m.design#>>'{wix,eventId}',wid::text)=wid::text
              and (nullif(e.wix_event_url,'') is null or rtrim(split_part(e.wix_event_url,'#',1),'/')=enlace)
            for update of e;
        end if;
        if eid is null then
          revisar := array_append(revisar,it->>'title');
          continue;
        end if;
        update public.events set wix_event_id=wid where id=eid;
        enlazados := enlazados + 1;
      end if;
    end if;

    if eid is null then
      -- Nuevo: entra como borrador para que el admin lo revise (no manda avisos).
      insert into public.events(title,description,category,modality,start_date,end_date,location,venue_name,cover_image,wix_event_url,wix_event_id,published)
      values(trim(it->>'title'), nullif(it->>'description',''), 'congreso',
        coalesce(nullif(it->>'modality',''),'presencial')::public.event_modality,
        nullif(it->>'start_date','')::date, nullif(it->>'end_date','')::date,
        nullif(it->>'location',''), nullif(it->>'venue_name',''), nullif(it->>'cover_image',''),
        nullif(it->>'wix_event_url',''), wid, false) returning id into eid;
      creados := creados + 1;
    else
      -- Wix manda en título y fechas. Lugar, recinto, descripción e imagen solo si la app no tiene.
      -- El enlace de venta (wix_event_url) y lo propio de la app (precios, plano, «incluye») no se tocan.
      update public.events e set
        title = trim(it->>'title'),
        start_date = coalesce(nullif(it->>'start_date','')::date, e.start_date),
        end_date = coalesce(nullif(it->>'end_date','')::date, e.end_date),
        location = coalesce(nullif(e.location,''), nullif(it->>'location','')),
        venue_name = coalesce(nullif(e.venue_name,''), nullif(it->>'venue_name','')),
        description = coalesce(nullif(e.description,''), nullif(it->>'description','')),
        cover_image = coalesce(nullif(e.cover_image,''), nullif(it->>'cover_image','')),
        updated_at = now()
      where e.id = eid and (
        e.title is distinct from trim(it->>'title')
        or e.start_date is distinct from coalesce(nullif(it->>'start_date','')::date, e.start_date)
        or e.end_date is distinct from coalesce(nullif(it->>'end_date','')::date, e.end_date)
        or (nullif(e.location,'') is null and nullif(it->>'location','') is not null)
        or (nullif(e.venue_name,'') is null and nullif(it->>'venue_name','') is not null)
        or (nullif(e.description,'') is null and nullif(it->>'description','') is not null)
        or (nullif(e.cover_image,'') is null and nullif(it->>'cover_image','') is not null));
      if found then actualizados := actualizados + 1; end if;
    end if;

    select * into ficha from public.events where id=eid for update;
    select * into anterior from fenix_seats.maps where event_id=eid for update;
    nuevo := it->'design';
    if nuevo is not null then
      -- Misma exclusión que fenix_seatjs. Un editor incrementa revision al guardar.
      if anterior.design#>>'{wix,importedAt}' is not null and (
         coalesce(nuevo#>>'{wix,importedAt}','') < (anterior.design#>>'{wix,importedAt}')
         or (nuevo#>>'{wix,importedAt}' = anterior.design#>>'{wix,importedAt}'
             and nuevo#>'{wix,occupied}' is distinct from anterior.design#>'{wix,occupied}')) then
        pendientes := pendientes + 1;
      elsif anterior.design = nuevo then
        null; -- Una segunda lectura idéntica no requiere revisión.
      elsif nuevo#>>'{wix,eventId}' is distinct from wid::text
        or nuevo#>>'{wix,sourceUrl}' is distinct from it->>'wix_event_url'
        or nuevo ? 'cobro'
        or (anterior.event_id is null and
          (ficha.seatjs_enabled or nullif(ficha.wix_event_url,'') is null or
           rtrim(split_part(ficha.wix_event_url,'#',1),'/')<>rtrim(it->>'wix_event_url','/')))
        or (anterior.event_id is not null and
          (not ficha.seatjs_enabled or anterior.revision is distinct from anterior.wix_sync_revision
           or (jsonb_array_length(anterior.design#>'{wix,occupied}')>0
               and anterior.design->'plano' is distinct from nuevo->'plano')
           or anterior.design#>>'{wix,eventId}' is distinct from wid::text or anterior.design ? 'cobro'))
        or exists(select 1 from fenix_seats.orders where event_id=eid and state<>'released')
        or exists(select 1 from fenix_seats.wix_pending where event_id=eid and expires>now())
      then
        -- Plano protegido por edición o compras. Solo refrescar ocupación cuando
        -- todos los identificadores, filas, números y zonas siguen correspondiendo.
        -- No cambiar la revisión del editor ni invalidar una reserva en curso.
        if ficha.seatjs_enabled and anterior.design#>>'{wix,eventId}'=wid::text
          and nuevo#>>'{wix,eventId}'=wid::text
          and anterior.design#>>'{wix,sourceUrl}'=it->>'wix_event_url'
          and nuevo#>>'{wix,sourceUrl}'=it->>'wix_event_url'
          and not (anterior.design ? 'cobro' or nuevo ? 'cobro')
          and jsonb_typeof(nuevo#>'{wix,occupied}')='array'
          and nuevo#>>'{wix,importedAt}' is not null
          and (with lugares as (
            select origen, s->>0 as id, f->>'zona' as zona, f->>'seccion' as seccion,
                   f->>'fila' as fila, s->>1 as numero
            from (values (0,anterior.design),(1,nuevo)) d(origen,doc)
            cross join lateral jsonb_array_elements(doc#>'{plano,filas}') f
            cross join lateral jsonb_array_elements(f->'asientos') s
          )
          select exists(select 1 from lugares)
            and not exists(select 1 from lugares group by id,zona,seccion,fila,numero
              having id is null or count(*)<>2 or count(distinct origen)<>2)
            and not exists(select 1 from jsonb_array_elements_text(nuevo#>'{wix,occupied}') o(id)
              where not exists(select 1 from lugares l where l.id=o.id)))
        then
          update fenix_seats.maps set design=jsonb_set(
            jsonb_set(design,'{wix,occupied}',nuevo#>'{wix,occupied}'),
            '{wix,importedAt}',nuevo#>'{wix,importedAt}') where event_id=eid;
          if anterior.design#>'{wix,occupied}' is distinct from nuevo#>'{wix,occupied}' then
            planos := planos + 1;
          end if;
        else
          pendientes := pendientes + 1;
        end if;
      elsif (anterior.design #- '{wix,importedAt}') is distinct from (nuevo #- '{wix,importedAt}') then
        insert into fenix_seats.maps(event_id,design,wix_sync_revision) values(eid,nuevo,1)
        on conflict(event_id) do update set design=excluded.design,
          revision=fenix_seats.maps.revision+1,wix_sync_revision=fenix_seats.maps.revision+1;
        update public.events set seatjs_enabled=true,wix_event_url=null,updated_at=now() where id=eid;
        planos := planos + 1;
      elsif nuevo#>>'{wix,importedAt}' is not null then
        -- Una lectura idéntica más reciente también impide aplicar una respuesta atrasada.
        update fenix_seats.maps set design=jsonb_set(design,'{wix,importedAt}',nuevo#>'{wix,importedAt}')
          where event_id=eid;
      end if;
    end if;
    -- Tarifas informativas de Wix. No crear inventario paralelo de Stripe.
    if jsonb_typeof(it->'tarifas')='array' and (
      (nullif(ficha.wix_event_url,'') is not null and rtrim(split_part(ficha.wix_event_url,'#',1),'/')=rtrim(it->>'wix_event_url','/')) or
      (ficha.seatjs_enabled and anterior.design#>>'{wix,eventId}'=wid::text and not anterior.design ? 'cobro')
    ) then
      tarifas := tarifas + jsonb_array_length(it->'tarifas');
      select min((t->>'price')::numeric) into minimo from jsonb_array_elements(it->'tarifas') t where t->>'status'='SALE_STARTED' and not coalesce((t->>'deposit')::boolean,false);
      update public.events set wix_tarifas=it->'tarifas',price=coalesce(minimo,price),updated_at=now()
        where id=eid and (wix_tarifas is distinct from it->'tarifas' or price is distinct from coalesce(minimo,price));
    end if;
    eid := null;
  end loop;
  return jsonb_build_object('revisar',revisar,'planos',planos,'pendientes',pendientes,'tarifas',tarifas,'creados',creados,'actualizados',actualizados,'enlazados',enlazados,'ocultados',ocultados);
end $$;
revoke all on function public.fenix_wix_events_sync(text,jsonb) from public;
grant execute on function public.fenix_wix_events_sync(text,jsonb) to anon;
commit;
