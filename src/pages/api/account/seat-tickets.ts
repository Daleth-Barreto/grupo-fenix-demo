import type { APIRoute } from 'astro'
import Stripe from 'stripe'
import { requireRole, json } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { reconcile, seatStore, type Order } from '../../../lib/seat-orders'

export const prerender = false
export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, ['student','instructor','admin'])
  if (!auth.ok) return auth.response
  const load = () => seatStore(null)('wallet',{buyer:auth.userId})
  try {
    let wallet = await load()
    const key = getEnv('STRIPE_TEST_SECRET_KEY')
    if (wallet.pending.length && key.startsWith('sk_test_')) {
      const stripe = new Stripe(key)
      await Promise.allSettled(wallet.pending.map((o: Order) => reconcile(stripe,o)))
      wallet = await load()
    }
    const response = json({tickets:wallet.tickets,pending:wallet.pending.length})
    response.headers.set('Cache-Control','private, no-store')
    return response
  } catch {
    return json({error:'No se pudieron consultar tus boletos.'},503)
  }
}
