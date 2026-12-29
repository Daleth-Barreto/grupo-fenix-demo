import type { APIRoute } from 'astro'
import Stripe from 'stripe'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getServiceClient, json } from '../../../lib/admin-auth'
import { getStripe } from '../../../lib/stripe-server'
import { getEnv } from '../../../lib/server-env'
import { enrollFromOrder } from '../../../lib/enrollment'
import { appUrl, sendEmail, sendHtmlEmail } from '../../../lib/email'
import { ticketEmailHtml } from '../../../lib/ticket-email'
import { getEvent } from '../../../lib/catalog'
import { formatDateRange } from '../../../utils/format'

// Correo con el boleto y su QR. Si algo falta (boleto o correo), manda el aviso sencillo de siempre.
async function sendTicketEmail(db: SupabaseClient, session: Stripe.Checkout.Session, userId: string | null, origin: string): Promise<boolean> {
  const eventId = session.metadata?.event_id
  const to = session.customer_details?.email ?? session.customer_email
  if (!eventId || !userId || !to) return false
  const [{ data: enrollment }, { data: profile }, event] = await Promise.all([
    db.from('enrollments').select('ticket_code').eq('user_id', userId).eq('event_id', eventId).in('status', ['activo', 'completado']).limit(1).maybeSingle(),
    db.from('user_profiles').select('full_name').eq('id', userId).maybeSingle(),
    getEvent(eventId),
  ])
  if (!enrollment?.ticket_code || !event) return false
  const html = ticketEmailHtml({
    siteUrl: appUrl('', origin),
    attendee: profile?.full_name || session.customer_details?.name || 'participante',
    eventTitle: event.title,
    dateText: formatDateRange(event.date_start, event.date_end),
    location: event.location,
    venue: event.venue_name,
    ticketName: [session.metadata?.ticket_name, session.metadata?.seat_label].filter(Boolean).join(' · ') || null,
    price: session.amount_total === null ? null : session.amount_total / 100,
    orderDate: new Date(session.created * 1000),
    ticketCode: enrollment.ticket_code,
    coverImage: event.image_url,
  })
  return sendHtmlEmail(to, `Tu boleto: ${event.title}`, html)
}

export const prerender = false

// Marca la orden como pagada y da acceso. Stripe puede repetir el evento sin duplicar nada.
async function markPaid(db: SupabaseClient, session: Stripe.Checkout.Session, origin: string): Promise<void> {
  const userId = session.metadata?.user_id ?? session.client_reference_id ?? null
  const { data: previous } = await db.from('orders').select('status').eq('stripe_session_id', session.id).maybeSingle()
  const alreadyPaid = previous?.status === 'pagado'

  const { data: updated, error } = await db
    .from('orders')
    // Con cupón, el monto real es el que cobró Stripe, no el precio de lista.
    .update({ status: 'pagado', ...(session.amount_total === null ? {} : { amount: session.amount_total / 100 }) })
    .eq('stripe_session_id', session.id)
    .select('id')
  if (error) throw error

  let orderId: string | undefined = updated?.[0]?.id
  if (!orderId) {
    if (session.metadata?.capacity_order_id) throw new Error('La sesión no está vinculada a una reserva de cupo')
    const { data, error: insertError } = await db
      .from('orders')
      .insert({
        user_id: userId,
        amount: (session.amount_total ?? 0) / 100,
        currency: session.currency ?? 'mxn',
        status: 'pagado',
        stripe_session_id: session.id,
        metadata: session.metadata ?? {},
      })
      .select('id')
      .single()
    if (insertError) throw insertError
    orderId = data.id
  }

  const enrolledNow = await enrollFromOrder(db, { orderId: orderId as string, userId, metadata: session.metadata })
  if (enrolledNow && (await sendTicketEmail(db, session, userId, origin))) {
    // Boleto con QR enviado.
  } else if (enrolledNow) {
    const title = session.metadata?.event_title ?? 'tu inscripción'
    await sendEmail(
      session.customer_details?.email ?? session.customer_email,
      `Pago confirmado: ${title}`,
      '¡Tu inscripción está confirmada!',
      [`Recibimos tu pago de ${title}.`, 'Puedes consultar tu inscripción y tu comprobante en la app.'],
      { href: appUrl('/app/mis-eventos', origin), label: 'Ver mis inscripciones' },
    )
  } else if (session.metadata?.ticket_kind === 'reservacion' && !alreadyPaid) {
    const title = session.metadata?.event_title ?? 'tu evento'
    await sendEmail(
      session.customer_details?.email ?? session.customer_email,
      `Reservación recibida: ${title}`,
      '¡Recibimos tu reservación!',
      [`Recibimos tu primer pago para ${title}.`, 'Nuestro equipo te contactará para completar tu inscripción.'],
      { href: appUrl('/app/comprobantes', origin), label: 'Ver mi comprobante' },
    )
  }
}

export const POST: APIRoute = async ({ request, url }) => {
  const stripe = getStripe()
  const webhookSecret = getEnv('STRIPE_WEBHOOK_SECRET')
  const db = getServiceClient()
  if (!stripe || !webhookSecret || !db) return json({ error: 'Webhook no configurado' }, 500)

  const signature = request.headers.get('stripe-signature')
  if (!signature) return json({ error: 'Falta stripe-signature' }, 400)

  let event: Stripe.Event
  try {
    // En Workers no hay crypto síncrono: se necesita la variante asíncrona.
    event = await stripe.webhooks.constructEventAsync(
      await request.text(),
      signature,
      webhookSecret,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    )
  } catch {
    return json({ error: 'Firma inválida' }, 400)
  }

  if (!event.livemode) return json({received:true})
  // Las compras con plano de asientos las atiende /api/stripe/webhook-asientos.
  if (event.type.startsWith('checkout.session.') && (event.data.object as Stripe.Checkout.Session).metadata?.seatjs_order) return json({ received: true })
  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const session = event.data.object as Stripe.Checkout.Session
      if (session.payment_status === 'paid' || (session.payment_status === 'no_payment_required' && session.amount_total === 0)) {
        await markPaid(db, session, url.origin)
      }
    } else if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') {
      const session = event.data.object as Stripe.Checkout.Session
      const { error } = await db
        .from('orders')
        .update({ status: 'cancelado' })
        .eq('stripe_session_id', session.id)
        .eq('status', 'pendiente')
      if (error) throw error
    }
    return json({ received: true })
  } catch (err) {
    // Un 500 hace que Stripe reintente el evento más tarde.
    console.error('[webhook] No se pudo procesar', event.type, err)
    return json({ error: 'No se pudo procesar el evento' }, 500)
  }
}
