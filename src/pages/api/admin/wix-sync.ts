import type { APIRoute } from 'astro'
import { json, requireRole } from '../../../lib/admin-auth'
import { sincronizarWix } from '../../../lib/wix-eventos'

export const prerender = false
let ocupado = false

// Botón «Sincronizar con Wix» del admin de eventos.
export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, ['admin'])
  if (!auth.ok) return auth.response
  if (ocupado) return json({ error: 'Ya hay una sincronización en curso.' }, 429)
  ocupado = true
  try {
    return json(await sincronizarWix())
  } catch (error) {
    const mensaje = error instanceof Error ? error.message : 'Error'
    console.error('[wix-sync]', mensaje.slice(0, 220))
    return json({ error: mensaje.slice(0, 200) }, 502)
  } finally { ocupado = false }
}
