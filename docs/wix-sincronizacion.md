# Sincronización automática de congresos con Wix

Wix Events es la fuente de verdad de los congresos. La app los copia a la tabla `events`.

## Qué hace

- Lee de Wix (`POST /events/v3/events/query`, con `WIX_API_KEY` y `WIX_SITE_ID`) los eventos próximos, en curso y cancelados.
- **Nuevo en Wix** → se crea en la app como **borrador**. No sale a los usuarios ni manda avisos hasta que un admin lo publique.
- **Ya existía en la app** → se enlaza por título exacto o, si no, por misma fecha de inicio y un título que contenga al otro (solo si hay uno) y desde entonces por `wix_event_id`.
- **Cambió en Wix** → se actualizan título y fechas. Lugar, recinto, descripción e imagen solo se llenan si la app no los tiene.
- **Cancelado en Wix** → se pasa a borrador en la app. Nunca se borra nada.
- No se tocan: precios y entradas, plano de asientos, «qué incluye», destacado ni el enlace de venta (`wix_event_url`) de eventos ya existentes.

La escritura la hace `public.fenix_wix_events_sync(token, items)` (ver `docs/sql/sincronizar_wix.sql`), protegida con `SEATJS_SERVER_KEY`.

## Cuándo corre

| Disparador | Ruta | Protección |
|---|---|---|
| Botón **Sincronizar con Wix** en Admin → Eventos | `POST /api/admin/wix-sync` | Sesión de admin |
| Automatización de Wix (al instante) | `POST /api/wix/eventos` | `WIX_AUTOMATION_SECRET` en el cuerpo |
| Vercel Cron, diario 12:00 UTC (respaldo) | `GET /api/cron/wix-eventos` | `Authorization: Bearer CRON_SECRET` |

## Pendiente de configurar (Daleth)

1. **`CRON_SECRET` en Vercel** (cualquier texto largo y aleatorio). Sin él, el cron diario responde 503. Lo usa también `/api/cron/recordatorios`.
2. **Automatización en Wix** para que sea instantáneo. En el panel del sitio: *Automatizaciones → Nueva automatización*:
   - **Disparador:** Wix Events → «Evento creado» (repetir con «Evento actualizado» y «Evento cancelado» si Wix los ofrece por separado).
   - **Acción:** «Enviar una solicitud HTTP» (webhook), método `POST`, URL `https://grupo-fenix-demo.vercel.app/api/wix/eventos`.
   - **Cuerpo (JSON):** `{"secret": "<el mismo WIX_AUTOMATION_SECRET que usa la automatización de compras>"}`.
   - La automatización solo avisa; los datos siempre se leen de la API de Wix.

Los webhooks REST «oficiales» de Wix solo existen para apps registradas en el panel de desarrolladores; con la llave de API del sitio se usa la automatización.
