# Grupo Fénix · Conectar las entradas de Wix a la app móvil

La venta y el cobro se mantienen en Wix. La aplicación consulta los pedidos pagados cuando el comprador abre Mis boletos con el mismo correo verificado. El enlace del evento sirve para la venta y el diseño. La autorización para leer los pedidos se configura por separado.

## 1. Conectar el sitio

1. Entra con la cuenta propietaria en [el panel de Grupo Fénix](https://manage.wix.com/dashboard/1db5f46f-69c2-46a7-8d96-97df6e673c00). En Configuración → Headless Settings elige el acceso administrativo con API Key. También puedes abrir [Claves API](https://manage.wix.com/account/api-keys).
2. Crea una clave llamada «Grupo Fénix · Mis boletos». Limita los sitios a www.eventosgrupofenix.com. Elige permisos personalizados.
3. Busca los permisos siguientes. Los nombres son los que publica Wix para cada API y pueden aparecer agrupados o traducidos en el panel.
   - [Read Basic Events Order Info](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/orders/list-orders) permite consultar el pedido pagado y obtener el QR y el PDF cuando están disponibles. Es el mínimo para comenzar.
   - [Events Checkout](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/ticket-reservations/get-ticket-reservation) permite consultar la reservación, incluida la fila y la butaca. Es un permiso de checkout y puede incluir operaciones adicionales.
   - [Read Event Tickets and Guest List](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/tickets/list-tickets) permite verificar qué boleto corresponde a cada asiento.
4. Si solo aparecen permisos generales de administración, envía al desarrollador una captura de los nombres de permisos sin mostrar la clave. Evita conceder acceso total, pagos, reembolsos o administración de la cuenta.
5. Genera la clave. Guárdala en un gestor de contraseñas de la empresa. Compártela con el responsable del servidor mediante una bóveda segura o introdúcela directamente en Vercel si tienes acceso. Nunca la pegues en la automatización, chats ni capturas.

## 2. Avisos de compra

Este paso añade el aviso en la campana. Mis boletos puede consultar las compras sin automatización.

1. Abre [Automatizaciones del sitio](https://www.wix.com/dashboard/1db5f46f-69c2-46a7-8d96-97df6e673c00/triggers/). Elige crear desde cero.
2. Elige Wix Events → Guest purchases ticket (un invitado compra una entrada). Selecciona el Encuentro Internacional Universitario de Psicología de Puebla. Ejecución inmediata, por cada compra.
3. Añade Send HTTP request (Enviar solicitud HTTP). Usa POST y pega https://grupo-fenix-demo.vercel.app/api/wix/compra
4. En Request body → Choose fields agrega dos campos.
   - orderNumber → valor dinámico del evento «Order number» o «Número de pedido». No uses el número de boleto, el ID del evento ni el número de la reserva. Si no aparece, detente aquí y comparte solo la lista de campos con el desarrollador.
   - secret → texto fijo con el código independiente de automatización proporcionado por el desarrollador. No uses la clave API.
5. Revisa la vista previa sin compartirla. Debe contener solo esos dos campos, directamente o dentro de data. Activa después de que el desarrollador confirme que ya conectó la API.

[Guía de claves](https://dev.wix.com/docs/go-headless/authentication/admin/generate-an-api-key) · [Disparador de Wix Events](https://support.wix.com/en/article/wix-events-using-wix-automations-to-promote-an-event) · [Solicitud HTTP](https://support.wix.com/en/article/the-new-automation-builder-sending-data-via-webhook)
