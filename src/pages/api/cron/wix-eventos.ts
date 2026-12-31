import type { APIRoute } from 'astro'
import { json } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { sincronizarWix } from '../../../lib/wix-eventos'

export const prerender = false

// Respaldo: Vercel Cron lo llama con Authorization: Bearer CRON_SECRET por si la automatización de Wix falla.
export const GET: APIRoute = async ({ request }) => {
  const secret = getEnv('CRON_SECRET')
  if (!secret) return json({ error: 'Cron sin configurar.' }, 503)
  if (request.headers.get('authorization') !== `Bearer ${secret}`) return json({ error: 'No autorizado' }, 401)
  try {
    return json(await sincronizarWix())
  } catch (error) {
    console.error('[cron wix-eventos]', error instanceof Error ? error.message.slice(0, 220) : 'Error')
    return json({ error: 'No se pudo sincronizar con Wix.' }, 502)
  }
}
