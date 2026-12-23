import type { APIRoute } from 'astro'
import Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { requireRole, json } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { getEvent } from '../../../lib/catalog'
import { isEventPast } from '../../../utils/format'
import { expandChart, validateChart } from '../../../generated/seatjs.mjs'

export const prerender = false
type Design = { chart: unknown; prices: Record<string, number>; blocked: string[] }
type Order = { id: string; seats: string[]; total: number; buyer: string; session_id: string | null; state: string }

function amount(design: Design, category?: string) {
  const cents = Math.round(design.prices[category ?? 'general'] * 100)
  if (!Number.isSafeInteger(cents) || cents < 1000 || cents > 10000000) throw Error('Precio inválido')
  return cents
}

export const POST: APIRoute = async ({ params, request, locals, url }) => {
  const id = params.id!
  const body = await request.json().catch(() => null) as {
    admin?: boolean; action?: string; design?: Design; revision?: number; seats?: string[]
    areas?: Record<string, number>; session?: string; cancel?: boolean
  } | null
  if (!body || !/^[a-f0-9-]{36}$/i.test(id)) return json({error:'Solicitud inválida.'},400)
  const admin = body.admin || body.action === 'save'
  const event = await getEvent(id)
  if (!admin && !event) return json({error:'Congreso no disponible.'},404)
  let userId = ''
  if (admin || body.seats || body.session) {
    const auth = await requireRole(request, locals, admin ? ['admin','instructor'] : ['student','instructor','admin'])
    if (!auth.ok) return auth.response
    userId = auth.userId
  }
  const token = getEnv('SEATJS_SERVER_KEY')
  if (!token) return json({error:'Falta configurar el servidor de mapas.'},503)
  const db = createClient(getEnv('PUBLIC_SUPABASE_URL'),getEnv('PUBLIC_SUPABASE_ANON_KEY'),{auth:{persistSession:false}})
  async function run(operation: string, args: Record<string, unknown> = {}) {
    const {data,error} = await db.rpc('fenix_seatjs',{token,operation,eid:id,args})
    if (error) throw Error(error.message)
    return data
  }
  const secret = getEnv('STRIPE_TEST_SECRET_KEY')
  const stripe = secret.startsWith('sk_test_') ? new Stripe(secret) : null
  try {
    const {design,revision,orders}: {design: Design | null;revision:number;orders:Order[]} = await run('load')
    const status: Record<string, string | number> = Object.create(null)
    let receipt
    const used = new Set<string>()
    for (const order of orders) {
      const own = order.buyer === userId && body.session && body.session === order.session_id
      if (stripe && order.session_id && order.state === 'held') {
        let session = await stripe.checkout.sessions.retrieve(order.session_id)
        if (own && body.cancel && session.status === 'open') session = await stripe.checkout.sessions.expire(session.id)
        if (session.livemode || session.metadata?.seatjs_order !== order.id || session.amount_total !== order.total || session.currency !== 'mxn') throw Error('Sesión incorrecta')
        if (session.payment_status === 'paid') order.state = 'paid'
        else if (session.status === 'expired') order.state = 'released'
        if (order.state !== 'held') await run(order.state,{id:order.id,session:session.id})
      }
      const areas: Record<string,number> = Object.create(null)
      const seats = []
      for (const place of order.seats) {
        if (order.state !== 'released') used.add(place)
        if (place.startsWith('ga:')) {
          const name = place.slice(3,place.lastIndexOf(':'))
          areas[name] = (areas[name] ?? 0) + 1
          if (order.state !== 'released') status[name] = Number(status[name] ?? 0) + 1
        } else {
          seats.push(place)
          if (order.state !== 'released') status[place] = order.state === 'paid' ? 'booked' : 'held'
        }
      }
      if (own) receipt = {id:order.id,seats,areas,total:order.total,state:order.state === 'released' ? 'expired' : order.state === 'paid' ? 'paid' : 'open'}
    }
    if (body.action === 'save') {
      const draft = body.design
      if (!Number.isInteger(body.revision) || !draft || !Array.isArray(draft.blocked) || !draft.prices ||
          validateChart(draft.chart).length) return json({error:'Corrige el plano antes de guardar.'},400)
      const expanded = expandChart(draft.chart)
      if (!expanded.seats.length && !expanded.areas.length) return json({error:'Agrega lugares antes de guardar.'},400)
      const ids = new Set(expanded.seats.map(s=>s.id))
      if (expanded.seats.some(s=>s.id.startsWith('ga:')) || expanded.areas.some(a=>ids.has(a.label))) return json({error:'Hay identificadores incompatibles.'},400)
      for (const item of [...expanded.seats,...expanded.areas]) amount(draft,item.category)
      return json(await run('save',{revision:body.revision,design:{chart:draft.chart,prices:draft.prices,blocked:draft.blocked}}))
    }
    if (!body.seats) return json({revision,design,status,receipt,enabled:Boolean(stripe)})
    if (!stripe) return json({error:'Falta la clave de Stripe de prueba.'},503)
    if (!event || isEventPast(event.date_end) || !design || body.revision !== revision) return json({error:'El mapa cambió o el evento ya no está disponible. Recarga la página.'},409)
    const expanded = expandChart(design.chart)
    const selected: string[] = body.seats
    if (!Array.isArray(selected) || new Set(selected).size !== selected.length || selected.length > 8) return json({error:'Selección inválida.'},400)
    const lines: Stripe.Checkout.SessionCreateParams.LineItem[] = []
    let total = 0
    function add(name: string, cents: number, quantity = 1) {
      total += cents * quantity
      lines.push({quantity,price_data:{unit_amount:cents,currency:'mxn',product_data:{name:name.slice(0,240)}}})
    }
    for (const place of selected) {
      const seat = expanded.seats.find(item=>item.id === place)
      if (!seat || used.has(place) || design.blocked.includes(place)) return json({error:'Lugar ocupado. Actualiza el mapa.'},409)
      add([event.title,seat.section,seat.row,seat.label].filter(Boolean).join(' · '),amount(design,seat.category))
    }
    for (const [label,qty] of Object.entries(body.areas ?? {}) as [string,number][]) {
      const area = expanded.areas.find(a=>a.label === label)
      if (!area || !Number.isInteger(qty) || qty < 1 || selected.length + qty > 8) return json({error:'Cantidad inválida.'},400)
      let remaining = qty
      for (let i=0;i<area.capacity && remaining;i++) {
        const slot = 'ga:' + label + ':' + i
        if (!used.has(slot)) {
          selected.push(slot)
          remaining--
        }
      }
      if (remaining) return json({error:'Aforo agotado.'},409)
      add(event.title + ' · ' + label,amount(design,area.category),qty)
    }
    if (!selected.length) return json({error:'Elige un lugar.'},400)
    const order = await run('hold',{buyer:userId,total,seats:selected,revision})
    const back = url.origin + '/app/boletera/' + id + '?session={CHECKOUT_SESSION_ID}'
    let session
    try {
      session = await stripe.checkout.sessions.create({
        mode:'payment',allowed_payment_method_types:['card'],locale:'es-419',line_items:lines,
        expires_at: Math.floor(Date.now()/1000)+1860,
        metadata:{seatjs_order:order.id},success_url:back,cancel_url:back+'&cancel=1',
      },{idempotencyKey:order.id})
      if (!session.url || session.livemode) throw Error()
      await run('attach',{id:order.id,session:session.id})
      return json({url:session.url})
    } catch (err) {
      if (session) await stripe.checkout.sessions.expire(session.id).catch(()=>{})
      await run('released',{id:order.id})
      return json({error:err instanceof Stripe.errors.StripeAuthenticationError ? 'Stripe rechazó la clave de prueba.' : 'Stripe no pudo abrir el pago de prueba. Inténtalo de nuevo.'},502)
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (message.includes('apartad')) return json({error:'Hay lugares apartados. Actualiza el mapa o termina el pago pendiente.'},409)
    if (message.includes('Versión')) return json({error:'Otro administrador cambió el diseño. Recarga antes de guardar.'},409)
    return json({error:'No se pudo procesar el mapa. Revisa el diseño y los precios.'},500)
  }
}
