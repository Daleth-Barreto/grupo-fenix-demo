# Auditoría de transmisiones y compras móviles

Fecha de inspección: 12 de diciembre de 2026. Se consultó Supabase Production en modo de solo lectura. Los cambios de este trabajo se mantienen en local.

## Hallazgo confirmado en producción

Supabase devolvió **dos transmisiones en estado `en_vivo`**. Ambas llevaban más de 24 horas en ese estado y ninguna tenía fecha de cierre registrada. El inicio más antiguo era el **22 de noviembre de 2026, 12:00 h de Ciudad de México**. Esta consulta confirma el estado de los registros y sus fechas. La señal de Owncast no se consultó.

| Hallazgo | Consecuencia | Corrección local |
| --- | --- | --- |
| El banner solo filtraba por `status = 'en_vivo'`. | Un directo olvidado podía seguir anunciado durante semanas. | La API exige un inicio reciente y un cierre aún vigente. Un inicio futuro se muestra como programado en la sala. |
| El banner y la sala consultaban al montar. | Una pestaña abierta seguía mostrando el resultado anterior. | Ambas pantallas vuelven a consultar cada 30 segundos mientras están visibles. |
| El estado podía cambiar sin registrar cuándo inició o terminó. | Faltaban fechas para distinguir una emisión activa de un registro antiguo. | [Migración de ciclo de lives](../docs/sql/ciclo_lives.sql) para registrar entrada y salida de estados en Supabase. |
| Supabase Production tiene una política de lectura de `lives` para `PUBLIC` y concede lectura de `hls_url` a `anon` y `authenticated`. | La API de sala revisa la inscripción, pero la lectura directa de la tabla permite saltarse ese control. La auditoría confirmó permisos y políticas sin recuperar URLs. | Antes de cobrar por un live, retirar la lectura pública de la URL, probar aislamiento con cuentas sin inscripción y proteger el origen HLS con autorización de corta duración. |

### Criterios de cierre

- Para el cliente, una sesión termina al llegar `ended_at` o a las **24 horas** de su inicio efectivo, lo que ocurra primero. Las 24 horas son un límite de respaldo para directos olvidados. Los estados manuales `finalizado` y `cancelado` se conservan.
- Mientras el cambio esté en local, un administrador puede cerrar manualmente los dos registros antiguos desde **Admin → En vivo → Editar → Estado → Finalizado**. Esto deja sus registros en el historial. Esta auditoría no cambió esos estados.
- El trigger propuesto aplica a nuevas transiciones. Antes de un despliegue posterior, comprobar que el nuevo horario de inicio se registre, que finalizar un live lo retire de Inicio y que editar el título de un live activo no cambie su hora de inicio.
- Los avisos antiguos de la campana son un historial distinto al banner de Inicio. La sala debe mostrar «finalizó» cuando se abre un enlace antiguo.

## Compras digitales en Sandbox

### Alcance de esta primera etapa

El [laboratorio local](../sandbox/store-billing/verification.ts) cubre productos de pago único no consumibles. Un SKU de cada tienda se vincula a un curso o live. Se comprueba que el proveedor, el producto y la cuenta coincidan, que la compra sea de prueba y que un recibo repetido no conceda acceso dos veces. El registro de accesos es efímero y solo existe en memoria durante el ensayo.

- **Apple.** La función recibe la transacción firmada y delega su verificación criptográfica a un adaptador de servidor. Valida que la transacción decodificada sea de Sandbox, corresponda al bundle y a `appAccountToken` y no esté revocada. Las pruebas simulan el adaptador. Falta unirlo a `SignedDataVerifier`, crear los productos de App Store Connect y completar compras con StoreKit en iOS.
- **Google.** La función modela la consulta de un token mediante Android Publisher API, usando un token OAuth del backend. Exige compra de licencia de prueba confirmada, cuenta ofuscada coincidente y producto sin consumir ni reembolsar. Identifica si falta reconocimiento. Las pruebas sustituyen la respuesta HTTP. Faltan el cliente Play Billing, el reconocimiento tras guardar el acceso y una compra de un tester autorizado.
- **Persistencia.** Antes de conectar ambas tiendas a la app se necesita un registro de compras verificadas y permisos por cuenta. Los cursos pueden reutilizar el acceso por inscripción. Un live individual necesita una autorización por `live_id`, con vigencia de acceso definida y manejo de cancelación y reembolso. Los lives ligados a congresos y la boletera presencial conservan el flujo de inscripción existente.

### Cómo correr el ensayo

```sh
npm run test:sandbox
```

Se prueban fin de transmisión, selección de SKU, rechazo de compras Live, pagos pendientes o revocados, cuenta incorrecta y restauración repetida. Ninguna de estas pruebas llama a las tiendas, cobra o escribe en Supabase.

Para el siguiente ensayo en dispositivos, usar un curso y un live ficticios en cada tienda, un usuario de Apple Sandbox y un tester de licencia en Google Play. Verificar compra aprobada, cancelación, restauración después de reinstalar, reconocimiento en Google y retiro de acceso tras un reembolso simulado. Mantener las credenciales y los permisos de ensayo fuera de Vercel Production.

## Referencias

- [Apple App Store Server API](https://developer.apple.com/documentation/appstoreserverapi/get-transaction-info)
- [Apple appAccountToken](https://developer.apple.com/documentation/appstoreserverapi/appaccounttoken)
- [Biblioteca oficial de Apple para Node](https://github.com/apple/app-store-server-library-node)
- [Google ProductPurchaseV2](https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2)
- [Prueba de productos de pago único en Google Play](https://developer.android.com/google/play/billing/test/one-time)
