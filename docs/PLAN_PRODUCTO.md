# Plan de producto de Grupo Fénix

## Objetivo

Lanzar una plataforma que permita comprar y cursar formación en línea, asistir a transmisiones en vivo y comprar entradas para congresos. El primer piloto debe incluir un curso publicado, un live programado y un congreso de prueba con venta y registro de asistencia desde el celular.

La revisión corresponde al código local en `1a9e0a0`. La presencia de una función en el repositorio indica avance de desarrollo. Su operación en Preview y Production requiere validar datos, configuración y flujos completos. El `TODO.md` incluye pendientes que ya tienen implementación, como el panel administrativo, el webhook de pagos y el acceso a cursos.

## Avances y brechas

| Área | Existe en el repositorio | Falta validar o construir |
| --- | --- | --- |
| Cursos en línea | Catálogo, módulos y lecciones, reproductor, progreso, cuestionarios, administración de contenidos y control de acceso por inscripción. El checkout admite cursos. | Publicar un curso real y verificar compra, acceso, reanudación del video y guardado de avance. Comprobar que las URLs de videos restringidos respeten el acceso previsto. Definir cuándo se emite una constancia y quién la autoriza. |
| Lives | Panel de programación, sala, reproductor HLS, integración Owncast, estados y acceso por inscripción a curso o evento. Un live desvinculado está abierto a usuarios con sesión. | Ensayar la transmisión real con OBS, Owncast y HTTPS. Probar acceso restringido, reconexión y reproducción móvil. Acordar si se necesita grabación y publicación posterior. |
| Entradas a congresos | Catálogo, administración de entradas por evento, Stripe Checkout en MXN, órdenes, comprobantes, boleto QR y check-in por día. Hay admisión, hospedaje y anticipo de reservación. | Validar un pago completo en Preview. El esquema actual usa `sold_out` por tipo de entrada. Faltan cupos transaccionales, inventario por asiento, bloqueos temporales y emisión de un boleto por asiento cuando se compran varios. |

La nota aportada sugiere que la boletera actual utiliza Wix Events. Tomar sus pantallas y categorías como referencia funcional y solicitar el plano autorizado, la numeración, el aforo y las tarifas del recinto elegido. Los precios del ejemplo son ilustrativos hasta que Grupo Fénix los confirme.

## Orden de implementación

### 1. Validar la base en Preview

- Mantener Astro, React, Supabase, Vercel, Stripe Checkout y Owncast. Usar datos de prueba y un despliegue estable para los webhooks. Revisar qué scripts de `docs/sql` están aplicados y versionar las migraciones nuevas.
- Configurar las credenciales de Stripe Sandbox, la firma del webhook y el acceso de servicio de Supabase. Hacer un pago de prueba, confirmar que el webhook responde correctamente y revisar orden, inscripción y confirmación. Repetir un evento y comprobar que el proceso no duplica registros ni boletos.
- Verificar roles y políticas de acceso en Supabase con cuentas de alumno y personal. Probar checkout y reproducción móvil en iOS y Android.

### 2. Cerrar cursos en línea y lives con pilotos reales

- **Cursos.** Cargar un curso desde el panel con al menos un módulo, lecciones y cuestionario. Probar la secuencia publicar → comprar → entrar → continuar en otro dispositivo → completar. Verificar que otra cuenta no pueda abrir la lección ni acceder directamente a un video restringido.
- **Lives.** Programar un live abierto a usuarios con sesión y otro asociado a un curso o congreso. Ensayar el ciclo programado → en vivo → finalizado, una pérdida temporal de señal y el acceso desde móvil. Revisar que un alumno que ya completó el curso tenga el acceso esperado, porque hoy el endpoint del live busca inscripción `activo` y el acceso al curso admite también `completado`.
- Ajustar el origen de video para proteger transmisiones privadas si las URLs HLS resultan accesibles fuera de la app. Si se decide publicar repeticiones, definir su retención, permisos y ubicación dentro del curso o congreso.

### 3. Lanzar venta por tipo o zona con cupo real

- Configurar un congreso piloto con datos aprobados y uno o más tipos de entrada. Añadir a Supabase una reserva de cupo atómica que compruebe disponibilidad antes de abrir Checkout, confirme al recibir el webhook firmado y libere cupo al vencer o cancelarse el pago.
- Mantener diferenciado el **anticipo comercial** del **bloqueo temporal de inventario**. El anticipo actual deja la inscripción pendiente de liquidación. Definir si consume cupo, cuánto dura y cómo se registra el saldo.
- Conservar el flujo de comprobantes, QR y check-in. Probar que dos compradores disputando el último lugar no puedan comprarlo ambos y que un QR repetido o de otro congreso arroje el estado correcto.
- Para el piloto usar tarjeta. Agregar métodos de pago diferido cuando exista una regla de inventario que cubra el plazo de confirmación y el tratamiento de pagos tardíos.

### 4. Incorporar asientos numerados para congresos que los requieran

Si el siguiente congreso requiere asiento asignado desde el primer día, integrar esta fase antes de abrir su venta. Para un piloto con plazo ajustado, evaluar Seats.io con un plano real, el costo por uso y una prueba de expiración. Para un editor propio, usar el stack actual y comenzar con importación de un plano y una plantilla de asientos. Ampliar después a generación de filas, zonas y edición visual. [Reservas temporales en Seats.io](https://docs.seats.io/docs/api/temporarily-hold-objects/)

- Separar **plantilla de recinto** de **inventario del congreso**. Versionar el mapa y fijar una versión al publicar el evento. Mantener IDs estables para zona, fila y número. Guardar precio, disponibilidad y bloqueos por evento y asiento. El mismo asiento físico puede estar vendido en un congreso y disponible en otro.
- Diseñar un selector móvil con zoom y una lista accesible por zona y fila. Validar disponibilidad y precio en servidor. Con inventario propio, reservar todos los asientos de una orden en una transacción o rechazarla completa. Con un proveedor, usar su API como fuente de disponibilidad y reconciliarla con las órdenes de Supabase.
- Coordinar el vencimiento de Checkout con el de la reserva. Stripe permite programar la expiración de Checkout desde 30 minutos después de crear la sesión. Un bloqueo de 15 minutos requiere una estrategia explícita de cierre de la sesión o un plazo coordinado más largo. Mantener tarjeta para el primer piloto numerado. Antes de liberar inventario, resolver qué ocurre si el pago está en curso, y enviar cualquier pago tardío sin asiento a revisión y resolución. [Expiración de Stripe Checkout](https://docs.stripe.com/api/checkout/sessions/create#checkout_session_create-expires_at)
- Confirmar pago y asignar asientos con manejo idempotente del webhook. Modelar una línea de orden y un boleto con QR por asiento. Separar comprador, asistente e inscripción cuando una persona compre varias entradas. Adaptar el check-in al QR individual y preservar la validación de boletos ya emitidos.
- Dar al personal un panel para ver disponibilidad por zona, bloquear asientos, consultar órdenes y resolver incidencias. Ensayar dos compradores por el mismo asiento, compra múltiple, recarga, expiración, pago tardío, webhook duplicado y escaneo desde dos dispositivos.

### 5. Operar y lanzar

- Publicar desde el sitio actual mediante un enlace al checkout de Grupo Fénix. Para cada congreso, usar una sola fuente de inventario y acordar cómo se incorporan entradas que ya se hayan vendido por Wix u otros canales.
- Antes de habilitar cobros reales, verificar las credenciales Live, el webhook del dominio final y el redeploy. Hacer un ensayo de acceso en el recinto con el personal y los dispositivos de escaneo.
- Tratar Stripe Tax, la factura de Stripe y el CFDI como entregables explícitos. Confirmar si los precios incluyen impuestos y si la emisión fiscal debe estar disponible desde el primer día. Definir el proveedor autorizado para CFDI y el flujo de correcciones o cancelaciones antes de ofrecerlo.

## Decisiones que afectan el primer lanzamiento

| Decisión | Supuesto de trabajo |
| --- | --- |
| Primer congreso y modalidad | Un congreso piloto. Usar venta por tipo o zona si permite admisión general. Adelantar asientos numerados si el recinto los exige. |
| Plano, cupos y precios | Grupo Fénix aprueba mapa, aforo, categorías, precios y asientos bloqueados antes de publicar. |
| Compras múltiples y anticipos | Definir máximo por orden, datos requeridos por asistente y condiciones para liquidar un anticipo. |
| Cursos y lives del piloto | La operación aporta un curso listo para publicar, una señal de ensayo y una persona responsable de iniciar y cerrar la transmisión. |
| Fiscal | Tratar los precios con impuestos incluidos como hipótesis de pruebas. Confirmar el criterio y la emisión de CFDI antes de habilitar esa función para clientes. |

**Primer entregable técnico**. Un piloto en Preview que demuestre compra y acceso a un curso, reproducción de un live programado y compra de un boleto con QR que el personal pueda validar. Si el primer congreso exige asiento numerado, el mismo piloto debe demostrar que dos personas no pueden comprar el mismo asiento.

## Habilitar el cupo en Preview

1. Aplicar [la migración de cupos](sql/cupos_entradas.sql) después de la migración de tipos de entrada y antes de desplegar esta versión. Configurar el webhook de Stripe Sandbox antes de habilitar ventas.
2. En **Admin → Eventos → Entradas**, usar un evento de prueba y asignar un cupo total a un tipo de entrada. Un campo vacío conserva la venta sin límite y cero impide nuevas compras. El cupo cuenta órdenes pagadas y pendientes de ese tipo, incluidas las anteriores al cambio. Para el primer piloto usar admisión, ya que los anticipos pagados cuentan para el cupo de su propio tipo y su liquidación sigue siendo manual.
3. Probar con dos cuentas y cupo uno. La primera debe obtener el enlace y la segunda debe recibir un aviso de agotado. Completar el pago en Sandbox y verificar la orden pagada y el QR. En otra prueba, dejar vencer la sesión y confirmar que, tras el webhook de expiración, la segunda cuenta ya pueda comprar.
4. Las entradas con cupo usan tarjeta y Checkout con una duración inicial de 31 minutos. Volver desde Checkout mantiene la reserva para que el comprador pueda continuar el pago. Si falta una entrega del webhook, revisar la sesión Stripe y reenviar el evento antes de intervenir en la orden.

## Configurar un congreso con asientos

1. Aplicar [asientos_congresos.sql](sql/asientos_congresos.sql) después de la migración de cupos y antes del despliegue.
2. En **Admin → Eventos → Entradas**, crear un tipo de admisión con nombre y precio para cada tarifa. Usar tipos nuevos si los anteriores ya tienen compras sin asiento.
3. En **Admin → Eventos → Mapa de asientos**, crear cada zona indicando el tipo de admisión, el número de filas y los lugares por fila. Se pueden reutilizar las medidas de una zona de otro congreso y bloquear lugares antes de vender.
4. Desde el celular, abrir **Congresos**, elegir el tipo de entrada y tocar un asiento. El checkout comprueba nuevamente la disponibilidad al iniciar el pago. Si se confirma, el asiento se muestra en el boleto QR y en el correo del cliente.

Cada compra asigna un asiento y emite el boleto de la inscripción actual. El editor genera zonas rectangulares, con filas numeradas y precios que provienen del tipo de entrada. Las reservas se guardan por congreso.

### Asistente y venta desde varias páginas

El asistente guía al admin desde **Evento 1/3** a **Entradas 2/3** y **Asientos 3/3**. El evento nuevo es un borrador hasta pulsar Publicar. Para habilitar esta versión se aplica [borradores_eventos.sql](sql/borradores_eventos.sql) después de la migración de asientos y antes del despliegue.

La ficha pública del Encuentro de Psicología usa Wix Events. Su selector muestra el plano del Auditorio Metropolitano de Puebla, sectores de colores, escenario, zoom, precios, alternativa por lista y un carrito. Su comportamiento coincide con Wix Seating Map. El plano específico y la pasarela de cobro requieren información del administrador para confirmarse. [Evento de referencia](https://www.eventosgrupofenix.com/event-details/encuentro-internacional-universitario-de-psicologia) · [Editor de asientos de Wix](https://support.wix.com/es/article/wix-events-crear-un-mapa-de-asientos)

Cada página promotora puede usar un botón que abre el mismo enlace **`/boletos/<id-del-evento>`** de Grupo Fénix. Wix, otra web y la app comparten el inventario en Supabase y la misma reserva en servidor. Se puede usar un subdominio de boletería al conectar el dominio. Si se necesita incrustar un selector más adelante, crear una vista específica y limitar qué dominios pueden integrarla.

Para reproducir la geometría de un recinto real hace falta su plano autorizado. La siguiente evolución puede guardar un fondo, secciones con coordenadas y curvas de filas como plantilla versionada. Cada evento conserva la disponibilidad y tarifas de su propia versión. El mapa actual presenta zonas y filas ampliables, con leyenda y botones táctiles, a partir de las dimensiones configuradas.

## Aplicación móvil y pagos en tiendas

1. **Registro de instalaciones.** Aplicar [instalaciones_app.sql](sql/instalaciones_app.sql) antes de desplegar. Cada navegador o app guarda un UUID por cuenta y lo actualiza al entrar o volver a la app. La cuenta puede ver sus instalaciones en **Configuración → Dispositivos recientes**. Safari, Chrome y las PWA se registran como web. El puente nativo de Capacitor identifica iOS o Android cuando exista la app empaquetada. El registro no participa en la autorización de compras.
2. **Cliente nativo.** Definir el Bundle ID y el Application ID de Grupo Fénix. Empaquetar el cliente móvil con Capacitor y mantener las APIs de Astro/Supabase en el servidor. Validar sesión, enlaces de retorno, reproductor, permisos de cámara para QR y navegación con teclado, barra de estado y áreas seguras en dispositivos reales.
3. **Catálogo de compra.** Mantener un producto de admisión presencial separado de cada acceso digital. La entrada presencial usa Stripe. Los cursos grabados y lives grupales de pago dentro de la app usan StoreKit en iOS y Play Billing en Android. Asociar cada producto interno a su SKU por tienda. [Reglas de Apple](https://developer.apple.com/app-store/review/guidelines/#payments) · [Reglas de Google Play](https://support.google.com/googleplay/android-developer/answer/9858738)
4. **Verificación y restauración.** Enviar la transacción de Apple o el token de Google al servidor para verificar proveedor, producto y entorno antes de registrar el pago. Asociar el acceso a la cuenta de Supabase, con idempotencia por transacción y avisos de reembolso o revocación de cada tienda. Verificar restauración tras reinstalar y al cambiar de dispositivo. [Notificaciones de Apple](https://developer.apple.com/documentation/appstoreservernotifications) · [Integración de Play Billing](https://developer.android.com/google/play/billing/integrate)

La primera versión del registro guarda plataforma, versión del cliente y fechas de actividad. Los tokens de notificaciones nativas se incorporarán al habilitar avisos con el SDK correspondiente.
