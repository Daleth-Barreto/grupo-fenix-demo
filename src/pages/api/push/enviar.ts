import type { APIRoute } from 'astro'
import { timingSafeEqual } from 'node:crypto'
import { getServiceClient, json } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { pushConfigured, sendPush } from '../../../lib/push'

export const prerender = false

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

/**
 * Lo llama el Database Webhook de Supabase cada vez que se inserta un aviso en notifications
 * (en vivo, curso nuevo, evento nuevo, inscripción o aviso del admin). Ver docs/PUSH.md.
 */
export const POST: APIRoute = async ({ request }) => {
  const secret = getEnv('PUSH_WEBHOOK_SECRET')
  if (!secret) return json({ error: 'Push sin configurar.' }, 503)
  if (!sameSecret(request.headers.get('x-push-secret') ?? '', secret)) return json({ error: 'No autorizado' }, 401)
  if (!pushConfigured()) return json({ error: 'Faltan las llaves VAPID.' }, 503)

  const db = getServiceClient()
  if (!db) return json({ error: 'Falta la llave de servicio.' }, 503)

  const body = (await request.json().catch(() => null)) as { type?: string; table?: string; record?: Record<string, unknown> } | null
  const record = body?.record
  if (body?.type !== 'INSERT' || body?.table !== 'notifications' || !record || typeof record.title !== 'string') {
    return json({ ok: true, skipped: true })
  }

  const link = typeof record.link === 'string' && record.link.startsWith('/') ? record.link : '/app/inicio'
  try {
    const result = await sendPush(
      db,
      { title: record.title, body: typeof record.body === 'string' ? record.body : '', link },
      typeof record.user_id === 'string' ? record.user_id : null,
    )
    return json({ ok: true, ...result })
  } catch (error) {
    console.error('[push] enviar', (error as Error).message)
    return json({ error: 'No se pudieron mandar los avisos.' }, 500)
  }
}
