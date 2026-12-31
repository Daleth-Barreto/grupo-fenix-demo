import type Stripe from 'stripe'
import type { Order } from './seat-orders.ts'

export function captureOptions(wixId?: string) {
  return wixId ? { payment_intent_data: { capture_method: 'manual' as const } } : {}
}

// Stripe y Wix no comparten transacción. Revalidar antes de capturar y
// conservar el apartado ante respuestas ambiguas de Stripe.
export async function settleCheckout(
  stripe: Stripe, order: Order, cancel: boolean,
  checkSeats: (wixId: string) => Promise<boolean>
): Promise<'paid'|'released'|null> {
  if (!order.session_id || order.state !== 'held') return null
  const api = stripe.checkout.sessions
  const session = await api.retrieve(order.session_id)
  if (session.id !== order.session_id || session.metadata?.seatjs_event !== order.event_id ||
      session.livemode || !session.id.startsWith('cs_test_') || session.metadata?.seatjs_order !== order.id ||
      session.amount_total !== order.total || session.currency !== 'mxn') throw Error('Sesión incorrecta')
  if (session.status === 'expired') return 'released'
  if (session.status === 'open') {
    if (!cancel) return null
    const expired = await api.expire(session.id)
    return expired.status === 'expired' && expired.id === session.id ? 'released' : null
  }
  if (session.status !== 'complete') return null
  const wixId = session.metadata.seatjs_wix
  if (!wixId) return session.payment_status === 'paid' ? 'paid' : null

  const id = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id
  if (!id) throw Error('Falta la autorización de Stripe.')
  const intent = await stripe.paymentIntents.retrieve(id)
  if (intent.id !== id || intent.livemode || intent.currency !== 'mxn' ||
      intent.amount !== order.total || intent.capture_method !== 'manual') throw Error('Autorización incorrecta')
  if (intent.status === 'canceled') return 'released'
  // Recuperación si Stripe confirmó la captura pero la escritura local falló.
  if (intent.status === 'succeeded' && intent.amount_received === order.total) return 'paid'
  if (intent.status !== 'requires_capture') return null
  const safe = !cancel && intent.amount_capturable === order.total &&
    await checkSeats(wixId).catch(() => false)
  if (!safe) {
    const result = await stripe.paymentIntents.cancel(id, {}, {idempotencyKey:'seat-cancel-'+order.id})
    if (result.id !== id || result.status !== 'canceled') throw Error('Cancelación pendiente')
    return 'released'
  }
  const result = await stripe.paymentIntents.capture(id, {amount_to_capture:order.total}, {idempotencyKey:'seat-capture-'+order.id})
  if (result.id !== id || result.status !== 'succeeded' || result.amount_received !== order.total)
    throw Error('Captura pendiente')
  return 'paid'
}
