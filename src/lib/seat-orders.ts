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
  if (session.id !== order.session_id || session.metadata?.seatjs_event !== order.event_id || session.livemode || !session.id.startsWith('cs_test_') || session.metadata?.seatjs_order !== order.id ||
      session.amount_total !== order.total || session.currency !== 'mxn') throw Error('Sesión incorrecta')
  if (cancel && session.status === 'open') session = await stripe.checkout.sessions.expire(session.id)
  const state=session.status==='complete' && session.payment_status==='paid' ? 'paid' : session.status==='expired' ? 'released' : null
  if (state) {
    await seatStore(order.event_id)(state,{id:order.id,session:session.id})
    order.state=state
  }
}

type Boleto = { code: string; place: string }

/**
 * Manda por correo un boleto con QR por cada lugar pagado de la orden.
 * Se reclaman por orden y sesión para no repetirlos al recibir de nuevo el webhook.
 */
export async function enviarBoletosAsiento(session: Stripe.Checkout.Session, order: Order, origin: string): Promise<number> {
  const to = session.customer_details?.email ?? session.customer_email
  if (!to) return 0
  const [{ getEvent }, { ticketEmailHtml }, { appUrl, sendHtmlEmail }, { formatDateRange }] = await Promise.all([
    import('./catalog'), import('./ticket-email'), import('./email'), import('../utils/format'),
  ])
  const event = await getEvent(order.event_id)
  if (!event) return 0
  const store = seatStore(order.event_id)
  const boletos = await store('mail',{id:order.id,session:session.id}) as Boleto[]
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
    const sent = await sendHtmlEmail(to, `Tu boleto de prueba: ${event.title} · ${b.place}`, html, 'seat-'+b.code)
    await store('mail_done',{id:order.id,code:b.code,sent})
    if (sent) enviados++
  }
  if (enviados!==boletos.length) throw Error('Entrega pendiente')
  return enviados
}
