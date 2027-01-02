-- Ejecutar después de seatjs.sql y pedidos_cliente.sql. Reutiliza el token del servidor.
begin;
alter table public.courses add column if not exists wix_course_url text;
create unique index if not exists courses_wix_url_key on public.courses(wix_course_url);

-- La copia anterior permite actualizar solo campos que el administrador no ha cambiado.
create table if not exists fenix_seats.wix_course_sources (
  course_id uuid primary key references public.courses(id) on delete cascade,
  previous jsonb not null
);
revoke all on fenix_seats.wix_course_sources from public, anon, authenticated;

create or replace function fenix_seats.sync_courses(token text, items jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  it jsonb; curso public.courses; previo jsonb;
  creados int:=0; actualizados int:=0; omitidos int:=0;
begin
  if not exists(select 1 from fenix_seats.settings where digest=encode(sha256(convert_to(token,'UTF8')),'hex')) then
    raise exception 'Sin permiso';
  end if;
  if items is null or jsonb_typeof(items)<>'array' or jsonb_array_length(items)>200 then
    raise exception 'Lista inválida';
  end if;
  perform pg_advisory_xact_lock(83172214);
  for it in select value from jsonb_array_elements(items) loop
    if coalesce(it->>'url','') !~ '^https://www\.eventosgrupofenix\.com/(capacitaciones|certificaciones)/[a-zA-Z0-9_%\-]+$'
      or nullif(trim(it->>'title'),'') is null or nullif(trim(it->>'description'),'') is null
      or (it->>'cover_image' is not null and it->>'cover_image' not like 'https://static.wixstatic.com/media/%')
    then raise exception 'Ficha inválida'; end if;

    select * into curso from public.courses where wix_course_url=it->>'url' for update;
    if curso.id is null then
      -- Un curso manual o una URL renombrada requieren revisión. No adoptarlos por título.
      if exists(select 1 from public.courses where
        lower(regexp_replace(trim(title),'\s+',' ','g'))=lower(regexp_replace(trim(it->>'title'),'\s+',' ','g'))) then
        omitidos:=omitidos+1;
        continue;
      end if;
      insert into public.courses(title,description,cover_image,wix_course_url,category,price,published,requires_enrollment)
      values(it->>'title',it->>'description',it->>'cover_image',it->>'url','curso',null,false,true)
      returning * into curso;
      insert into fenix_seats.wix_course_sources values(curso.id,it);
      creados:=creados+1;
    elsif curso.published is not true then
      select previous into previo from fenix_seats.wix_course_sources where course_id=curso.id;
      if previo is null or previo=it then continue; end if;
      update public.courses set
        title=case when title=previo->>'title' then it->>'title' else title end,
        description=case when description=previo->>'description' then it->>'description' else description end,
        cover_image=case when cover_image is not distinct from previo->>'cover_image'
          then coalesce(it->>'cover_image',cover_image) else cover_image end,
        updated_at=now()
      where id=curso.id and (
        (title=previo->>'title' and title is distinct from it->>'title') or
        (description=previo->>'description' and description is distinct from it->>'description') or
        (cover_image is not distinct from previo->>'cover_image' and it->>'cover_image' is not null
         and cover_image is distinct from it->>'cover_image'));
      if found then actualizados:=actualizados+1; end if;
      update fenix_seats.wix_course_sources set previous=it where course_id=curso.id;
    end if;
  end loop;
  return jsonb_build_object('creados',creados,'actualizados',actualizados,'omitidos',omitidos);
end $$;
revoke all on function fenix_seats.sync_courses(text,jsonb) from public, authenticated;
grant execute on function fenix_seats.sync_courses(text,jsonb) to anon;

-- Referencia resuelta al crear la función, sin conceder acceso al esquema privado.
create or replace function public.fenix_wix_courses_sync(token text, items jsonb)
returns jsonb language sql security invoker set search_path=''
return fenix_seats.sync_courses(token,items);
revoke all on function public.fenix_wix_courses_sync(text,jsonb) from public, authenticated;
grant execute on function public.fenix_wix_courses_sync(text,jsonb) to anon;
commit;
