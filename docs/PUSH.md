# Avisos push al celular

Cada aviso que sale en la campana (en vivo, curso nuevo, evento nuevo, inscripción confirmada o aviso del admin) también llega al celular, aunque la app esté cerrada. Solo llega a quien activó **Configuración → Avisos en este celular**.

## Cómo funciona

1. La persona activa el switch. El navegador pide permiso, crea una suscripción y la app la guarda en `push_subscriptions` (`POST /api/push/suscripcion`).
2. Cuando se inserta una fila en `notifications`, un **Database Webhook** de Supabase llama a `POST /api/push/enviar`.
3. Ese endpoint manda el aviso con `web-push` a los celulares del usuario (o a todos, si el aviso es general) y borra las suscripciones que ya no existen.
4. El service worker (`public/sw.js`) muestra la notificación. Al tocarla, abre la app en la sección del aviso.

## Configuración (una sola vez)

1. **SQL:** correr `docs/sql/push.sql` en Supabase.
2. **Llaves VAPID:** en una terminal, `npx web-push generate-vapid-keys`. Guarda las dos llaves; si se cambian después, todos tienen que volver a activar los avisos.
3. **Variables en Vercel** (Production y Preview):
   - `PUBLIC_VAPID_PUBLIC_KEY`: la llave pública.
   - `VAPID_PRIVATE_KEY`: la llave privada. Nunca va en el código.
   - `VAPID_SUBJECT`: `mailto:atencion@eventosgrupofenix.com`.
   - `PUSH_WEBHOOK_SECRET`: una cadena larga aleatoria.
   - `SUPABASE_SERVICE_ROLE_KEY`: ya se necesita para pagos y correos.
   - Volver a desplegar: `PUBLIC_VAPID_PUBLIC_KEY` se lee al construir.
4. **Webhook en Supabase:** Database → Webhooks → Create a new hook.
   - Tabla `notifications`, evento **Insert**.
   - Tipo HTTP Request, método POST, URL `https://<dominio de la app>/api/push/enviar`.
   - Header `x-push-secret` con el mismo valor de `PUSH_WEBHOOK_SECRET`.

## Límites

- **iPhone:** solo con iOS 16.4 o más y la app agregada a la pantalla de inicio (Compartir → Agregar a inicio). Desde Safari normal no se puede.
- **Android y compu:** funciona en Chrome, Edge y Firefox sin instalar nada.
- Si la persona bloquea los avisos en el navegador, tiene que desbloquearlos ahí mismo; la app no puede volver a preguntar.
