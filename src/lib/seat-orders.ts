import type Stripe from 'stripe'
import { createClient } from '@supabase/supabase-js'
import { getEnv } from './server-env'

export type Order = {
  id: string; event_id: string; seats: string[]; total: number; buyer: string
  labels: Record<string,string>; session_id: string | null; state: string
}

export function seatStore(eid: string | null) {
  const token = getEnv('SEATJS_SERVER_KEY')
  const db = createClient(getEnv('PUBLIC_SUPABASE_URL'),getEnv('PUBLIC_SUPABASE_ANON_KEY'),{auth:{persistSession:false}})
  return async (operation: string, args: Record<string, unknown> = {}) => {
    const {data,error} = await db.rpc('fenix_seatjs',{token,operation,eid,args})
    if (error) throw Error(error.message)
    return data
  }
}

export async function reconcile(stripe: Stripe, order: Order, cancel = false) {
  if (!order.session_id || order.state !== 'held') return
  let session = await stripe.checkout.sessions.retrieve(order.session_id)
  if (session.livemode || !session.id.startsWith('cs_test_') || session.metadata?.seatjs_order !== order.id ||
      session.amount_total !== order.total || session.currency !== 'mxn') throw Error('Sesión incorrecta')
  if (cancel && session.status === 'open') session = await stripe.checkout.sessions.expire(session.id)
  if (session.status === 'complete' && session.payment_status === 'paid') order.state = 'paid'
  else if (session.status === 'expired') order.state = 'released'
  if (order.state !== 'held') await seatStore(order.event_id)(order.state,{id:order.id,session:session.id})
}

type Boleto = { code: string; place: string; title: string; date: string; location: string | null }

/**
 * Manda por correo un boleto con QR por cada lugar pagado de la orden.
 * Los boletos se buscan en la cartera del comprador y se filtran por evento y por los lugares de esta orden.
 */
export async function enviarBoletosAsiento(session: Stripe.Checkout.Session, order: Order, origin: string): Promise<number> {
  const to = session.customer_details?.email ?? session.customer_email
  if (!to) return 0
  const [{ getEvent }, { ticketEmailHtml }, { appUrl, sendHtmlEmail }, { formatDateRange }] = await Promise.all([
    import('./catalog'), import('./ticket-email'), import('./email'), import('../utils/format'),
  ])
  const event = await getEvent(order.event_id)
  if (!event) return 0
  const wallet = await seatStore(null)('wallet', { buyer: order.buyer }) as { tickets: Boleto[] }
  const lugares = new Set(order.seats.map((s) => order.labels?.[s] ?? s))
  const boletos = wallet.tickets.filter((t) => t.title === event.title && lugares.has(t.place))
  let enviados = 0
  for (const b of boletos) {
    const html = ticketEmailHtml({
      siteUrl: appUrl('', origin),
      attendee: session.customer_details?.name || 'participante',
      eventTitle: event.title,
      dateText: formatDateRange(event.date_start, event.date_end),
      location: event.location,
      venue: event.venue_name,
      ticketName: b.place + ' · Boleto de prueba',
      price: null,
      orderDate: new Date(session.created * 1000),
      ticketCode: b.code,
      coverImage: event.image_url,
    })
    if (await sendHtmlEmail(to, `Tu boleto de prueba: ${event.title} · ${b.place}`, html)) enviados++
  }
  return enviados
}
