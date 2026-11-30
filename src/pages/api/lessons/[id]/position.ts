import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../../lib/admin-auth'

export const prerender = false

const ROLES = ['student', 'instructor', 'admin'] as const

const toSeconds = (value: unknown) => {
  const n = Math.floor(Number(value))
  return Number.isFinite(n) && n >= 0 ? n : null
}

// Dónde se quedó el propio usuario, cuánto vio y hasta dónde llegó sin adelantar.
export const GET: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, [...ROLES])
  if (!auth.ok) return auth.response
  const { data } = await auth.db.from('lesson_positions').select('*').eq('user_id', auth.userId).eq('lesson_id', params.id as string).maybeSingle()
  const row = (data ?? {}) as { seconds?: number; watched_seconds?: number; max_seconds?: number; duration_seconds?: number }
  return json({ seconds: row.seconds ?? 0, watched_seconds: row.watched_seconds ?? 0, max_seconds: row.max_seconds ?? 0, duration_seconds: row.duration_seconds ?? 0 })
}

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, [...ROLES])
  if (!auth.ok) return auth.response
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const seconds = toSeconds(body?.seconds)
  if (seconds === null) return json({ error: 'Posición no válida.' }, 400)

  const row: Record<string, unknown> = { user_id: auth.userId, lesson_id: params.id, seconds, updated_at: new Date().toISOString() }
  const watched = toSeconds(body?.watched_seconds)
  const max = toSeconds(body?.max_seconds)
  const duration = toSeconds(body?.duration_seconds)
  if (watched !== null) row.watched_seconds = watched
  if (max !== null) row.max_seconds = max
  if (duration !== null && duration > 0) row.duration_seconds = duration

  let { error } = await auth.db.from('lesson_positions').upsert(row, { onConflict: 'user_id,lesson_id' })
  // Si aún no se corre docs/sql/pedidos_cliente.sql, por lo menos guarda dónde se quedó.
  if (error && /column/i.test(error.message)) {
    ({ error } = await auth.db.from('lesson_positions').upsert(
      { user_id: auth.userId, lesson_id: params.id, seconds, updated_at: row.updated_at },
      { onConflict: 'user_id,lesson_id' },
    ))
  }
  if (error) return json({ error: 'No se pudo guardar tu avance.' }, 500)
  return json({ ok: true })
}
