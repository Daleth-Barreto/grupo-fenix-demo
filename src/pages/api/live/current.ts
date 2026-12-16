import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../lib/admin-auth'
import { effectiveLiveStatus, MAX_LIVE_DURATION_MS } from '../../../lib/live-status'

export const prerender = false

// Transmisiones activas para el banner de Inicio. Nunca incluye la URL del stream.
export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, ['student', 'instructor', 'admin'])
  if (!auth.ok) return auth.response

  const now = Date.now()
  const cutoff = new Date(now - MAX_LIVE_DURATION_MS).toISOString()
  const query = (columns: string) => auth.db.from('lives').select(columns)
    .eq('status', 'en_vivo')
    .or(`started_at.gt.${cutoff},and(started_at.is.null,scheduled_at.gt.${cutoff}),and(started_at.is.null,scheduled_at.is.null,created_at.gt.${cutoff})`)
    .order('started_at', { ascending: false, nullsFirst: false })
  // cover_image (la plantilla del tema) llega con docs/sql/pedidos_cliente.sql.
  const base = 'id, title, speaker, status, started_at, scheduled_at, created_at, ended_at'
  type LiveRow = Parameters<typeof effectiveLiveStatus>[0] & { id: string; title: string; speaker: string | null; cover_image?: string | null }
  let result = await query(`${base}, cover_image`)
  if (result.error && /cover_image/.test(result.error.message)) result = await query(base)

  if (result.error) return json({ error: 'No se pudieron cargar las transmisiones.' }, 500)
  const data = ((result.data ?? []) as unknown as LiveRow[])
    .filter((live) => effectiveLiveStatus(live, now) === 'en_vivo')
    .map(({ id, title, speaker, cover_image }) => ({ id, title, speaker, cover_image }))
  return json({ data })
}
