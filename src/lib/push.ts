import webpush from 'web-push'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getEnv } from './server-env'

/** Lo que muestra el celular. Es el mismo aviso que sale en la campana. */
export interface PushMessage {
  title: string
  body?: string | null
  link?: string | null
}

interface SubscriptionRow {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

export function pushConfigured(): boolean {
  return Boolean(getEnv('PUBLIC_VAPID_PUBLIC_KEY') && getEnv('VAPID_PRIVATE_KEY'))
}

/**
 * Manda el aviso a los celulares suscritos. Sin userId va a todos.
 * Las suscripciones que el navegador ya dio de baja (404 o 410) se borran.
 */
export async function sendPush(db: SupabaseClient, message: PushMessage, userId: string | null): Promise<{ sent: number; removed: number }> {
  const vapidDetails = {
    subject: getEnv('VAPID_SUBJECT') || 'mailto:atencion@eventosgrupofenix.com',
    publicKey: getEnv('PUBLIC_VAPID_PUBLIC_KEY'),
    privateKey: getEnv('VAPID_PRIVATE_KEY'),
  }
  const payload = JSON.stringify({ title: message.title, body: message.body ?? '', link: message.link ?? '/app/inicio' })

  let sent = 0
  const expired: string[] = []
  const pageSize = 500
  for (let from = 0; ; from += pageSize) {
    let query = db.from('push_subscriptions').select('id, endpoint, p256dh, auth').order('created_at').range(from, from + pageSize - 1)
    if (userId) query = query.eq('user_id', userId)
    const { data, error } = await query
    if (error) throw error
    const rows = (data ?? []) as SubscriptionRow[]

    // De 50 en 50 para no abrir cientos de conexiones a la vez.
    for (let i = 0; i < rows.length; i += 50) {
      const results = await Promise.allSettled(
        rows.slice(i, i + 50).map((row) =>
          webpush.sendNotification({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, payload, { vapidDetails, TTL: 86400, timeout: 10000 }),
        ),
      )
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') sent++
        else {
          const status = (result.reason as { statusCode?: number })?.statusCode
          if (status === 404 || status === 410) expired.push(rows[i + index].id)
          else console.error('[push]', status ?? '', (result.reason as Error)?.message)
        }
      })
    }
    if (rows.length < pageSize) break
  }

  if (expired.length) await db.from('push_subscriptions').delete().in('id', expired)
  return { sent, removed: expired.length }
}
