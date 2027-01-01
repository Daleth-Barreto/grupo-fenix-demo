import type { TarifaWix } from '../types/index.ts'

// Comisión por entrada que Wix Events traslada al comprador. Todo en centavos.
// https://support.wix.com/en/article/wix-events-about-wix-ticket-service-fees
export function desgloseWix(entradas: { precio: number | null; comision?: boolean }[]) {
  let base = 0, cargo = 0
  for (const { precio, comision } of entradas) {
    if (precio == null || precio < 0 || typeof comision !== 'boolean') return null
    const cents = Math.round(precio * 100)
    if (!Number.isSafeInteger(cents)) return null
    base += cents
    if (comision) cargo += Math.round(cents / 40)
  }
  return { base, cargo, total: base + cargo }
}

// Los nombres, el orden y el precio pueden repetirse entre zonas.
export function comisionesPorZona(definitions: Record<string, string>, tarifas: TarifaWix[] = []) {
  const porId = new Map(tarifas.map(t => [t.id, t.fee]))
  return Object.fromEntries(Object.entries(definitions).map(([zona, id]) => [zona, porId.get(id)]))
}

const mxn = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
export const importeWix = (cents: number) => mxn.format(cents / 100)
