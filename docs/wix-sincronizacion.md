# Sincronización automática de congresos con Wix

Wix Events es la fuente de verdad de los congresos. La app los copia a la tabla `events`.

## Qué hace

- Lee de Wix (`POST /events/v3/events/query`, con `WIX_API_KEY` y `WIX_SITE_ID`) los eventos próximos, en curso y cancelados.
- **Nuevo en Wix** → se crea en la app como **borrador**. No sale a los usuarios ni manda avisos hasta que un admin lo publique.
- **Ya existía en la app** → se conserva el ID de la ficha. Se priorizan el ID de Wix, la asociación explícita de WIX_EVENT_MAP, el origen del plano y la URL del evento. Si hay conflicto, el administrador recibe un aviso y no se crea otro borrador.
- **Sin vínculo previo** → solo se enlazan congresos con la misma fecha de inicio y un único candidato. Se comparan títulos ignorando mayúsculas y espacios repetidos. Para una coincidencia parcial, el más corto debe tener al menos ocho caracteres y aparecer como palabras completas en el otro. Si hay varias posibilidades, revisa los avisos y asigna el vínculo explícito. El enlace por nombre conserva el canal local de venta. Otra edición en una fecha distinta puede entrar como borrador.
- **Cambió en Wix** → se actualizan título y fechas. Lugar, recinto, descripción e imagen solo se llenan si la app no los tiene.
- **Cancelado en Wix** → se pasa a borrador en la app. Nunca se borra nada.
- Se guardan tipos visibles en events.wix_tarifas, con opciones, estado de venta y precio base en MXN. El precio mínimo excluye reservaciones y anticipos. Wix confirma comisiones y disponibilidad al pagar. No se crean entradas locales de Stripe.
- Con gestor de inventario externo se intenta leer el mapa público de Grupo Fénix. El plano válido activa la boletera de la app con cobro Wix. Si falla, se conserva el anterior o el enlace de Wix y se avisa al admin.
- El sincronizador solo reemplaza planos que él mismo guardó y cuya revisión no ha cambiado. Una edición manual, una reserva activa, un pedido pendiente o pagado o un cambio de geometría con ocupación previa impiden el reemplazo. La ocupación de Wix puede actualizarse si coinciden las butacas. Las consultas de compra siguen validando disponibilidad con Wix.
- Al publicar, la app carga el vínculo para Mis boletos desde Supabase. WIX_EVENT_MAP sigue teniendo prioridad para los vínculos existentes.
- En Admin → Eventos, pulsa Sincronizar con Wix y revisa el paso 3 antes de publicar. La comprobación de precios se hace con las definiciones de Wix Events, no con el catálogo de cursos.

La escritura la hace `public.fenix_wix_events_sync(token, items)` (ver `docs/sql/sincronizar_wix.sql`), protegida con `SEATJS_SERVER_KEY`.

## Cuándo corre

| Disparador | Ruta | Protección |
|---|---|---|
| Botón **Sincronizar con Wix** en Admin → Eventos | `POST /api/admin/wix-sync` | Sesión de admin |
| Automatización de Wix (al instante) | `POST /api/wix/eventos` | `WIX_EVENTS_AUTOMATION_SECRET` en el cuerpo |
| Vercel Cron, diario 12:00 UTC (respaldo) | `GET /api/cron/wix-eventos` | `Authorization: Bearer CRON_SECRET` |

## Activación posterior

Aplicar primero docs/sql/seatjs.sql de esta rama y después docs/sql/sincronizar_wix.sql. Es necesario volver a ejecutar el segundo aunque ya exista la función anterior. Comprobar que SEATJS_SERVER_KEY coincida con la clave configurada en fenix_seats.settings. Probar primero en una base aislada. La función admite hasta 200 eventos por ejecución. Cada plano abre un navegador sin interfaz y varios planos pueden superar los 60 segundos del servidor.

## Configuración del cron y de Wix

1. **`CRON_SECRET` en Vercel** (cualquier texto largo y aleatorio). Sin él, el cron diario responde 503. Lo usa también `/api/cron/recordatorios`.
2. En Wix quedaron tres borradores inactivos, creados con Create Draft Automation. No crear duplicados.
   - App Fénix · Congreso publicado (12c85b18-df0b-4c2c-b608-409588300949)
   - App Fénix · Inicio de venta (198cef26-9409-4205-8ea2-fd993977ebd7)
   - App Fénix · Fin de venta (eb04725a-39d8-499f-8144-1946690d2cfd)
3. Cada acción envía solo el campo secret bajo data por POST a https://grupo-fenix-demo.vercel.app/api/wix/eventos. Los datos se vuelven a consultar en Wix. La clave dedicada WIX_EVENTS_AUTOMATION_SECRET se guarda en .env.local. Si falta, el receptor conserva la compatibilidad con WIX_AUTOMATION_SECRET de compras. No sobrescribir la clave de compras.
4. Para probar fuera de producción, apuntar los borradores a un entorno aislado con base y credenciales de prueba antes de ejecutarlos. Dejar los borradores sin publicar hasta autorizar la puesta en marcha, aplicar las migraciones, configurar ambos secretos de servidor en Vercel y desplegar el receptor.
5. Mantener el cron diario para cambios de fechas, tarifas y cancelaciones, además de avisos perdidos. El catálogo de disparadores disponible en Wix Events no incluía un disparador general de edición o cancelación del evento. El aviso de cancelación de un invitado no es equivalente.

## Cursos desde las páginas públicas

El cron existente de Vercel (GET /api/cron/wix-eventos, 12:00 UTC diario) ejecuta dos tareas independientes. Las automatizaciones de Wix Events y el botón de Eventos siguen sincronizando solo congresos.

Para habilitar la parte de cursos, ejecutar docs/sql/sincronizar_cursos_wix.sql después de seatjs.sql y pedidos_cliente.sql. Usa CRON_SECRET para el cron y SEATJS_SERVER_KEY para la escritura protegida en Supabase, además de PUBLIC_SUPABASE_URL y PUBLIC_SUPABASE_ANON_KEY. El lector de cursos no envía credenciales a Wix.

- Lee los mapas de Capacitaciones y Certificaciones desde el índice público. El máximo actual es 200 fichas por ejecución, con tres lecturas en paralelo y un plazo de 40 segundos.
- Crea cursos en borrador con inscripción requerida y precio nulo. El temario público se incluye en la descripción. En Admin → Cursos, revisar los marcados Borrador Wix y completar precio, instructor y contenido antes de publicar.
- Identifica cada ficha por URL canónica. Si una URL nueva tiene el mismo título normalizado que un curso existente, la omite para revisión. Si cambian simultáneamente título y URL, puede ser necesario identificar la ficha manualmente.
- Solo actualiza título, descripción y portada de borradores si el campo conserva el valor importado. Respeta publicaciones, precios y contenido privado. Si desaparece una página, conserva el curso. Si se elimina el curso local y la ficha sigue disponible, el siguiente ciclo podrá recrearlo.
- La respuesta del cron incluye cursos con leidos, creados, actualizados, omitidos y fallos. Un error parcial devuelve 502 y permite guardar los resultados válidos de ambas tareas. Revisar los registros si Wix cambia su HTML.
