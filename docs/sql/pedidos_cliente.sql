-- Pedidos del cliente (noviembre 2026): tipo de curso, avance real de video, lugar y ponentes
-- de los congresos, qué incluye, plantillas de en vivo y notificaciones dentro de la app.
-- Correr en Supabase → SQL Editor. Se puede correr más de una vez.

-- ---------- Cursos en línea: curso, taller, diplomado o seminario ----------
alter table public.courses add column if not exists category text not null default 'curso';
alter table public.courses drop constraint if exists courses_category_check;
alter table public.courses add constraint courses_category_check
  check (category in ('curso', 'taller', 'diplomado', 'seminario'));

-- ---------- Avance real de cada video ----------
-- seconds: dónde se quedó. watched_seconds: tiempo que de verdad lo reprodujo.
-- max_seconds: hasta dónde llegó viéndolo sin adelantar. duration_seconds: duración del video.
alter table public.lesson_positions add column if not exists watched_seconds  int not null default 0;
alter table public.lesson_positions add column if not exists max_seconds      int not null default 0;
alter table public.lesson_positions add column if not exists duration_seconds int not null default 0;

-- El admin y los instructores pueden ver el avance de todos (para el reporte de avance).
drop policy if exists "avance: staff lee" on public.lesson_positions;
create policy "avance: staff lee" on public.lesson_positions for select to authenticated
  using (public.is_admin_or_instructor());
drop policy if exists "progreso: staff lee" on public.user_progress;
create policy "progreso: staff lee" on public.user_progress for select to authenticated
  using (public.is_admin_or_instructor());

-- ---------- Lugar del congreso y qué incluye ----------
alter table public.events add column if not exists venue_name        text;
alter table public.events add column if not exists venue_description text;
alter table public.events add column if not exists venue_image       text;
alter table public.events add column if not exists includes          text[] not null default '{}';

-- ---------- Ponentes de cada evento ----------
create table if not exists public.event_speakers (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  name       text not null,
  title      text,
  bio        text,
  photo_url  text,
  position   int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists event_speakers_event_idx on public.event_speakers (event_id, position);
alter table public.event_speakers enable row level security;
drop policy if exists "ponentes: leer" on public.event_speakers;
create policy "ponentes: leer" on public.event_speakers for select to anon, authenticated using (true);
drop policy if exists "ponentes: staff" on public.event_speakers;
create policy "ponentes: staff" on public.event_speakers for all to authenticated
  using (public.is_admin_or_instructor()) with check (public.is_admin_or_instructor());

-- ---------- Plantillas de imagen para los en vivo ----------
create table if not exists public.live_templates (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique,
  image_url  text not null,
  created_at timestamptz not null default now()
);
alter table public.live_templates enable row level security;
drop policy if exists "plantillas: leer" on public.live_templates;
create policy "plantillas: leer" on public.live_templates for select to anon, authenticated using (true);
drop policy if exists "plantillas: staff" on public.live_templates;
create policy "plantillas: staff" on public.live_templates for all to authenticated
  using (public.is_admin_or_instructor()) with check (public.is_admin_or_instructor());

alter table public.lives add column if not exists cover_image text;

-- ---------- Notificaciones dentro de la app ----------
-- user_id vacío = aviso para todos. Lo leído se guarda en el celular de cada persona.
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid references auth.users(id) on delete cascade,
  title      text not null,
  body       text,
  link       text,
  icon       text not null default 'notifications',
  created_at timestamptz not null default now()
);
create index if not exists notifications_created_idx on public.notifications (created_at desc);
alter table public.notifications enable row level security;
drop policy if exists "avisos: leer" on public.notifications;
create policy "avisos: leer" on public.notifications for select to authenticated
  using (user_id is null or user_id = auth.uid());
drop policy if exists "avisos: staff" on public.notifications;
create policy "avisos: staff" on public.notifications for all to authenticated
  using (public.is_admin_or_instructor()) with check (public.is_admin_or_instructor());

-- Para que el aviso llegue al instante con la app abierta (Supabase Realtime).
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception when duplicate_object or undefined_object then null;
end $$;

-- Avisos automáticos. Corren con permisos del dueño para poder insertar aunque quien
-- dispara el cambio no sea admin (por ejemplo, el webhook de pago).
create or replace function public.notify_live_started() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'en_vivo' and (tg_op = 'INSERT' or old.status is distinct from 'en_vivo') then
    insert into public.notifications (title, body, link, icon)
    values ('¡Estamos en vivo!', new.title, '/app/en-vivo/' || new.id, 'live_tv');
  end if;
  return new;
end $$;
drop trigger if exists lives_notify on public.lives;
create trigger lives_notify after insert or update of status on public.lives
  for each row execute function public.notify_live_started();

create or replace function public.notify_new_course() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.published and (tg_op = 'INSERT' or not coalesce(old.published, false)) then
    insert into public.notifications (title, body, link, icon)
    values ('Nuevo curso disponible', new.title, '/app/cursos/catalogo', 'play_circle');
  end if;
  return new;
end $$;
drop trigger if exists courses_notify on public.courses;
create trigger courses_notify after insert or update of published on public.courses
  for each row execute function public.notify_new_course();

create or replace function public.notify_new_event() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (title, body, link, icon)
  values ('Nuevo evento', new.title, '/app/congresos/' || new.id, 'local_activity');
  return new;
end $$;
drop trigger if exists events_notify on public.events;
create trigger events_notify after insert on public.events
  for each row execute function public.notify_new_event();

create or replace function public.notify_enrollment() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_title text;
begin
  if new.status = 'activo' and new.user_id is not null then
    select coalesce((select title from public.events where id = new.event_id),
                    (select title from public.courses where id = new.course_id)) into v_title;
    insert into public.notifications (user_id, title, body, link, icon)
    values (new.user_id, 'Inscripción confirmada', v_title,
            case when new.event_id is not null then '/app/mis-eventos' else '/app/cursos' end, 'check_circle');
  end if;
  return new;
end $$;
drop trigger if exists enrollments_notify on public.enrollments;
create trigger enrollments_notify after insert on public.enrollments
  for each row execute function public.notify_enrollment();

-- Las funciones de aviso solo corren como trigger: nadie las llama desde la API.
revoke execute on function public.notify_live_started(), public.notify_new_course(), public.notify_new_event(), public.notify_enrollment() from public, anon, authenticated;
