import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../lib/admin-auth'

export const prerender = false

const ROLES = ['student', 'instructor', 'admin'] as const

// Guarda el celular del usuario para mandarle avisos. Usa su propio token: RLS solo le deja tocar lo suyo.
export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, [...ROLES])
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => null)) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : ''
  const p256dh = typeof body?.keys?.p256dh === 'string' ? body.keys.p256dh : ''
  const authKey = typeof body?.keys?.auth === 'string' ? body.keys.auth : ''
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !authKey || p256dh.length > 200 || authKey.length > 100) {
    return json({ error: 'Suscripción inválida.' }, 400)
  }

  // Si el mismo celular ya estaba guardado (por ejemplo con otra cuenta), se reemplaza.
  await auth.db.from('push_subscriptions').delete().eq('endpoint', endpoint)
  const { error } = await auth.db.from('push_subscriptions').insert({
    user_id: auth.userId,
    endpoint,
    p256dh,
    auth: authKey,
    user_agent: (request.headers.get('user-agent') ?? '').slice(0, 300),
  })
  if (error) {
    console.error('[push] guardar', error.message)
    return json({ error: 'No se pudo activar los avisos.' }, 500)
  }
  return json({ ok: true })
}

export const DELETE: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, [...ROLES])
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : ''
  if (!endpoint) return json({ error: 'Falta el celular.' }, 400)
  const { error } = await auth.db.from('push_subscriptions').delete().eq('endpoint', endpoint).eq('user_id', auth.userId)
  if (error) return json({ error: 'No se pudo desactivar.' }, 500)
  return json({ ok: true })
}
