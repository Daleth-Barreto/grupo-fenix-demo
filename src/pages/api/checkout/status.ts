import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../lib/admin-auth'
import { getStripe, checkoutTest, getTestStripe } from '../../../lib/stripe-server'
import { getEvent } from '../../../lib/catalog'

export const prerender = false

// Confirma con Stripe el resultado de una sesión. Solo responde a quien la creó.
export const GET: APIRoute = async ({ request, locals, url }) => {
  const auth = await requireRole(request, locals, ['student', 'instructor', 'admin'])
  if (!auth.ok) return auth.response

  const test=checkoutTest()
  const stripe = test ? getTestStripe() : getStripe()
  if (!stripe) return json({ error: 'El pago en línea todavía no está disponible.' }, 503)

  const sessionId = url.searchParams.get('session_id')
  if (!sessionId) return json({ error: 'Falta session_id' }, 400)

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId)
    if (session.client_reference_id !== auth.userId || session.livemode===test || (test && session.metadata?.sandbox!=='fenix')) return json({ error: 'Pago no encontrado.' }, 404)
    const paid = session.payment_status === 'paid'
      || (session.payment_status === 'no_payment_required' && session.amount_total === 0)
    // Ya pagado: datos del evento para ofrecer agregarlo al calendario.
    const event = !test && paid && session.metadata?.event_id ? await getEvent(session.metadata.event_id) : null
    return json({
      paid, test,
      title: session.metadata?.event_title ?? '',
      event: event ? { id: event.id, title: event.title, start_date: event.date_start, end_date: event.date_end, location: event.location } : null,
    })
  } catch {
    return json({ error: 'Pago no encontrado.' }, 404)
  }
}
