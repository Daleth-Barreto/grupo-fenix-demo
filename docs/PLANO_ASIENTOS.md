# Plano de asientos propio

Reemplaza a SeatJS (licencia PolyForm Noncommercial, no sirve para vender) con código propio y sin librerías nuevas.

## Piezas

| Archivo | Qué hace |
|---|---|
| `src/lib/plano.ts` | Formato `fenix-plano/1`: zonas, filas, asientos con posición, áreas generales y letreros. Valida y desglosa. |
| `src/lib/plano-wix.ts` | Convierte lo que entrega Wix (plano, ocupación y precios) al formato propio. |
| `src/lib/mapa-asientos.ts` | Mapa en SVG: zoom con rueda, pellizco y botones; arrastre; selección; globo con precio; respeta tema claro y oscuro. |
| `src/pages/app/boletera/[id].astro` | Cliente: elige hasta 8 lugares y paga. Admin (`?modo=admin`): importa de Wix o archivo, pone precios por zona, bloquea asientos y guarda. |
| `src/pages/api/plano/[id].ts` | Carga, guarda, aparta y abre el pago (antes `/api/seatjs`). |
| `src/pages/api/stripe/webhook-asientos.ts` | Marca el pago en cuanto Stripe avisa y manda un correo con QR por cada asiento. |

La base de datos no cambia: sigue usando `fenix_seats` y `public.fenix_seatjs` (`docs/sql/seatjs.sql`) y la columna `events.seatjs_enabled`.

## Variables

- `SEATJS_SERVER_KEY`: clave del servidor; su sha256 va en `fenix_seats.settings`.
- `STRIPE_TEST_SECRET_KEY`: llave `sk_test_` (solo modo de prueba).
- `STRIPE_TEST_WEBHOOK_SECRET`: firma del webhook de prueba. En Stripe (modo de prueba) > Webhooks, agregar `https://<dominio>/api/stripe/webhook-asientos` con `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired` y `checkout.session.async_payment_failed`.
- `RESEND_API_KEY` y `EMAIL_FROM` para el correo del boleto.

El webhook permite confirmar el pago aunque el comprador cierre la app. Sin él, el servidor vuelve a consultar Stripe al regresar al plano o al abrir Mis boletos. La autorización puede vencer si nadie vuelve y el correo requiere el webhook.

## Plano importado y Stripe de prueba

1. Mantén el cobro en Wix si la página sigue vendiendo lugares. La app exige el cierre manual en Wix para cambiar a Stripe. No basta con pausar la venta ni con agotar una tarifa.
2. Configura el vínculo en `WIX_EVENT_MAP` y conserva el enlace original al importar. Si la app no puede verificar el cierre o leer el inventario completo, la venta queda pausada. Un JSON aislado no demuestra disponibilidad.
3. Aplica la versión de `docs/sql/seatjs.sql` de esta rama en un entorno de prueba antes de validar la integración completa. El script incluye protección de cambios de canal y apartados.
4. En el diseñador, elige Stripe y guarda. El servidor comprueba el cierre y la ocupación al guardar, antes de apartar y antes de capturar el importe autorizado por la tarjeta. Los planos independientes mantienen el cobro automático.
5. Si Wix vuelve a abrir o una butaca aparece ocupada antes de la captura, el servidor solicita cancelar la autorización. Solo libera la butaca cuando Stripe confirma la cancelación. Ante un resultado incierto conserva el apartado para volver a consultar.

Wix y Stripe no comparten inventario. Mantén Wix cerrado durante toda la venta con Stripe, incluso después de emitir boletos. Reabrirlo desde el panel externo podría volver a ofrecer lugares vendidos en la app.

## Planos guardados antes

Los planos guardados con SeatJS no tienen el formato nuevo. El panel avisa y pide volver a importarlos de Wix. Al reimportar se traen también los lugares ya vendidos en Wix y los precios reales por zona.

## Probar

- `npm test`: formato y convertidor con el plano real del Auditorio Metropolitano (`test/fixtures/wix-puebla.json`).
- Pago de prueba: tarjeta `4242 4242 4242 4242`, cualquier fecha futura y CVC. Rechazo: `4000 0000 0000 0002`.

## Falta para vender de verdad

1. Aceptar pagos reales: hoy `fenix_seatjs` solo marca pagadas sesiones `cs_test_`, y la API solo usa la llave de prueba.
2. Que el registro de entrada (`/api/admin/checkin`) reconozca los QR de `fenix_seats.tickets`; hoy solo valida inscripciones.
3. Validar en un evento de ensayo cerrado manualmente que Wix sigue entregando la ocupación completa. Si el selector desaparece al cerrar la venta, mantener el cobro en Wix hasta disponer de un inventario verificable.
4. Juntar o retirar la boletera de cuadrícula anterior (`event_seats`, `SeatEditor`), que quedó sin uso.
