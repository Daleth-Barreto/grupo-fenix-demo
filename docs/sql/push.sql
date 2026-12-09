-- Notificaciones push al celular (con la app cerrada).
-- Cada celular o navegador que activa "Avisos en este celular" guarda aquí su suscripción.
-- El envío lo hace /api/push/enviar, que llama un Database Webhook de Supabase al insertar en notifications.
-- Ver docs/PUSH.md.

create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

-- Cada quien ve, guarda y borra solo sus propios celulares. El envío usa service_role.
drop policy if exists "push: propias" on public.push_subscriptions;
create policy "push: propias" on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Revisión: debe salir una sola política.
select policyname, cmd from pg_policies where tablename = 'push_subscriptions';
