begin;
create table if not exists fenix_seats.wix_notices (
  event_id uuid not null references public.events(id) on delete cascade,
  reference_hash bytea not null,
  created_at timestamptz not null default now(),
  primary key(event_id, reference_hash)
);
revoke all on fenix_seats.wix_notices from public, anon, authenticated;
create or replace function public.fenix_wix_notice(token text,eid uuid,buyer_email text,order_ref text)
returns void language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
  if not exists(select 1 from fenix_seats.settings where digest=encode(sha256(convert_to(token,'UTF8')),'hex')) then
    raise exception 'Sin permiso';
  end if;
  select id into recipient from auth.users where lower(email)=lower(trim(buyer_email))
    and email_confirmed_at is not null and deleted_at is null and is_anonymous=false;
  if recipient is null or nullif(trim(order_ref),'') is null then return; end if;
  insert into fenix_seats.wix_notices(event_id,reference_hash)
    values(eid,sha256(convert_to(order_ref,'UTF8'))) on conflict do nothing;
  if not found then return; end if;
  insert into public.notifications(user_id,title,body,link,icon)
    values(recipient,'Entrada confirmada','Consulta tus entradas en Mis boletos.','/app/mis-boletos','confirmation_number');
end $$;
revoke all on function public.fenix_wix_notice(text,uuid,text,text) from public;
grant execute on function public.fenix_wix_notice(text,uuid,text,text) to anon;
commit;
