# Auditoría de boletera, diseñador y Stripe

28 de diciembre de 2026 · Grupo Fénix · Rama local `feat/piloto-grupo-fenix` en `479d8a3` con trabajo local de Wix. Producción en Vercel en `bc4916e`.

**Recomendación: mantener la boletera en pruebas.** El mismo ID queda protegido bajo concurrencia, pero se reprodujeron dos boletos para una misma butaca tras sustituir el plano. Los cursos tampoco tienen el checkout configurado en producción.

## Inventario y órdenes

| Prioridad | Evidencia | Cambio recomendado y criterio de aceptación |
|---|---|---|
| Crítica | En PostgreSQL 16 local, se pagó A1, se guardó otra versión donde la misma butaca se llama A1-new y se simuló su pago. Resultado de la función SQL del proyecto, dos boletos. Los dos planos pasaron el validador. | Con ventas, impedir cambios de identidad, ubicación, fila, numeración, zona y capacidad que invaliden los lugares vendidos. Comprobar en la misma transacción del guardado. Permitir solo ediciones compatibles y exigir migración explícita para reemplazos. El caso debe terminar con un boleto. |
| Crítica si se vende en paralelo | La importación copia la ocupación de Wix una vez. No consulta ni reserva el inventario de Wix al pagar por Stripe. La cartera de Wix consulta pedidos, pero no aparta esas butacas en el plano local. | Elegir un único canal de venta por evento o separar cupos físicamente. Reimportar antes de abrir no garantiza exclusión durante la venta. |
| Alta | El validador aceptó dos IDs diferentes con idéntica zona, fila, etiqueta y coordenadas. | Rechazar duplicados físicos y etiquetas ambiguas por sección y fila, preservando numeraciones legítimas de secciones distintas. |
| Alta | En clientes de 320 y 375 px, al simular HTTP 409 permanecieron el asiento y el botón de pago habilitado. Tampoco se actualiza el inventario antes de reintentar. | Recargar disponibilidad, quitar los lugares perdidos, conservar los disponibles y mostrar el motivo junto al carrito. |
| Media | El webhook puede reenviar correos al volver a recibir un evento pagado. El emisor selecciona boletos por título y etiqueta en la cartera del comprador. | Consultar los boletos por ID de pedido y deduplicar el envío por boleto. Dos avisos de Stripe deben producir un único correo por boleto. |
| Media | El servidor consulta secuencialmente Stripe por cada orden pendiente al abrir el plano. Un fallo puede mantener el lugar apartado hasta que se concilie la sesión. | Reconciliar en segundo plano y medir el tiempo de carga con decenas de apartados. Evitar liberar una sesión todavía pagable. |

### Qué sí pasó las pruebas

- Se ejecutó [el SQL del repositorio](../docs/sql/seatjs.sql) en una base desechable con usuarios ficticios. Veinte conexiones intentaron reservar A1. Una ganó y 19 recibieron el rechazo de lugar apartado. La función bloquea el evento con FOR UPDATE y compara los conjuntos de lugares.
- Una selección mixta que contenía A1 se rechazó completa. Guardar con apartados activos y reservar con una revisión antigua también fallaron. Un lugar liberado volvió a estar disponible.
- Dos confirmaciones simuladas para el mismo pedido generaron un boleto. Liberarlo después del pago no abrió el lugar.
- La prueba usa las operaciones de la función SQL directamente. No verifica la versión instalada en Supabase, el cobro en Stripe, la entrega de correos ni un escaneo de acceso físico.

## Diseñador y experiencia móvil

Se ejecutó la página Astro real en Edge con tacto emulado, catálogo local, API simulada y el archivo de Puebla del repositorio. El plano importado tenía 2,570 asientos, seis zonas y 180 ocupados en esa captura histórica. El archivo no indica la disponibilidad actual.

- **Admin, 390 × 844.** El primer campo aparece a 755 px del borde superior. El mapa vacío y la leyenda ocupan casi toda la primera pantalla. Conviene mostrar el importador primero y ocultar el mapa hasta cargarlo. Se importó el archivo, se bloqueó un asiento y se verificó que llegó al guardado simulado.
- **Alcance del editor.** Permite importar por enlace o JSON, ajustar precios por zona, bloquear, descargar y guardar. No hay herramientas visuales para crear desde cero filas, curvas, zonas o escenario. El convertidor limita ciertos bloques de Wix a una fila y rechaza cambios individuales. La carga de un archivo propio ignora sus bloqueos guardados y conserva los del diseño abierto que coincidan por ID. Probar exportación y restauración en un evento vacío antes de confiar en la copia.
- **Cliente, 375 × 812 y 320 × 568.** Sin desbordamiento horizontal de la página. Se eligió una butaca y se abrió el desglose con precio. Desde la vista general hicieron falta tres toques en la prueba, dos de zoom y uno de selección. Los círculos pasaron de 2 a 18 y 15 px respectivamente. En 320 px el carrito expandido tapa parte del plano. El botón sigue diciendo «Ver mis lugares» aun abierto. Priorizar un acercamiento que permita seleccionar con precisión, una vista de detalle y un control «Ocultar lugares».
- No se probaron iPhone, Android físicos, teclado nativo ni el regreso desde un navegador externo.

| Cliente | Admin |
|---|---|
| [Mapa 375](cliente-375.png) · [Selección 375](seleccion-375.png) | [Primera pantalla](admin-inicio.png) |
| [Mapa 320](cliente-320.png) · [Selección 320](seleccion-320.png) | [Precios y guardado](admin-precios.png) |

## Por qué fallan los cursos

El catálogo y los cursos existentes pasan por [checkout/session](../src/pages/api/checkout/session.ts). La respuesta 503 indicada ocurre cuando [getStripe](../src/lib/stripe-server.ts) no obtiene STRIPE_SECRET_KEY. También la requiere checkout/status. La ruta sale antes de iniciar sesión con Stripe. No depende de la antigüedad del curso.

| Flujo | Estado observado en los metadatos de Vercel Production |
|---|---|
| Cursos y entradas simples | Falta STRIPE_SECRET_KEY. El webhook general también requiere STRIPE_WEBHOOK_SECRET y SUPABASE_SERVICE_ROLE_KEY, ausentes. La consulta de estado no sustituye la inscripción del webhook. |
| Plano propio | STRIPE_TEST_SECRET_KEY y SEATJS_SERVER_KEY figuran como sensibles. El código acepta solo sk_test_ para este checkout. No se comprobó la validez del valor. Falta STRIPE_TEST_WEBHOOK_SECRET para el aviso firmado. La app puede conciliar al regresar o abrir Mis boletos. |
| Correo de boletos | No figuran RESEND_API_KEY ni EMAIL_FROM. El emisor omite el envío al faltar cualquiera. |
| Cartera de Wix local | No figura WIX_API_KEY en producción. El código de la cartera sigue en la rama local. Es independiente del error de checkout. |

El panel [oculta los secretos guardados](https://vercel.com/docs/environment-variables/sensitive-environment-variables). Solo se revisaron nombres, tipos y entornos. Los registros recientes no aportaron una transacción para comprobar el cobro. La ventana de 30 minutos no devolvió coincidencias para checkout/session.

**Prueba de aceptación pendiente.** Usar un entorno aislado con Stripe de prueba y datos separados. Configurar las variables del flujo correspondiente y sus firmas independientes para /api/stripe/webhook y /api/stripe/webhook-asientos. Verificar que una compra de curso genera exactamente una inscripción sin depender de volver al navegador. Reenviar el evento y comprobar que no duplica el acceso. No conectar una clave de prueba automáticamente a cursos de producción porque se podrían otorgar accesos reales por pagos simulados. [Documentación de Stripe](https://docs.stripe.com/checkout/fulfillment).

## Reproducción local desde app

Ejecutar con Node 24, dependencias instaladas, Edge y PostgreSQL 16. El script de base usa PG_AUDIT_BIN para elegir otra carpeta de binarios. Genera una contraseña temporal y un directorio nuevo y detiene el servidor al terminar. El script móvil inicia Astro en localhost, reemplaza las consultas por datos ficticios y vuelve a generar las capturas.

```powershell
npm test
npm run test:sandbox
node --experimental-strip-types --test sandbox/wix-orders.test.mjs
node audit/asientos-pg.mjs
node audit/boletera-movil.mjs
```

Pasaron las 28 pruebas previas (8 de plano, 8 de sandbox y 12 de Wix). Los dos scripts adicionales son diagnósticos. Su salida puede mostrar fallos funcionales aunque el proceso termine correctamente.
