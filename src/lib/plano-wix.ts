// Convierte lo que entrega Wix (plano de asientos, ocupación y precios) al formato propio.
// Sirve en el servidor (al importar por enlace) y en el navegador (al subir el archivo de Wix).
import { FORMATO, type AsientoCrudo, type Fila, type Letrero, type Plano, type Zona } from './plano.ts'

type WixLugar = { id?: string; index?: number; label?: string | number; capacity?: number; categoryId?: number }
type WixElemento = {
  type?: string; title?: string; categoryId?: number; places?: WixLugar[]; overrides?: unknown[]
  uiProperties?: { x?: number; y?: number; width?: number; height?: number; rotationAngle?: number; shapeType?: string; text?: string; fontSize?: number }
  multiRowProperties?: { curved?: boolean; curveRadius?: number; curveAngleFrom?: number; curveAngleTo?: number; rows?: { title?: string; capacity?: number }[] }
}
type WixPlan = { externalId?: string; title?: string; totalCapacity?: number; categories?: { id: number; externalId?: string; title?: string; config?: { color?: string } }[]; sections?: { title?: string | null; elements?: WixElemento[] }[] }
export type ImportacionWix = { sourceUrl?: string; plan: WixPlan; places?: { placeId: string; occupied: number }[]; prices?: Record<string, number | null>; importedAt?: string }
export type Ocupacion = { sourceUrl?: string; eventId?: string; occupied: string[]; importedAt?: string }

const PALETA = ['#f59e0b', '#10b981', '#0ea5e9', '#a855f7', '#ef4444', '#64748b', '#ec4899', '#84cc16']
const redondear = (n: number) => Math.round(n * 10) / 10

function color(valor: unknown, i: number) {
  if (typeof valor === 'string') {
    if (/^#[a-f\d]{6}$/i.test(valor)) return valor.toLowerCase()
    const rgb = /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/.exec(valor)
    if (rgb && rgb.slice(1).every((n) => Number(n) <= 255)) return '#' + rgb.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')
  }
  return PALETA[i % PALETA.length]
}

/** Posición de cada asiento de una fila de Wix: centrada en su caja, girada y, si aplica, en arco. */
function posiciones(el: WixElemento, cantidad: number): [number, number][] {
  const ui = el.uiProperties ?? {}
  const mr = el.multiRowProperties ?? {}
  const [x, y, ancho, alto] = [ui.x, ui.y, ui.width, ui.height].map(Number)
  if (![x, y, ancho, alto].every(Number.isFinite) || ancho <= 0) throw Error('Faltan coordenadas del plano.')
  const cx = x + ancho / 2, cy = y + alto / 2
  const giro = (Number(ui.rotationAngle) || 0) * Math.PI / 180
  const cos = Math.cos(giro), sin = Math.sin(giro)
  const puntos: [number, number][] = []
  const radio = Number(mr.curveRadius)
  const apertura = mr.curved ? ((Number(mr.curveAngleTo) - Number(mr.curveAngleFrom) + 360) % 360) * Math.PI / 180 : 0
  for (let i = 0; i < cantidad; i++) {
    let lx: number, ly: number
    if (apertura > 0 && radio > 0) {
      // Arco con la parte alta al centro (las filas abrazan el escenario, que queda abajo).
      const flecha = radio * (1 - Math.cos(apertura / 2))
      const ang = -apertura / 2 + apertura * (i + 0.5) / cantidad
      lx = radio * Math.sin(ang)
      ly = radio * (1 - Math.cos(ang)) - flecha / 2
    } else {
      lx = -ancho / 2 + ancho * (i + 0.5) / cantidad
      ly = 0
    }
    puntos.push([redondear(cx + lx * cos - ly * sin), redondear(cy + lx * sin + ly * cos)])
  }
  return puntos
}

export function planoDesdeWix(datos: ImportacionWix): { plano: Plano; precios: Record<string, number | null>; wix?: Ocupacion } {
  const plan = datos?.plan
  if (!plan || !Array.isArray(plan.sections) || !Array.isArray(plan.categories)) throw Error('El archivo no trae un plano de Wix.')
  const zonas: Zona[] = plan.categories.map((c, i) => ({ clave: 'wix-' + c.id, nombre: String(c.title || 'Zona ' + (i + 1)).slice(0, 80), color: color(c.config?.color, i) }))
  const claves = new Set(zonas.map((z) => z.clave))
  const filas: Fila[] = []
  const letreros: Letrero[] = []
  const ids = new Set<string>()
  for (const seccion of plan.sections) {
    for (const el of seccion.elements ?? []) {
      if (el.type === 'SHAPE') {
        const ui = el.uiProperties ?? {}
        if (ui.shapeType === 'TEXT' && typeof ui.text === 'string' && ui.text.trim()) {
          const [x, y, w, h] = [ui.x, ui.y, ui.width, ui.height].map(Number)
          if ([x, y, w, h].every(Number.isFinite)) letreros.push({ x: redondear(x + w / 2), y: redondear(y + h / 2), texto: ui.text.trim().slice(0, 80), tam: Math.max(12, Number(ui.fontSize) || 40) })
        }
        continue
      }
      const lugares = el.places ?? []
      if (!lugares.length) continue
      const filasWix = el.multiRowProperties?.rows ?? []
      if (el.type !== 'MULTI_ROW' || filasWix.length !== 1) throw Error('Este plano de Wix tiene un tipo de bloque que todavía no se puede importar.')
      if ((el.overrides?.length ?? 0) > 0) throw Error('Una fila de Wix tiene cambios individuales que todavía no se pueden importar.')
      const cantidad = lugares.length
      const puntos = posiciones(el, cantidad)
      const zonaFila = 'wix-' + el.categoryId
      if (!claves.has(zonaFila)) throw Error('Una fila de Wix no tiene zona.')
      // Wix permite asientos de otra zona dentro de una fila: se separan por zona.
      const porZona = new Map<string, AsientoCrudo[]>()
      const usados = new Set<number>()
      for (const l of lugares) {
        if (!l.id || ids.has(l.id) || l.capacity !== 1 || !Number.isInteger(l.index) || l.index! < 0 || l.index! >= cantidad || usados.has(l.index!)) {
          throw Error('Revisa la numeración de los asientos de Wix.')
        }
        ids.add(l.id); usados.add(l.index!)
        const zona = l.categoryId !== undefined && claves.has('wix-' + l.categoryId) ? 'wix-' + l.categoryId : zonaFila
        const [x, y] = puntos[l.index!]
        if (!porZona.has(zona)) porZona.set(zona, [])
        porZona.get(zona)!.push([l.id, String(l.label ?? l.index! + 1).slice(0, 20), x, y])
      }
      for (const [zona, asientos] of porZona) {
        asientos.sort((a, b) => lugares.find((l) => l.id === a[0])!.index! - lugares.find((l) => l.id === b[0])!.index!)
        filas.push({ zona, fila: String(filasWix[0].title || el.title || '').slice(0, 40) || undefined, seccion: seccion.title ? String(seccion.title).slice(0, 60) : undefined, asientos })
      }
    }
  }
  if (!ids.size) throw Error('El plano de Wix no tiene asientos.')
  if (plan.totalCapacity !== undefined && ids.size !== plan.totalCapacity) throw Error('El aforo de Wix no coincide con las filas.')
  const plano: Plano = { formato: FORMATO, nombre: String(plan.title || 'Plano importado de Wix').slice(0, 160), zonas, filas, areas: [], ...(letreros.length ? { letreros } : {}) }

  const precios: Record<string, number | null> = {}
  for (const z of zonas) {
    const p = datos.prices?.[z.clave]
    precios[z.clave] = typeof p === 'number' && Number.isFinite(p) && p >= 10 ? p : null
  }

  let wix: Ocupacion | undefined
  if (Array.isArray(datos.places)) {
    const estado = new Map(datos.places.map((p) => [p.placeId, p.occupied]))
    if (estado.size !== ids.size || [...ids].some((id) => ![0, 1].includes(estado.get(id) as number))) {
      throw Error('La disponibilidad de Wix no coincide con el plano. Vuelve a importar.')
    }
    wix = { ...(datos.sourceUrl ? {sourceUrl:datos.sourceUrl,eventId:plan.externalId?.split(':').pop()} : {}), occupied: [...ids].filter((id) => estado.get(id) === 1), importedAt: datos.importedAt }
  }
  return { plano, precios, wix }
}
