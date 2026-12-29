# Grupo Fénix · Conectar las entradas de Wix a la app móvil

La venta y el cobro se mantienen en Wix. La aplicación consulta los pedidos pagados y las cortesías FREE confirmadas al abrir Mis boletos con el correo verificado del pedido. El enlace del evento sirve para la venta y el diseño. La autorización para leer los pedidos se configura por separado.

Para probar la interfaz sin emitir entradas, ejecuta `node sandbox/wix-demo.mjs` desde app y abre `.vercel/mis-boletos-demo.html`. El archivo funciona sin conexión y utiliza la tarjeta de la aplicación con códigos ficticios. Simular el acceso solo modifica la vista local hasta recargar la página. La recepción de avisos de cortesía depende de que Wix dispare la automatización.

## 1. Conectar el sitio

1. Abre [Claves API](https://manage.wix.com/account/api-keys) con la cuenta propietaria.
2. Crea «Grupo Fénix App Móvil». Selecciona Specific sites y limita el acceso a www.eventosgrupofenix.com.
3. Conserva los permisos básicos. Despliega «Todos los permisos del sitio» sin marcar la casilla general. Selecciona «Wix Eventos» y, para configurar avisos, «Automatizaciones de Wix». Ambas categorías permiten administrar datos. Deja las demás casillas desmarcadas.
4. Genera la clave y guárdala en un gestor de contraseñas. Compártela con el responsable del servidor mediante una bóveda segura. Nunca la pegues en la automatización, chats ni capturas.

## 2. Verificación del desarrollador

Guarda WIX_API_KEY, WIX_SITE_ID y WIX_EVENT_MAP en .env.local del servidor. El mapa es un objeto JSON que relaciona cada UUID de evento de Wix con el UUID del congreso en Supabase. Mantén los secretos fuera de la app distribuida. Para avisos también se requieren WIX_AUTOMATION_SECRET, SEATJS_SERVER_KEY, las variables públicas de Supabase y la función de docs/sql/wix-notices.sql.

Ejecuta `node --env-file=.env.local --experimental-strip-types sandbox/wix-setup.mjs check`. Consulta una compra pagada del primer evento si existe y los catálogos del sitio. Las respuestas del diagnóstico excluyen datos del comprador y códigos de entrada. Una muestra sin butaca no verifica el acceso a asientos.

Comprueba estos permisos técnicos en las respuestas de la API.
   - [Read Basic Events Order Info](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/orders/list-orders) permite consultar el pedido pagado y obtener el QR y el PDF cuando están disponibles. Es el mínimo para comenzar.
   - [Events Checkout](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/ticket-reservations/get-ticket-reservation) permite consultar la reservación, incluida la fila y la butaca. Es un permiso de checkout y puede incluir operaciones adicionales.
   - [Read Event Tickets and Guest List](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/tickets/list-tickets) permite verificar qué boleto corresponde a cada asiento.
   - [Set Up Automations](https://dev.wix.com/docs/api-reference/business-management/automations/automations/automations-v2/validate-automation) permite validar el aviso.

El archivo sandbox/wix-fenix.json configura el disparador de compra y la acción HTTP del catálogo de Grupo Fénix. Usa la ruta relativa del número de pedido y los marcadores literales $URL, $ORDER y $SECRET. El POST contiene únicamente orderNumber y secret dentro de data. El receptor comprueba el evento contra WIX_EVENT_MAP y verifica el pago en Wix. El asiento se lee de ticketDetails del boleto y, si falta, se consulta la reserva. El enlace de Wix abre una página con un botón de descarga.

Sustituye check por validate para validar sin guardar. El modo draft crea un borrador nuevo sin publicar, por lo que conviene revisar primero los existentes. El filtro eventId limita el disparador al congreso de Psicología. Confirma el destino y el alcance antes de activar en Wix. Para otro evento actualiza el filtro y WIX_EVENT_MAP y repite la validación.

## 3. Alternativa manual para avisos de compra

Este paso añade el aviso en la campana. Mis boletos puede consultar las compras sin automatización.

1. Abre [Automatizaciones del sitio](https://www.wix.com/dashboard/1db5f46f-69c2-46a7-8d96-97df6e673c00/triggers/). Elige crear desde cero.
2. Elige Wix Events → Guest purchases ticket (un invitado compra una entrada). Selecciona el Encuentro Internacional Universitario de Psicología de Puebla. Ejecución inmediata, por cada compra.
3. Añade Send HTTP request (Enviar solicitud HTTP). Usa POST y pega https://grupo-fenix-demo.vercel.app/api/wix/compra
4. En Request body → Choose fields agrega dos campos.
   - orderNumber → valor dinámico del evento «Order number» o «Número de pedido». No uses el número de boleto, el ID del evento ni el número de la reserva. Si no aparece, detente aquí y comparte solo la lista de campos con el desarrollador.
   - secret → texto fijo con el código independiente de automatización proporcionado por el desarrollador. No uses la clave API.
5. Revisa la vista previa sin compartirla. Debe contener solo esos dos campos, directamente o dentro de data. Activa después de que el desarrollador confirme que ya conectó la API.

[Guía de claves](https://dev.wix.com/docs/go-headless/authentication/admin/generate-an-api-key) · [Disparador de Wix Events](https://support.wix.com/en/article/wix-events-using-wix-automations-to-promote-an-event) · [Solicitud HTTP](https://support.wix.com/en/article/the-new-automation-builder-sending-data-via-webhook)
