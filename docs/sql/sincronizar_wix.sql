-- Sincronización automática de congresos desde Wix Events.
-- El servidor lee Wix con WIX_API_KEY y entrega aquí la lista ya convertida.
-- Solo se llama con SEATJS_SERVER_KEY (misma llave del servidor que usa el plano de asientos).
begin;
alter table public.events add column if not exists wix_event_id uuid;
create unique index if not exists events_wix_event_id_key on public.events(wix_event_id);

create or replace function public.fenix_wix_events_sync(token text, items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  it jsonb; wid uuid; eid uuid; creados int := 0; actualizados int := 0; enlazados int := 0; ocultados int := 0;
  norm text;
begin
  if not exists(select 1 from fenix_seats.settings where digest=encode(sha256(convert_to(token,'UTF8')),'hex')) then
    raise exception 'Sin permiso';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 200 then
    raise exception 'Lista inválida';
  end if;
  for it in select value from jsonb_array_elements(items) loop
    wid := (it->>'wix_event_id')::uuid;
    if wid is null or nullif(trim(it->>'title'),'') is null then continue; end if;

    -- Cancelado en Wix: se oculta en la app, nunca se borra.
    if coalesce((it->>'canceled')::boolean,false) then
      update public.events set published=false, updated_at=now() where wix_event_id=wid and published;
      if found then ocultados := ocultados + 1; end if;
      continue;
    end if;

    select id into eid from public.events where wix_event_id=wid;
    if eid is null then
      -- Congreso que ya existía en la app sin enlace: se liga si hay exactamente uno con el mismo título,
      -- o, si no, uno que empiece el mismo día y cuyo título contenga al otro.
      norm := lower(regexp_replace(trim(it->>'title'),'\s+',' ','g'));
      if (select count(*) from public.events where wix_event_id is null and lower(regexp_replace(trim(title),'\s+',' ','g'))=norm) = 1 then
        update public.events set wix_event_id=wid where wix_event_id is null and lower(regexp_replace(trim(title),'\s+',' ','g'))=norm
          returning id into eid;
        enlazados := enlazados + 1;
      elsif nullif(it->>'start_date','') is not null and (select count(*) from public.events where wix_event_id is null
          and start_date=(it->>'start_date')::date
          and (lower(regexp_replace(trim(title),'\s+',' ','g')) like '%'||norm||'%' or norm like '%'||lower(regexp_replace(trim(title),'\s+',' ','g'))||'%')) = 1 then
        -- Mismo día de inicio y un título contiene al otro (p. ej. «1er. Encuentro…» y «Encuentro…»).
        update public.events set wix_event_id=wid where wix_event_id is null and start_date=(it->>'start_date')::date
          and (lower(regexp_replace(trim(title),'\s+',' ','g')) like '%'||norm||'%' or norm like '%'||lower(regexp_replace(trim(title),'\s+',' ','g'))||'%')
          returning id into eid;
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
        nullif(it->>'wix_event_url',''), wid, false);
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
    eid := null;
  end loop;
  return jsonb_build_object('creados',creados,'actualizados',actualizados,'enlazados',enlazados,'ocultados',ocultados);
end $$;
revoke all on function public.fenix_wix_events_sync(text,jsonb) from public;
grant execute on function public.fenix_wix_events_sync(text,jsonb) to anon;
commit;
