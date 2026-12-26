# Entradas presenciales de Wix en Mis boletos

La app consulta Wix al abrir Mis boletos, al volver a primer plano y al pulsar Actualizar. El comprador debe usar el mismo correo verificado en Grupo Fénix y en el pedido. No se almacenan credenciales de Wix ni archivos PDF en la app. La consulta requiere conexión.

## Configuración del desarrollador

1. Crear una aplicación privada en [Wix Studio](https://manage.wix.com/account/custom-apps) con OAuth de aplicación y el permiso de solo lectura **Read Basic Events Order Info** para [List Orders](https://dev.wix.com/docs/api-reference/business-solutions/events/registration/ticketing/orders/list-orders).
2. Generar un [enlace de instalación privado](https://dev.wix.com/docs/build-apps/launch-your-app/app-distribution/install-your-app/share-an-app-install-link) y solicitar al propietario que instale la aplicación en el sitio de Grupo Fénix.
3. Configurar en el servidor WIX_APP_ID, WIX_APP_SECRET y WIX_INSTANCE_ID. Usar la instancia de la instalación de ese sitio, nunca una instancia del sitio de pruebas. Mantener el secreto fuera del navegador y de los paquetes móviles.
4. En WIX_EVENT_MAP guardar el JSON que relaciona los identificadores de Wix con los del catálogo. Para el congreso de Puebla se puede usar `{"f54042ef-8f15-4085-8a6d-16ef17dc58f8":"8ac7910e-5502-434f-a126-ee78cc697cda"}`. Volver a desplegar.
5. Validar en el sitio de pruebas con dos cuentas y una orden pagada de dos boletos. Comparar cada QR con el PDF y comprobar cancelaciones. El contrato publicado no garantiza las etiquetas de asiento. Revisar la respuesta real antes de dar por validada la fila y el número. No deducirlos de lugares ocupados.

El modo de consulta no necesita webhook ni genera una copia permanente de la orden. Las compras de cursos y transmisiones digitales quedan fuera del flujo.
