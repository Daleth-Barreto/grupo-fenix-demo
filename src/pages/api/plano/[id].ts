import type { APIRoute } from 'astro'
import Stripe from 'stripe'
import { reconcile, seatStore, type Order } from '../../../lib/seat-orders'
import { requireRole, json } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { getEvent } from '../../../lib/catalog'
import { isEventPast } from '../../../utils/format'
import { esPlano, expandirPlano, nombreAsiento, validarPlano, type Plano } from '../../../lib/plano'

export const prerender = false
type Design = { plano: Plano; prices: Record<string, number | null>; blocked: string[]; wix?: { occupied: string[]; importedAt?: string } }

function amount(design: Pick<Design, 'prices'>, category: string) {
  const cents = Math.round((design.prices[category] ?? 0) * 100)
  if (!Number.isSafeInteger(cents) || cents < 1000 || cents > 10000000) throw Error('Precio inválido')
  return cents
}

/** Los planos guardados con la versión anterior (SeatJS) no tienen `plano`: hay que volver a importarlos. */
const vigente = (design: unknown): design is Design => !!design && esPlano((design as Design).plano)

export const POST: APIRoute = async ({ params, request, locals, url }) => {
  const id = params.id!
  const body = await request.json().catch(() => null) as {
    admin?: boolean; action?: string; design?: Design; revision?: number; seats?: string[]
    areas?: Record<string, number>; session?: string; cancel?: boolean
  } | null
  if (!body || !/^[a-f0-9-]{36}$/i.test(id)) return json({ error: 'Solicitud inválida.' }, 400)
  const admin = Boolean(body.admin) || body.action === 'save'
  const event = await getEvent(id)
  // El cliente solo ve el plano cuando el congreso lo tiene activado.
  if (!admin && !event?.seatjs_enabled) return json({ error: 'Este congreso no vende lugares con plano.' }, 404)
  let userId = '', email = ''
  if (admin || body.seats || body.session) {
    const auth = await requireRole(request, locals, admin ? ['admin', 'instructor'] : ['student', 'instructor', 'admin'])
    if (!auth.ok) return auth.response
    userId = auth.userId
    email = auth.email
  }
  if (!getEnv('SEATJS_SERVER_KEY')) return json({ error: 'Falta configurar el servidor de mapas.' }, 503)
  const run = seatStore(id)
  const secret = getEnv('STRIPE_TEST_SECRET_KEY')
  const stripe = secret.startsWith('sk_test_') ? new Stripe(secret) : null
  try {
    const loaded: { design: unknown; revision: number; orders: Order[] } = await run('load')
    const { revision, orders } = loaded
    const design = vigente(loaded.design) ? loaded.design : null
    const status: Record<string, string> = Object.create(null)
    const usadosArea: Record<string, number> = Object.create(null)
    let receipt
    const used = new Set<string>()
    for (const order of orders) {
      const own = Boolean(userId) && order.buyer === userId && body.session === order.session_id
      // Un pago con problemas en Stripe no debe tumbar el mapa de todos.
      if (stripe) await reconcile(stripe, order, own && Boolean(body.cancel)).catch((e) => console.error('[plano] conciliación', order.id, e instanceof Error ? e.message : ''))
      const seats: string[] = []
      const areas: Record<string, number> = Object.create(null)
      for (const place of order.seats) {
        if (order.state !== 'released') used.add(place)
        if (place.startsWith('ga:')) {
          const name = place.slice(3, place.lastIndexOf(':'))
          areas[name] = (areas[name] ?? 0) + 1
          if (order.state !== 'released') usadosArea[name] = (usadosArea[name] ?? 0) + 1
        } else {
          seats.push(order.labels?.[place] ?? place)
          if (order.state !== 'released') status[place] = order.state === 'paid' ? 'ocupado' : 'apartado'
        }
      }
      if (own) receipt = { id: order.id, seats, areas, total: order.total, state: order.state === 'released' ? 'expired' : order.state === 'paid' ? 'paid' : 'open' }
    }

    if (body.action === 'save') {
      const draft = body.design
      if (!Number.isInteger(body.revision) || !draft || !Array.isArray(draft.blocked) || !draft.prices || typeof draft.prices !== 'object') {
        return json({ error: 'Corrige el plano antes de guardar.' }, 400)
      }
      const errores = validarPlano(draft.plano)
      if (errores.length) return json({ error: errores[0] }, 400)
      const { seats, areas } = expandirPlano(draft.plano)
      const ids = new Set(seats.map((s) => s.id))
      if (draft.blocked.some((b) => typeof b !== 'string' || !ids.has(b))) return json({ error: 'Hay asientos bloqueados que no existen en el plano.' }, 400)
      if (draft.wix && (!Array.isArray(draft.wix.occupied) || draft.wix.occupied.some((o) => typeof o !== 'string' || !ids.has(o)))) {
        return json({ error: 'La ocupación de Wix no coincide con el plano.' }, 400)
      }
      const prices: Record<string, number | null> = {}
      for (const zona of draft.plano.zonas) {
        const valor = draft.prices[zona.clave]
        prices[zona.clave] = valor === null || valor === undefined ? null : Number(valor)
        if (prices[zona.clave] !== null) {
          try { amount({ prices }, zona.clave) } catch { return json({ error: 'El precio de ' + zona.nombre + ' debe ir de $10 a $100,000.' }, 400) }
        }
      }
      if (![...seats, ...areas].some((l) => prices[l.category] !== null)) return json({ error: 'Pon precio al menos a una zona.' }, 400)
      const wix = draft.wix ? { occupied: [...new Set(draft.wix.occupied)], importedAt: typeof draft.wix.importedAt === 'string' ? draft.wix.importedAt : undefined } : undefined
      return json(await run('save', { revision: body.revision, design: { plano: draft.plano, prices, blocked: [...new Set(draft.blocked)], wix } }))
    }

    if (!body.seats) {
      return json({ revision, design, legacy: Boolean(loaded.design) && !design, status, usadosArea, receipt, enabled: Boolean(stripe) })
    }
    if (!stripe) return json({ error: 'Falta la clave de Stripe de prueba.' }, 503)
    if (!event || isEventPast(event.date_end) || !design || body.revision !== revision) {
      return json({ error: 'El mapa cambió o el evento ya no está disponible. Recarga la página.' }, 409)
    }
    const { seats: lugares, areas: zonasGenerales } = expandirPlano(design.plano)
    const selected: string[] = body.seats
    if (!Array.isArray(selected) || selected.some((s) => typeof s !== 'string') || new Set(selected).size !== selected.length || selected.length > 8) {
      return json({ error: 'Selección inválida.' }, 400)
    }
    const blocked = new Set(design.blocked)
    const occupied = new Set(design.wix?.occupied ?? [])
    const lines: Stripe.Checkout.SessionCreateParams.LineItem[] = []
    const labels: Record<string, string> = Object.create(null)
    let total = 0
    function add(name: string, cents: number, quantity = 1) {
      total += cents * quantity
      lines.push({ quantity, price_data: { unit_amount: cents, currency: 'mxn', product_data: { name: name.slice(0, 240) } } })
    }
    for (const place of selected) {
      const seat = lugares.find((item) => item.id === place)
      if (!seat || used.has(place) || blocked.has(place) || occupied.has(place) || design.prices[seat.category] == null) {
        return json({ error: 'Uno de tus lugares ya no está disponible. Actualiza el mapa.' }, 409)
      }
      labels[place] = nombreAsiento(design.plano, seat)
      add(event.title + ' · ' + labels[place], amount(design, seat.category))
    }
    let cuenta = selected.length
    for (const [label, qty] of Object.entries(body.areas ?? {}) as [string, number][]) {
      const area = zonasGenerales.find((a) => a.label === label)
      cuenta += Number(qty)
      if (!area || design.prices[area.category] == null || !Number.isInteger(qty) || qty < 1 || cuenta > 8) return json({ error: 'Cantidad inválida.' }, 400)
      let remaining = qty
      for (let i = 0; i < area.capacity && remaining; i++) {
        const slot = 'ga:' + label + ':' + i
        if (!used.has(slot)) { labels[slot] = label + ' · Admisión general'; selected.push(slot); remaining-- }
      }
      if (remaining) return json({ error: 'Ya no quedan lugares en ' + label + '.' }, 409)
      add(event.title + ' · ' + label, amount(design, area.category), qty)
    }
    if (!selected.length) return json({ error: 'Elige un lugar.' }, 400)
    const order = await run('hold', { buyer: userId, total, seats: selected, labels, revision })
    const back = url.origin + '/app/boletera/' + id + '?session={CHECKOUT_SESSION_ID}'
    let session
    try {
      session = await stripe.checkout.sessions.create({
        mode: 'payment', allowed_payment_method_types: ['card'], locale: 'es-419', line_items: lines,
        customer_email: email || undefined,
        expires_at: Math.floor(Date.now() / 1000) + 1860,
        metadata: { seatjs_order: order.id, seatjs_event: id }, success_url: back, cancel_url: back + '&cancel=1',
      }, { idempotencyKey: order.id })
      if (!session.url || session.livemode) throw Error('Sesión inesperada')
      await run('attach', { id: order.id, session: session.id })
      return json({ url: session.url })
    } catch (err) {
      if (session) await stripe.checkout.sessions.expire(session.id).catch(() => {})
      await run('released', { id: order.id }).catch(() => {})
      return json({ error: err instanceof Stripe.errors.StripeAuthenticationError ? 'Stripe rechazó la clave de prueba.' : 'Stripe no pudo abrir el pago de prueba. Inténtalo de nuevo.' }, 502)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('apartad')) return json({ error: 'Hay lugares apartados. Actualiza el mapa o termina el pago pendiente.' }, 409)
    if (message.includes('Versión')) return json({ error: 'Otro administrador cambió el plano. Recarga antes de guardar.' }, 409)
    console.error('[plano]', message.slice(0, 200))
    return json({ error: 'No se pudo procesar el mapa. Revisa el plano y los precios.' }, 500)
  }
}
