export const MAX_LIVE_DURATION_MS = 24 * 60 * 60 * 1000

export type LiveStatus = 'programado' | 'en_vivo' | 'finalizado' | 'cancelado'

type LiveTiming = {
  status: LiveStatus
  started_at?: string | null
  scheduled_at?: string | null
  created_at?: string | null
  ended_at?: string | null
}

export function effectiveLiveStatus(live: LiveTiming, now = Date.now()): LiveStatus {
  if (live.status !== 'en_vivo') return live.status

  const end = live.ended_at ? Date.parse(live.ended_at) : Number.POSITIVE_INFINITY
  const anchor = live.started_at ?? live.scheduled_at ?? live.created_at
  const start = anchor ? Date.parse(anchor) : Number.NaN
  if (!Number.isFinite(start) || now >= end || now - start >= MAX_LIVE_DURATION_MS) return 'finalizado'
  return start > now ? 'programado' : 'en_vivo'
}
