import type { APIRoute } from 'astro'
import Stripe from 'stripe'
import { json } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { getTestStripe } from '../../../lib/stripe-server'
import { enviarBoletosAsiento, reconcile, seatStore, type Order } from '../../../lib/seat-orders'

export const prerender = false

/**
 * Webhook de Stripe en modo de prueba, solo para las compras con plano de asientos.
 * Marca el pago en cuanto Stripe avisa (sin esperar a que alguien recargue el mapa) y manda los boletos por correo.
 * En Stripe (modo de prueba) se registra con los eventos checkout.session.completed,
 * checkout.session.async_payment_succeeded, checkout.session.expired y checkout.session.async_payment_failed.
 * Su clave de firma va en STRIPE_TEST_WEBHOOK_SECRET.
 */
export const POST: APIRoute = async ({ request, url }) => {
  const stripe = getTestStripe()
  const secret = getEnv('STRIPE_TEST_WEBHOOK_SECRET')
  if (!stripe || !secret || !getEnv('SEATJS_SERVER_KEY')) return json({ error: 'Webhook de asientos no configurado' }, 500)
  const signature = request.headers.get('stripe-signature')
  if (!signature) return json({ error: 'Falta stripe-signature' }, 400)
  let event: Stripe.Event
  try {
    event = await stripe.webhooks.constructEventAsync(await request.text(), signature, secret, undefined, Stripe.createSubtleCryptoProvider())
  } catch {
    return json({ error: 'Firma inválida' }, 400)
  }
  if (event.livemode || !event.type.startsWith('checkout.session.')) return json({ received: true })
  const session = event.data.object as Stripe.Checkout.Session
  const orderId = session.metadata?.seatjs_order
  const eventId = session.metadata?.seatjs_event
  if (!orderId || !eventId || !/^[a-f0-9-]{36}$/i.test(eventId)) return json({ received: true })
  try {
    const store = seatStore(eventId)
    const { orders } = await store('load') as { orders: Order[] }
    const order = orders.find((o) => o.id === orderId)
    // Si ya no aparece, la orden se liberó antes: no hay nada que hacer.
    if (!order) return json({ received: true })
    if (!order.session_id) return json({error:'Sesión en proceso de asociación.'},503)
    if (order.session_id!==session.id) return json({received:true})
    await reconcile(stripe, order)
    const pagado = event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded'
    if (pagado && order.state === 'paid') {
      // SQL reclama cada boleto, y Resend reutiliza una clave por código ante reintentos.
      if (getEnv('RESEND_API_KEY') && getEnv('EMAIL_FROM')) await enviarBoletosAsiento(session, order, url.origin)
    }
    return json({ received: true })
  } catch (err) {
    console.error('[asientos] No se pudo procesar', event.type, err instanceof Error ? err.message : '')
    return json({ error: 'No se pudo procesar el evento' }, 500)
  }
}
