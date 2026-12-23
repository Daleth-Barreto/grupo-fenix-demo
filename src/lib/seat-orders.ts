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
