// Mapa de asientos propio: dibuja el plano en SVG, con zoom, arrastre y selección.
// No depende de ninguna librería. Lo usan la boletera del cliente y el panel del admin.
import { expandirPlano, limitesPlano, nombreAsiento, type Asiento, type AreaExpandida, type Plano } from './plano'

export type EstadoLugar = 'libre' | 'ocupado' | 'apartado' | 'bloqueado' | 'sinprecio'
export type OpcionesMapa = {
  plano: Plano
  precios: Record<string, number | null>
  /** Estado de cada asiento por id; los que no aparecen están libres. Para áreas: lugares ya usados. */
  estado: Record<string, EstadoLugar>
  usadosArea?: Record<string, number>
  modo: 'cliente' | 'admin'
  max?: number
  alCambiar?: (sel: Seleccion) => void
  alTocarAdmin?: (asiento: Asiento) => void
  alAviso?: (mensaje: string) => void
}
export type Seleccion = { asientos: Asiento[]; areas: Record<string, number>; total: number }

const NS = 'http://www.w3.org/2000/svg'
const RADIO = 12
/** Agrega nodos con appendChild: en este proyecto los tipos de Cloudflare tapan el append() del DOM. */
const poner = (padre: Node, ...hijos: Node[]) => { for (const h of hijos) padre.appendChild(h) }

export class MapaAsientos {
  private o: OpcionesMapa
  private svg: SVGSVGElement
  private capa: SVGGElement
  private asientos: Asiento[]
  private areas: AreaExpandida[]
  private nodos = new Map<string, SVGCircleElement>()
  private nodosArea = new Map<string, SVGTextElement>()
  private elegidos = new Set<string>()
  private cantArea: Record<string, number> = Object.create(null)
  private base: { x: number; y: number; ancho: number; alto: number }
  private vista: { x: number; y: number; ancho: number; alto: number }
  private punteros = new Map<number, { x: number; y: number }>()
  private arrastre: { x: number; y: number; vista: MapaAsientos['vista']; movido: boolean; dist?: number } | null = null
  private globo: HTMLDivElement
  private raiz: HTMLElement
  private quitar: (() => void)[] = []

  constructor(raiz: HTMLElement, opciones: OpcionesMapa) {
    this.o = { max: 8, ...opciones }
    this.raiz = raiz
    const { seats, areas } = expandirPlano(opciones.plano)
    this.asientos = seats
    this.areas = areas
    this.base = limitesPlano(opciones.plano)
    this.vista = { ...this.base }
    raiz.replaceChildren()
    raiz.classList.add('mapa-asientos')
    this.svg = document.createElementNS(NS, 'svg')
    this.svg.setAttribute('role', 'application')
    this.svg.setAttribute('aria-label', 'Mapa de asientos. Arrastra para moverte y pellizca o usa los botones para acercar.')
    this.capa = document.createElementNS(NS, 'g')
    poner(this.svg, this.capa)
    this.globo = document.createElement('div')
    this.globo.className = 'mapa-globo'
    this.globo.hidden = true
    poner(raiz, this.svg, this.globo, this.botones())
    this.dibujar()
    this.aplicarVista()
    this.eventos()
  }

  // ---------- dibujo ----------
  private dibujar() {
    const p = this.o.plano
    const color = Object.fromEntries(p.zonas.map((z) => [z.clave, z.color]))
    if (p.escenario) {
      const r = document.createElementNS(NS, 'rect')
      Object.entries({ x: p.escenario.x, y: p.escenario.y, width: p.escenario.ancho, height: p.escenario.alto, rx: 16, class: 'mapa-escenario' })
        .forEach(([k, v]) => r.setAttribute(k, String(v)))
      poner(this.capa, r)
      if (p.escenario.texto) poner(this.capa, this.texto(p.escenario.x + p.escenario.ancho / 2, p.escenario.y + p.escenario.alto / 2, p.escenario.texto, 40, 'mapa-escenario-txt'))
    }
    for (const l of p.letreros ?? []) poner(this.capa, this.texto(l.x, l.y, l.texto, l.tam, 'mapa-letrero'))
    for (const a of this.areas) {
      const g = document.createElementNS(NS, 'g')
      g.dataset.area = a.label
      g.setAttribute('class', 'mapa-area')
      const r = document.createElementNS(NS, 'rect')
      Object.entries({ x: a.x, y: a.y, width: a.ancho, height: a.alto, rx: 18, fill: color[a.category] ?? '#888' }).forEach(([k, v]) => r.setAttribute(k, String(v)))
      const t = this.texto(a.x + a.ancho / 2, a.y + a.alto / 2, a.label, Math.min(48, a.alto / 4), 'mapa-area-txt')
      poner(g, r, t)
      this.nodosArea.set(a.label, t)
      poner(this.capa, g)
    }
    const frag = document.createDocumentFragment()
    this.asientos.forEach((s, i) => {
      const c = document.createElementNS(NS, 'circle')
      c.setAttribute('cx', String(s.x))
      c.setAttribute('cy', String(s.y))
      c.setAttribute('r', String(RADIO))
      c.setAttribute('fill', color[s.category] ?? '#888')
      c.dataset.i = String(i)
      this.nodos.set(s.id, c)
      poner(frag, c)
    })
    poner(this.capa, frag)
    this.pintarEstados()
  }

  private texto(x: number, y: number, contenido: string, tam: number, clase: string) {
    const t = document.createElementNS(NS, 'text')
    Object.entries({ x, y, 'font-size': tam, 'text-anchor': 'middle', 'dominant-baseline': 'middle', class: clase }).forEach(([k, v]) => t.setAttribute(k, String(v)))
    t.textContent = contenido
    return t
  }

  private estadoDe(s: Asiento): EstadoLugar {
    if (this.o.precios[s.category] == null) return this.o.estado[s.id] === 'bloqueado' ? 'bloqueado' : this.o.estado[s.id] ?? 'sinprecio'
    return this.o.estado[s.id] ?? 'libre'
  }

  private pintarEstados() {
    for (const s of this.asientos) {
      const c = this.nodos.get(s.id)!
      const estado = this.estadoDe(s)
      c.setAttribute('class', 'mapa-asiento ' + estado + (this.elegidos.has(s.id) ? ' elegido' : ''))
    }
    for (const a of this.areas) {
      const libres = Math.max(0, a.capacity - (this.o.usadosArea?.[a.label] ?? 0))
      const elegidos = this.cantArea[a.label] ?? 0
      this.nodosArea.get(a.label)!.textContent = a.label + ' · ' + (libres ? libres + ' libres' : 'agotada') + (elegidos ? ' · ' + elegidos + ' tuyos' : '')
    }
  }

  // ---------- vista: zoom y arrastre ----------
  private aplicarVista() {
    const v = this.vista
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.ancho} ${v.alto}`)
  }

  /** Cuántos píxeles de pantalla mide una unidad del plano. */
  private escala() {
    const caja = this.svg.getBoundingClientRect()
    return Math.min(caja.width / this.vista.ancho, caja.height / this.vista.alto) || 1
  }

  private aPlano(clienteX: number, clienteY: number) {
    const caja = this.svg.getBoundingClientRect()
    const e = this.escala()
    // preserveAspectRatio por defecto centra el contenido
    const ox = (caja.width - this.vista.ancho * e) / 2, oy = (caja.height - this.vista.alto * e) / 2
    return { x: this.vista.x + (clienteX - caja.left - ox) / e, y: this.vista.y + (clienteY - caja.top - oy) / e }
  }

  zoom(factor: number, cx?: number, cy?: number) {
    const v = this.vista
    const min = Math.max(this.base.ancho, this.base.alto) / 40
    const max = Math.max(this.base.ancho, this.base.alto) * 1.2
    const nuevoAncho = Math.min(max, Math.max(min, v.ancho / factor))
    const f = v.ancho / nuevoAncho
    const centro = cx !== undefined && cy !== undefined ? this.aPlano(cx, cy) : { x: v.x + v.ancho / 2, y: v.y + v.alto / 2 }
    this.vista = { x: centro.x - (centro.x - v.x) / f, y: centro.y - (centro.y - v.y) / f, ancho: v.ancho / f, alto: v.alto / f }
    this.aplicarVista()
  }

  ajustar() { this.vista = { ...this.base }; this.aplicarVista() }

  /** Acerca el mapa a una zona. */
  enfocarZona(clave: string) {
    let lugares = this.asientos.filter((s) => s.category === clave)
    if (!lugares.length) return
    const caja = (ls: Asiento[]) => {
      const xs = ls.map((s) => s.x), ys = ls.map((s) => s.y), m = 60
      const x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m
      return { x: x0, y: y0, ancho: Math.max(...xs) + m - x0, alto: Math.max(...ys) + m - y0 }
    }
    let v = caja(lugares)
    // Si la zona está repartida (izquierda y derecha) los asientos quedarían diminutos:
    // se acerca al bloque con más asientos.
    const pantalla = this.svg.getBoundingClientRect()
    const escala = (c: typeof v) => Math.min(pantalla.width / c.ancho, pantalla.height / c.alto)
    if (RADIO * escala(v) < 7) {
      const celda = 400
      const cuenta = new Map<string, number>()
      for (const s of lugares) { const k = Math.floor(s.x / celda) + ':' + Math.floor(s.y / celda); cuenta.set(k, (cuenta.get(k) ?? 0) + 1) }
      const [mejor] = [...cuenta].sort((a, b) => b[1] - a[1])[0][0].split(':').map(Number)
      const cy = Number([...cuenta].sort((a, b) => b[1] - a[1])[0][0].split(':')[1])
      const cx = (mejor + 0.5) * celda, cyy = (cy + 0.5) * celda
      const cerca = lugares.filter((s) => Math.abs(s.x - cx) < celda * 1.5 && Math.abs(s.y - cyy) < celda * 1.5)
      if (cerca.length) { lugares = cerca; v = caja(lugares) }
    }
    // En pantallas chicas se acerca más, hasta que cada asiento mida al menos 16 px.
    const minima = 14 / RADIO
    if (escala(v) < minima) {
      const cx = v.x + v.ancho / 2, cy = v.y + v.alto / 2
      const ancho = pantalla.width / minima, alto = pantalla.height / minima
      v = { x: cx - ancho / 2, y: cy - alto / 2, ancho, alto }
    }
    this.vista = v
    this.aplicarVista()
  }

  private botones() {
    const caja = document.createElement('div')
    caja.className = 'mapa-botones'
    const boton = (texto: string, etiqueta: string, accion: () => void) => {
      const b = document.createElement('button')
      b.type = 'button'; b.textContent = texto; b.setAttribute('aria-label', etiqueta); b.title = etiqueta
      b.onclick = accion
      poner(caja, b)
    }
    boton('+', 'Acercar', () => this.zoom(1.6))
    boton('−', 'Alejar', () => this.zoom(1 / 1.6))
    boton('⤢', 'Ver todo el plano', () => this.ajustar())
    return caja
  }

  private eventos() {
    const svg = this.svg
    const en = <K extends keyof HTMLElementEventMap>(el: EventTarget, tipo: K | string, fn: (e: never) => void, op?: AddEventListenerOptions) => {
      el.addEventListener(tipo, fn as EventListener, op)
      this.quitar.push(() => el.removeEventListener(tipo, fn as EventListener, op))
    }
    en(svg, 'wheel', (e: WheelEvent) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY) }, { passive: false })
    en(svg, 'pointerdown', (e: PointerEvent) => {
      svg.setPointerCapture(e.pointerId)
      this.punteros.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (this.punteros.size === 1) this.arrastre = { x: e.clientX, y: e.clientY, vista: { ...this.vista }, movido: false }
      else if (this.punteros.size === 2 && this.arrastre) {
        const [a, b] = [...this.punteros.values()]
        this.arrastre.dist = Math.hypot(a.x - b.x, a.y - b.y)
        this.arrastre.movido = true
      }
    })
    en(svg, 'pointermove', (e: PointerEvent) => {
      if (!this.punteros.has(e.pointerId)) { this.mostrarGlobo(e); return }
      const previo = this.punteros.get(e.pointerId)!
      this.punteros.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (!this.arrastre) return
      if (this.punteros.size >= 2) {
        const [a, b] = [...this.punteros.values()]
        const dist = Math.hypot(a.x - b.x, a.y - b.y)
        if (this.arrastre.dist) this.zoom(dist / this.arrastre.dist, (a.x + b.x) / 2, (a.y + b.y) / 2)
        this.arrastre.dist = dist
        return
      }
      if (Math.hypot(e.clientX - this.arrastre.x, e.clientY - this.arrastre.y) > 6) this.arrastre.movido = true
      if (!this.arrastre.movido) return
      const esc = this.escala()
      this.vista.x -= (e.clientX - previo.x) / esc
      this.vista.y -= (e.clientY - previo.y) / esc
      this.aplicarVista()
      this.globo.hidden = true
    })
    const soltar = (e: PointerEvent) => {
      const era = this.arrastre
      this.punteros.delete(e.pointerId)
      if (this.punteros.size) return
      this.arrastre = null
      if (e.type === 'pointerup' && era && !era.movido) this.tocar(e)
    }
    en(svg, 'pointerup', soltar)
    en(svg, 'pointercancel', soltar)
    en(svg, 'pointerleave', () => { this.globo.hidden = true })
  }

  private lugarEn(e: PointerEvent): { asiento?: Asiento; area?: AreaExpandida } {
    const el = document.elementFromPoint(e.clientX, e.clientY) as Element | null
    const i = (el as SVGElement | null)?.dataset?.i
    if (i !== undefined) return { asiento: this.asientos[Number(i)] }
    const g = el?.closest?.('[data-area]') as SVGGElement | null
    if (g) return { area: this.areas.find((a) => a.label === g.dataset.area) }
    // En pantallas táctiles se acepta el asiento más cercano al dedo.
    const p = this.aPlano(e.clientX, e.clientY)
    const tolerancia = Math.max(RADIO * 1.6, 14 / this.escala())
    let mejor: Asiento | undefined, d = Infinity
    for (const s of this.asientos) {
      const dd = Math.hypot(s.x - p.x, s.y - p.y)
      if (dd < d) { d = dd; mejor = s }
    }
    return d <= tolerancia ? { asiento: mejor } : {}
  }

  private tocar(e: PointerEvent) {
    const { asiento, area } = this.lugarEn(e)
    if (!asiento && !area) return
    // Si los asientos se ven muy chicos, el primer toque acerca en lugar de elegir.
    // Acerca lo justo para tocar cómodo (asientos de ~12 px con mouse, ~18 px en táctil), no más.
    const raton=e.pointerType==='mouse'
    if(asiento && RADIO*this.escala() < (raton?3:6)){
      const antes=this.escala()
      this.zoom((raton?6:9)/(RADIO*antes),e.clientX,e.clientY)
      if(this.escala()>antes*1.02) return
    }
    if (area) return this.tocarArea(area)
    const s = asiento!
    if (this.o.modo === 'admin') { this.o.alTocarAdmin?.(s); return }
    const estado = this.estadoDe(s)
    if (this.elegidos.has(s.id)) this.elegidos.delete(s.id)
    else if (estado !== 'libre') return this.o.alAviso?.(estado === 'sinprecio' ? 'Esa zona no está a la venta.' : 'Ese lugar no está disponible.')
    else if (this.totalElegidos() >= this.o.max!) return this.o.alAviso?.('Puedes elegir hasta ' + this.o.max + ' lugares por compra.')
    else this.elegidos.add(s.id)
    this.pintarEstados()
    this.avisar()
  }

  private tocarArea(a: AreaExpandida) {
    if (this.o.modo === 'admin') return
    if (this.o.precios[a.category] == null) return this.o.alAviso?.('Esa zona no está a la venta.')
    this.cambiarArea(a.label, 1)
  }

  cambiarArea(etiqueta: string, delta: number) {
    const a = this.areas.find((x) => x.label === etiqueta)
    if (!a) return
    const libres = a.capacity - (this.o.usadosArea?.[a.label] ?? 0)
    const actual = this.cantArea[etiqueta] ?? 0
    const nuevo = Math.max(0, Math.min(libres, actual + delta, this.o.max!-this.totalElegidos()+actual))
    if (delta > 0 && this.totalElegidos() >= this.o.max!) return this.o.alAviso?.('Puedes elegir hasta ' + this.o.max + ' lugares por compra.')
    if (delta > 0 && nuevo === actual) return this.o.alAviso?.('Ya no quedan lugares en ' + etiqueta + '.')
    if (nuevo) this.cantArea[etiqueta] = nuevo
    else delete this.cantArea[etiqueta]
    this.pintarEstados()
    this.avisar()
  }

  private totalElegidos() { return this.elegidos.size + Object.values(this.cantArea).reduce((a, b) => a + b, 0) }

  private mostrarGlobo(e: PointerEvent) {
    if (e.pointerType !== 'mouse') return
    const el = document.elementFromPoint(e.clientX, e.clientY) as SVGElement | null
    const i = el?.dataset?.i
    if (i === undefined) { this.globo.hidden = true; return }
    const s = this.asientos[Number(i)]
    const precio = this.o.precios[s.category]
    const estado = this.estadoDe(s)
    const nota = estado === 'libre' ? (precio != null ? '$' + precio.toLocaleString('es-MX') + ' MXN' : '') : { ocupado: 'Vendido', apartado: 'Apartado', bloqueado: 'Bloqueado', sinprecio: 'No está a la venta', libre: '' }[estado]
    this.globo.textContent = nombreAsiento(this.o.plano, s) + (nota ? ' · ' + nota : '')
    const caja = this.raiz.getBoundingClientRect()
    this.globo.style.left = e.clientX - caja.left + 'px'
    this.globo.style.top = e.clientY - caja.top + 'px'
    this.globo.hidden = false
  }

  private avisar() { this.o.alCambiar?.(this.seleccion()) }

  seleccion(): Seleccion {
    const asientos = this.asientos.filter((s) => this.elegidos.has(s.id))
    let total = 0
    for (const s of asientos) total += this.o.precios[s.category] ?? 0
    for (const [etiqueta, n] of Object.entries(this.cantArea)) {
      const a = this.areas.find((x) => x.label === etiqueta)
      if (a) total += (this.o.precios[a.category] ?? 0) * n
    }
    return { asientos, areas: { ...this.cantArea }, total }
  }

  /** Vuelve a elegir lugares (por ejemplo, después de iniciar sesión). Devuelve los que sí se pudieron. */
  seleccionar(ids: string[], areas: Record<string, number> = {}) {
    for (const id of ids) {
      const s = this.asientos.find((x) => x.id === id)
      if (s && this.estadoDe(s) === 'libre' && this.totalElegidos() < this.o.max!) this.elegidos.add(id)
    }
    for (const [etiqueta, n] of Object.entries(areas)) if (Number.isInteger(n) && n > 0) this.cambiarArea(etiqueta, n)
    this.pintarEstados()
    this.avisar()
  }

  quitarSeleccion(id: string) { this.elegidos.delete(id); this.pintarEstados(); this.avisar() }

  /** Cambia estados o precios sin volver a dibujar (el admin al bloquear o poner precio). */
  actualizar(cambios: Partial<Pick<OpcionesMapa, 'estado' | 'precios' | 'usadosArea'>>) {
    Object.assign(this.o, cambios)
    for (const id of [...this.elegidos]) {
      const s = this.asientos.find((x) => x.id === id)
      if (!s || this.estadoDe(s) !== 'libre') this.elegidos.delete(id)
    }
    this.pintarEstados()
  }

  destruir() { this.quitar.forEach((f) => f()); this.raiz.replaceChildren() }
}

/** Estilos del mapa. Usan las variables de color de la app, así respetan el tema claro y oscuro. */
export const estilosMapa = `
.mapa-asientos{position:relative;overflow:hidden;touch-action:none;user-select:none;-webkit-user-select:none;background:var(--mapa-fondo,#0b1a2e);border-radius:16px}
.mapa-asientos svg{display:block;width:100%;height:100%;cursor:grab}
.mapa-asientos svg:active{cursor:grabbing}
.mapa-asiento{stroke:transparent;stroke-width:3;transition:opacity .15s}
.mapa-asiento.libre{cursor:pointer}
.mapa-asiento.ocupado,.mapa-asiento.apartado,.mapa-asiento.bloqueado,.mapa-asiento.sinprecio{fill:var(--mapa-ocupado,#2b3a52)!important}
.mapa-asiento.apartado{stroke:#64748b;stroke-dasharray:4 3}
.mapa-asiento.bloqueado{fill:transparent!important;stroke:var(--mapa-ocupado,#94a3b8);opacity:.9}
.mapa-asiento.elegido{fill:#fff!important;stroke:#ff9500;stroke-width:7;opacity:1}
.mapa-letrero{fill:var(--mapa-texto,#fff);opacity:.75;font-family:inherit;font-weight:700;pointer-events:none}
.mapa-escenario{fill:var(--mapa-texto,#fff);opacity:.15}
.mapa-escenario-txt,.mapa-area-txt{fill:var(--mapa-texto,#fff);font-weight:700;pointer-events:none}
.mapa-area{cursor:pointer}.mapa-area rect{opacity:.5}
.mapa-globo{position:absolute;transform:translate(-50%,calc(-100% - 14px));background:#0f2a44;color:#fff;font-size:13px;padding:6px 10px;border-radius:8px;white-space:nowrap;pointer-events:none;box-shadow:0 4px 14px rgba(0,0,0,.3)}
.mapa-botones{position:absolute;right:10px;top:10px;display:flex;flex-direction:column;gap:6px}
.mapa-botones button{width:44px;height:44px;border-radius:12px;border:0;background:rgba(255,255,255,.92);color:#0f2a44;font-size:22px;font-weight:700;box-shadow:0 2px 8px rgba(0,0,0,.25);cursor:pointer}
`
