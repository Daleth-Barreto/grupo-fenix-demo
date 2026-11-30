import { useCallback, useEffect, useRef, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import { VIDEO_PROGRESS_EVENT, type VideoProgressDetail } from './VideoPlayer'

// Margen de segundos al final del video (créditos, el último cuadro que a veces no llega).
const END_MARGIN = 3

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// Si la lección es un video, solo se puede completar después de verlo completo.
export default function MarkCompleteButton({ lessonId, courseId, requiresVideo = false }: { lessonId: string; courseId: string; requiresVideo?: boolean }) {
  const [completed, setCompleted] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ max: number; duration: number }>({ max: 0, duration: 0 })
  const autoSent = useRef(false)

  const finished = !requiresVideo || (progress.duration > 0 && progress.max >= progress.duration - END_MARGIN)

  // Al cargar, revisa en Supabase si esta lección ya fue completada.
  useEffect(() => {
    let cancelled = false
    adminFetch(`/api/progress?course_id=${encodeURIComponent(courseId)}`)
      .then(async (res) => {
        if (!res.ok || cancelled) return
        const json = (await res.json()) as { lesson_ids: string[] }
        if (!cancelled) setCompleted(json.lesson_ids.includes(lessonId))
      })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [lessonId, courseId])

  useEffect(() => {
    if (!requiresVideo) return
    const onProgress = (e: Event) => {
      const detail = (e as CustomEvent<VideoProgressDetail>).detail
      if (detail.lessonId === lessonId) setProgress({ max: detail.max, duration: detail.duration })
    }
    window.addEventListener(VIDEO_PROGRESS_EVENT, onProgress)
    return () => window.removeEventListener(VIDEO_PROGRESS_EVENT, onProgress)
  }, [lessonId, requiresVideo])

  const handleMarkComplete = useCallback(async () => {
    setSaving(true)
    setError(null)
    try {
      const res = await adminFetch('/api/progress', {
        method: 'POST',
        body: JSON.stringify({ course_id: courseId, lesson_id: lessonId, completed: true }),
      })
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as any
        throw new Error(json.error || 'No se pudo guardar')
      }
      setCompleted(true)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setSaving(false)
    }
  }, [courseId, lessonId])

  // Al terminar el video se marca sola, para que no se le olvide.
  useEffect(() => {
    if (requiresVideo && finished && !completed && !loading && !autoSent.current) {
      autoSent.current = true
      // Espera un momento para que el reproductor alcance a guardar el final.
      window.setTimeout(handleMarkComplete, 1500)
    }
  }, [requiresVideo, finished, completed, loading, handleMarkComplete])

  if (loading) {
    return (
      <div className="w-full flex items-center justify-center py-4 min-h-[52px]">
        <span className="w-5 h-5 border-2 border-secondary/30 border-t-secondary rounded-full animate-spin" />
      </div>
    )
  }

  if (completed) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 bg-green-50 rounded-2xl border border-green-200">
        <span className="material-symbols-outlined text-green-600 filled">check_circle</span>
        <span className="text-sm font-semibold text-green-700">Lección completada</span>
      </div>
    )
  }

  const percent = progress.duration > 0 ? Math.min(100, Math.round((progress.max / progress.duration) * 100)) : 0

  return (
    <div className="flex flex-col gap-2">
      {requiresVideo && !finished && (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <div className="h-2 rounded-full bg-surface-container overflow-hidden">
            <div className="h-full bg-secondary transition-all" style={{ width: `${percent}%` }} />
          </div>
          <p className="text-xs text-on-surface-variant text-center">
            {progress.duration > 0
              ? `Llevas ${clock(progress.max)} de ${clock(progress.duration)}. Termina el video para completar la lección.`
              : 'Mira el video completo para completar la lección.'}
          </p>
        </div>
      )}
      <button
        onClick={handleMarkComplete}
        disabled={saving || !finished}
        className="w-full flex items-center justify-center gap-2 px-4 py-4 bg-secondary text-on-secondary rounded-2xl font-semibold text-sm hover:bg-secondary-deep transition-colors active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed min-h-[52px]"
      >
        {saving ? (
          <span className="w-5 h-5 border-2 border-current/30 border-t-current rounded-full animate-spin" />
        ) : (
          <>
            <span className="material-symbols-outlined text-[20px]">{finished ? 'check_circle' : 'lock'}</span>
            Marcar como completada
          </>
        )}
      </button>
      {error && <p className="text-xs text-error text-center">{error}</p>}
    </div>
  )
}
