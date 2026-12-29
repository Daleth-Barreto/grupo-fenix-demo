# Wix Headless en Grupo Fénix

[Pasos para el propietario del sitio](wix-cliente.md)

## Servidor

Configurar en Production, sin prefijo PUBLIC_, y volver a desplegar al cambiar valores.

- WIX_API_KEY es la clave sensible del cliente restringida al sitio. El servidor la usa en Authorization junto con wix-site-id. No añadir Bearer.
- WIX_SITE_ID es 1db5f46f-69c2-46a7-8d96-97df6e673c00. Confirmarlo en el panel del propietario.
- WIX_EVENT_MAP relaciona cada UUID de Wix con el UUID del catálogo. Para Puebla usar {"f54042ef-8f15-4085-8a6d-16ef17dc58f8":"8ac7910e-5502-434f-a126-ee78cc697cda"}. Añadir cada congreso antes de activar avisos para él.
- WIX_AUTOMATION_SECRET es un secreto aleatorio independiente de al menos 32 caracteres. Compartir exclusivamente con quien configure Wix Automations. Rotarlo en ambos sistemas si se divulga.
- Supabase requiere docs/sql/seatjs.sql y docs/sql/wix-notices.sql y el secreto interno SEATJS_SERVER_KEY, que nunca se entrega al cliente de Wix ni al móvil.

## Comportamiento y límites

GET /api/account/wix-tickets consulta en línea pedidos pagados, con correo del usuario verificado por Supabase. Solo admite coincidencia exacta y eventos configurados. No se guarda una copia de los QR. El reingreso a primer plano y Actualizar vuelven a consultar Wix. Para controlar el volumen se intenta enriquecer hasta cinco pedidos y doce asientos por pedido en seis segundos. Si no hay correspondencia inequívoca se conserva el boleto con su categoría y se ofrece el PDF original cuando Wix facilita la URL admitida.

POST /api/wix/compra acepta JSON con secret y orderNumber, también dentro de data. Consulta Wix antes de emitir un aviso. Un pedido sin confirmar, ajeno al catálogo o sin boleto utilizable devuelve 202 y no genera aviso. Un pedido verificado devuelve 204. Supabase crea como máximo un aviso por evento y pedido, solo si ya existe una cuenta verificada con ese correo. Si la compra aún no está pagada cuando llega el aviso, se necesita repetir el envío para generar la notificación. La consulta de la cartera sigue siendo independiente. No hay envíos masivos.

401 indica secreto incorrecto, 400 número inválido, 503 configuración incompleta y 502 fallo del proveedor o de almacenamiento. No registrar cuerpos, tokens, pedidos ni URLs de QR o PDF.

## Comprobar antes de anunciar la función

Ejecutar node --experimental-strip-types --test sandbox/wix-orders.test.mjs. Probar después con una compra autorizada de dos asientos y verificar ambos QR contra el PDF de Wix, una segunda cuenta sin acceso, cancelación, duplicado del aviso y retorno en iOS y Android. Verificar los permisos reales en el selector de la clave del cliente. El flujo actual abre la ficha pública de Wix. Si se pasa a redirecciones OAuth o checkout Headless, configurar también los dominios de retorno autorizados.
