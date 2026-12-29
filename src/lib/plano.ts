// Formato propio del plano de asientos de Grupo Fénix.
// Se usa igual en el servidor (validar y cobrar) y en el navegador (dibujar el mapa).

export type Zona = { clave: string; nombre: string; color: string }
/** Un asiento: [id, etiqueta, x, y]. Se guarda como arreglo para que el plano pese poco. */
export type AsientoCrudo = [string, string, number, number]
export type Fila = { zona: string; fila?: string; seccion?: string; asientos: AsientoCrudo[] }
export type Area = { etiqueta: string; zona: string; capacidad: number; x: number; y: number; ancho: number; alto: number }
export type Escenario = { x: number; y: number; ancho: number; alto: number; texto?: string }
/** Letreros de apoyo (por ejemplo «PLANTA BAJA»). */
export type Letrero = { x: number; y: number; texto: string; tam: number }

export type Plano = {
  formato: 'fenix-plano/1'
  nombre: string
  zonas: Zona[]
  filas: Fila[]
  areas: Area[]
  escenario?: Escenario
  letreros?: Letrero[]
}

export type Asiento = { id: string; label: string; row?: string; section?: string; category: string; x: number; y: number }
export type AreaExpandida = { label: string; capacity: number; category: string; x: number; y: number; ancho: number; alto: number }

export const FORMATO = 'fenix-plano/1'
export const MAX_LUGARES = 20000
const COLOR = /^#[0-9a-f]{6}$/i
const texto = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
const numero = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e6

export function esPlano(valor: unknown): valor is Plano {
  return !!valor && typeof valor === 'object' && (valor as Plano).formato === FORMATO
}

/** Devuelve la lista de problemas del plano. Vacía si está bien. */
export function validarPlano(valor: unknown): string[] {
  if (!esPlano(valor)) return ['El plano no tiene el formato de Grupo Fénix. Vuelve a importarlo.']
  const p = valor
  const errores: string[] = []
  if (!texto(p.nombre, 160)) errores.push('Ponle nombre al plano.')
  if (!Array.isArray(p.zonas) || !p.zonas.length || p.zonas.length > 40) return [...errores,'El plano necesita de 1 a 40 zonas.']
  if (!Array.isArray(p.filas) || !Array.isArray(p.areas)) return [...errores, 'Faltan las filas o las áreas.']
  const claves = new Set<string>()
  for (const z of p.zonas ?? []) {
    if (!texto(z?.clave, 60) || !texto(z?.nombre, 80) || !COLOR.test(z?.color ?? '')) { errores.push('Hay una zona incompleta.'); break }
    if (claves.has(z.clave)) { errores.push('Hay dos zonas con la misma clave.'); break }
    claves.add(z.clave)
  }
  const ids = new Set<string>()
  const posiciones = new Set<string>()
  const nombres = new Set<string>()
  const normalizar = (s?: string) => (s ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
  let total = 0
  for (const f of p.filas) {
    if (!f || !claves.has(f.zona) || !Array.isArray(f.asientos) || !f.asientos.length) { errores.push('Hay una fila sin zona o sin asientos.'); break }
    if ((f.fila !== undefined && !texto(f.fila, 40)) || (f.seccion !== undefined && !texto(f.seccion, 60))) { errores.push('Hay una fila con nombre inválido.'); break }
    for (const a of f.asientos) {
      if (!Array.isArray(a) || a.length !== 4 || !texto(a[0], 80) || a[0].startsWith('ga:') || !texto(a[1], 20) || !numero(a[2]) || !numero(a[3])) {
        errores.push('Hay un asiento incompleto.'); break
      }
      if (ids.has(a[0])) { errores.push('Hay dos asientos con el mismo identificador.'); break }
      const posicion = JSON.stringify([a[2],a[3]])
      const nombre = JSON.stringify([normalizar(f.seccion || f.zona),normalizar(f.fila),normalizar(a[1])])
      if (posiciones.has(posicion)) { errores.push('Hay dos asientos en el mismo punto. Mueve una fila.'); break }
      if (nombres.has(nombre)) { errores.push('Hay dos asientos con el mismo número en la misma fila y sección.'); break }
      posiciones.add(posicion)
      nombres.add(nombre)
      ids.add(a[0]); total++
    }
  }
  const etiquetas = new Set<string>()
  for (const a of p.areas) {
    if (!a || !texto(a.etiqueta, 80) || !claves.has(a.zona) || !Number.isInteger(a.capacidad) || a.capacidad < 1 || a.capacidad > MAX_LUGARES ||
      ![a.x, a.y, a.ancho, a.alto].every(numero) || a.ancho <= 0 || a.alto <= 0) { errores.push('Hay un área general incompleta.'); break }
    if (etiquetas.has(a.etiqueta) || ids.has(a.etiqueta)) { errores.push('Hay dos áreas con el mismo nombre.'); break }
    etiquetas.add(a.etiqueta); total += a.capacidad
  }
  if (p.escenario && ![p.escenario.x, p.escenario.y, p.escenario.ancho, p.escenario.alto].every(numero)) errores.push('El escenario tiene medidas inválidas.')
  if (p.letreros !== undefined && (!Array.isArray(p.letreros) || p.letreros.length > 100 ||
    p.letreros.some((l) => !l || !texto(l.texto, 80) || ![l.x, l.y, l.tam].every(numero) || l.tam <= 0))) errores.push('Hay un letrero inválido.')
  if (!total) errores.push('Agrega lugares antes de guardar.')
  if (total > MAX_LUGARES) errores.push('El plano tiene más de ' + MAX_LUGARES + ' lugares.')
  return errores
}

/** Desglosa el plano en asientos y áreas listos para usar. */
export function expandirPlano(p: Plano): { seats: Asiento[]; areas: AreaExpandida[] } {
  const seats: Asiento[] = []
  for (const f of p.filas) {
    for (const [id, label, x, y] of f.asientos) seats.push({ id, label, row: f.fila, section: f.seccion, category: f.zona, x, y })
  }
  const areas = p.areas.map((a) => ({ label: a.etiqueta, capacity: a.capacidad, category: a.zona, x: a.x, y: a.y, ancho: a.ancho, alto: a.alto }))
  return { seats, areas }
}

/** Texto que ve el cliente en su boleto: «Zona · Sección · Fila A · Asiento 12». */
export function nombreAsiento(p: Plano, s: Asiento) {
  const zona = p.zonas.find((z) => z.clave === s.category)?.nombre
  // «ZONA VIP» y «VIP» dicen lo mismo: la sección solo se agrega si aporta algo.
  const limpio = (t?: string) => (t ?? '').toLowerCase().replace(/\bzona\b/g, '').replace(/\s+/g, ' ').trim()
  const repetida = !!s.section && !!zona && (limpio(s.section).includes(limpio(zona)) || limpio(zona).includes(limpio(s.section)))
  return [zona, repetida ? undefined : s.section, s.row && 'Fila ' + s.row, 'Asiento ' + s.label].filter(Boolean).join(' · ')
}

/** Caja que encierra todo el plano (para centrar el mapa). */
export function limitesPlano(p: Plano, margen = 40) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  const meter = (x: number, y: number) => { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y }
  for (const f of p.filas) for (const a of f.asientos) meter(a[2], a[3])
  for (const a of p.areas) { meter(a.x, a.y); meter(a.x + a.ancho, a.y + a.alto) }
  if (p.escenario) { meter(p.escenario.x, p.escenario.y); meter(p.escenario.x + p.escenario.ancho, p.escenario.y + p.escenario.alto) }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, ancho: 100, alto: 100 }
  return { x: x0 - margen, y: y0 - margen, ancho: x1 - x0 + margen * 2, alto: y1 - y0 + margen * 2 }
}
