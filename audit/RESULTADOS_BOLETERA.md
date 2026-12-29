# Boletera de Grupo Fénix · Verificación local

Seguimiento de la [auditoría inicial](AUDITORIA_BOLETERA.md). El proyecto sigue local, sin aplicar SQL en producción, cambiar Vercel ni publicar la rama.

## Qué se comprobó

| Prueba | Resultado |
| --- | --- |
| PostgreSQL 16 desechable con [el SQL actualizado](../docs/sql/seatjs.sql) | De 20 intentos simultáneos, 1 obtuvo la butaca y 19 fueron rechazados. Confirmar dos veces dejó un boleto. Reemplazar A1 por otro ID tras pagar falló. Cambiar precios siguió permitido. |
| Plano | Se rechazan lugares superpuestos y numeraciones ambiguas. Los apartados y ventas protegen la geometría. El editor admite zonas, filas curvas, escenario, desplazamiento, deshacer, precios y bloqueos. |
| Stripe Sandbox con usuarios y catálogo ficticios | Checkout pagado y estado confirmado para curso de 150 MXN, entrada simple de 375 MXN y asiento de 240 MXN. Sin cargo real. |
| Webhook local firmado y correo simulado | Se rechazó la firma inválida. Repetir el evento válido produjo un solo envío por boleto. No se probó la entrega externa. |
| Cliente en Edge con tacto emulado a 320 y 375 px | El mapa de 2,570 lugares permite acercar con un toque y seleccionar con otro. Las marcas pasaron de 2 a 30 px. Un conflicto de disponibilidad actualizó el carrito y desactivó el pago al quedar vacío. |
| Administración a 390 px | El importador subió de 755 a 271 px. Se probó el guardado simulado, un diseño de 48 lugares y un JPEG sintético de 84 marcas en 7 filas. |

Las sesiones pendientes de otros compradores se consultan en segundo plano en grupos de cuatro. Falta medir la latencia bajo carga real y probar en teléfonos físicos.

## Cómo probar

1. En Administración → Eventos → Entradas, elegir Plano de asientos y abrir el diseñador. Crear filas o subir una imagen frontal de un plano con butacas distinguibles. Ajustar detección, corregir marcas, verificar filas y asignar precios antes de guardar. El análisis se ejecuta en el dispositivo. Una fotografía de la sala en perspectiva requiere trazado manual.
2. Abrir el mismo evento con dos cuentas de prueba. Elegir la misma butaca y avanzar al pago desde ambas. Solo una debe llegar a Checkout. Completar con una [tarjeta de prueba de Stripe](https://docs.stripe.com/testing) y revisar el asiento y QR en Mis boletos.
3. Probar también un curso y una entrada simple. En modo de prueba muestran la confirmación sin crear inscripciones ni entradas reales. El plano sí registra apartados y boletos de prueba en la base configurada. Usar un evento aislado.
4. Elegir un canal de venta por evento. Desvincular Wix en la app no cierra la venta en el sitio externo. Detenerla allí antes de vender el mismo cupo en el plano interno. Los planos importados por enlace ahora se actualizan al consultar. Ver [sincronización Wix](WIX_DISPONIBILIDAD.md).

## Preparación de un entorno integrado

- Configurar Supabase, aplicar el SQL actualizado y comprobar que SEATJS_SERVER_KEY corresponda a la configuración de la base. Usar STRIPE_MODE=test y STRIPE_TEST_SECRET_KEY en el servidor. Dejar STRIPE_API_BASE sin definir.
- Registrar /api/stripe/webhook-asientos en Stripe Sandbox para checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed y checkout.session.expired. Configurar STRIPE_TEST_WEBHOOK_SECRET. Para correo configurar RESEND_API_KEY y EMAIL_FROM.
- Verificar el retorno desde el navegador móvil, la recepción del webhook, el QR en cartera y el correo con servicios conectados. Las pruebas separadas con Stripe y PostgreSQL no cubren ese recorrido completo.

## Repetición desde app

```powershell
npm test
npm run test:sandbox
node --experimental-strip-types --test sandbox/wix-orders.test.mjs
node audit/asientos-pg.mjs
node audit/boletera-movil.mjs
node audit/stripe-pruebas.mjs
npm run check
npm run build
```

Para crear sesiones en Sandbox se usa `node --env-file=.env.local audit/stripe-pruebas.mjs --stripe`. Agregar `--pagar-test` para completar pagos de prueba en Edge. El proyecto [plano-foto](https://github.com/Daleth-Barreto/plano-foto) se prueba por separado con `npm test`. La app usa una copia local para poder compilar sin acceso al repositorio privado.

[Diseñador](nuevo-manual.png) · [Importación](nuevo-foto.png) · [Selección móvil](nuevo-seleccion-320.png)
