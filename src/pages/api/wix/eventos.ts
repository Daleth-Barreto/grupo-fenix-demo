import type { APIRoute } from 'astro'
import { getEnv } from '../../../lib/server-env'
import { avisoValido, sincronizarWix } from '../../../lib/wix-eventos'

export const prerender = false
let ocupado = false

// Automatización de Wix «evento publicado o inicio/fin de venta» → sincroniza al instante.
export const POST: APIRoute = async ({ request }) => {
  const secret = getEnv('WIX_EVENTS_AUTOMATION_SECRET') || getEnv('WIX_AUTOMATION_SECRET')
  if (secret.length < 32) return new Response(null, { status: 503 })
  if (Number(request.headers.get('content-length')) > 65536) return new Response(null, { status: 413 })
  const input = await request.json().catch(() => null)
  if (!avisoValido(input, secret)) return new Response(null, { status: 401 })
  if (ocupado) return new Response(null, { status: 202 })
  ocupado = true
  try {
    const r = await sincronizarWix()
    return Response.json(r)
  } catch (error) {
    console.error('[wix eventos]', error instanceof Error ? error.message.slice(0, 220) : 'Error')
    return new Response(null, { status: 502 })
  } finally { ocupado = false }
}
