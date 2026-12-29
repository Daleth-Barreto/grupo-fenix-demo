# Disponibilidad de Wix en el plano

## Reserva directa

Para congresos vinculados mediante WIX_EVENT_MAP, el cliente inicia sesión con correo verificado, marca de 1 a 8 asientos en el plano y toca «Pagar en Wix». El servidor consulta al proveedor y prepara una línea por asiento con su ticketDefinitionId y ticketInfo.seatId. Los identificadores de tarifa se obtienen del lector del evento. El comprador no puede elegir la tarifa ni cambiar el precio.

Se usa [Create Ticket Reservation](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/ticket-reservations/create-ticket-reservation) con el permiso Events Checkout. En la respuesta se verifican el evento, los asientos, la cantidad, el precio base en MXN y la vigencia. Solo una reserva PENDING válida puede abrir el [formulario de Wix](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/orders/checkout) en la ruta del evento seguida de /ticket-form?reservationId=… El identificador se envía solo al comprador. Wix presenta el formulario, aplica cargos y gestiona el cobro. No se confirma una orden por recibir una URL.

Si se interrumpe el pago, la app permite retomar la reserva, previa consulta a Wix con la cuenta autenticada. El registro privado wix_pending limita los reintentos simultáneos a uno por comprador y congreso. Expira a los 90 segundos si el intento no obtuvo respuesta y se sustituye por el vencimiento de Wix al obtener una reserva válida. En caso de pérdida de respuesta, Wix puede mantener la butaca ocupada hasta su vencimiento. La app no cancela automáticamente reservas que pudieran estar pagadas.

Al pagar hay que usar el mismo correo verificado para consultar el QR original en Mis boletos. En Capacitor el formulario se abre en una vista de navegador sin ejecutar el script de selección. Los eventos sin una correspondencia de IDs configurada conservan el enlace general y la selección en Wix.

## Activación

1. Antes de desplegar, revisar y aplicar [seatjs.sql](../docs/sql/seatjs.sql) al entorno de destino. Comprobar que no queden sesiones de prueba pendientes.
2. Desde Eventos → Entradas → Plano de asientos, importar por enlace y guardar. La confirmación avisa que se abrirá una venta real de Wix. Los planos antiguos y los JSON sin enlace requieren vincularse una vez. Revisar los bloqueos locales.
3. Verificar que el ID del evento Wix corresponda al ID local en WIX_EVENT_MAP para que la integración privada pueda buscar pedidos en Mis boletos.

## Garantías y límites

Al abrir el plano de cliente, al volver a la pestaña y cada 30 segundos mientras esté visible, se consulta la ocupación y el precio. Se reutiliza la última respuesta correcta hasta 20 segundos por instancia. Al abrir el editor o guardar también se verifica el origen. No hay una tarea permanente en segundo plano. La instantánea persistida se renueva al guardar y la vista usa los datos recientes.

El servidor compara el evento, las secciones, filas, etiquetas, zonas e IDs. Si la fuente falla, se pausa la compra desde la vista y se reintenta. Una butaca ocupada deja de estar seleccionada. La respuesta pública no permite distinguir una venta de una reserva temporal. El lector depende de la estructura de la web de Wix y requiere Chromium en el servidor.

La selección se transfiere mediante el identificador de reserva para los eventos configurados. El cliente confirma sus datos y paga en Wix. Los bloqueos locales no alteran Wix. Ni el endpoint de pago por asiento ni la función SQL permiten apartar un lugar de un plano Wix. No habilitar otra venta independiente con los mismos lugares. Los mapas de creación propia mantienen Stripe en pruebas.

## Comprobaciones locales

- Dos lecturas públicas del Encuentro Internacional Universitario de Psicología dieron 2,570 lugares, 180 ocupados y cinco tarifas. La sexta zona carecía de precio. No se generaron reservas reales.
- npm test comprueba ocupación, liberación, tarifa, caché, cambio de evento, enlace ajeno y respuestas incompletas.
- node audit/boletera-movil.mjs simula una venta concurrente, interrupción y recuperación en Edge táctil.
- node audit/asientos-pg.mjs comprueba la exclusión en PostgreSQL temporal. node audit/stripe-pruebas.mjs comprueba que el endpoint rechaza el intento local y conserva los pagos de prueba propios.

- La lectura privada de una reserva confirmada del congreso devolvió un ID de butaca y otro de tarifa presentes en el plano. La prueba móvil interceptó el destino del formulario con un identificador simulado. PostgreSQL temporal comprobó concurrencia, aislamiento por usuario y recuperación.
## Prueba real autorizada · Encuentro Internacional Universitario de Psicología

Se usó el lector público y la función wixCheckout local con la API privada de Wix y coordinación de prueba en memoria. Se creó un solo apartado real en Luneta, fila MM, asiento 45. Wix respondió PENDING y su formulario abrió directamente con la misma butaca. Mostró 750 MXN de precio base y 18.75 MXN de comisión, con total de 768.75 MXN. [Captura del formulario vacío](wix-reserva-mm45.png).

Se canceló sin enviar el formulario ni pagar. La API confirmó CANCELED_MANUALLY y una lectura nueva del inventario devolvió occupied = 0 para la misma butaca. No se probó el vencimiento automático.

Se aplicó docs/sql/seatjs.sql en el Supabase vinculado. Se verificaron la función instalada, la tabla privada wix_pending sin acceso directo para anon ni authenticated, dos planos en revisión 1 y cero apartados Wix locales. El congreso vinculado seguía con seatjs_enabled desactivado y su plano guardado no tenía origen Wix. No se alteró su configuración.

Pendiente de comprobar en Vercel y dispositivos físicos. El regreso desde Wix y el QR de una compra nueva requieren una prueba autorizada con Wix.
