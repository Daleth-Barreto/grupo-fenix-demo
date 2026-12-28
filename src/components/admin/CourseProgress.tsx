import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'

interface LessonProgress {
  lesson_id: string
  watched_seconds: number
  max_seconds: number
  duration_seconds: number
  skipped: boolean
  completed_at: string | null
  last_seen: string | null
}
interface Student { user_id: string; name: string; total_watched: number; completed: number; lessons: LessonProgress[] }
interface Report { course: { id: string; title: string }; lessons: { id: string; title: string; type: string }[]; students: Student[] }

const duration = (s: number) => {
  if (!s) return '0 min'
  const h = Math.floor(s / 3600)
  const m = Math.round((s % 3600) / 60)
  return h ? `${h} h ${m} min` : `${Math.max(1, m)} min`
}

/** Reporte de avance: cuánto tiempo vio cada inscrito y si completó cada lección. */
export default function CourseProgress() {
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id') ?? ''
    adminFetch(`/api/admin/courses/${encodeURIComponent(id)}/avance`)
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as Report & { error?: string }
        if (!res.ok) throw new Error(body.error || 'No se pudo cargar el avance.')
        setReport(body)
      })
      .catch((err: Error) => setError(err.message))
  }, [])

  if (error) return <p role="alert" className="text-sm text-error">{error}</p>
  if (!report) return <p role="status" className="text-sm text-on-surface-variant">Cargando avance…</p>

  const total = report.lessons.length
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold text-primary">{report.course.title}</h2>
      {report.students.length === 0 && <p className="text-sm text-on-surface-variant">Todavía nadie se ha inscrito a este curso.</p>}
      {report.students.map((student) => {
        const percent = total ? Math.round((student.completed / total) * 100) : 0
        const skipped = student.lessons.some((l) => l.skipped)
        const expanded = open === student.user_id
        return (
          <article key={student.user_id} className="bg-surface rounded-2xl border border-surface-variant shadow-sm">
            <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : student.user_id)} className="w-full p-4 flex flex-wrap items-center justify-between gap-3 text-left">
              <span className="flex flex-col gap-1 min-w-0">
                <span className="font-semibold text-primary">{student.name}</span>
                <span className="text-xs text-on-surface-variant">
                  Tiempo visto: <b>{duration(student.total_watched)}</b> · {student.completed} de {total} lecciones completadas
                </span>
                {skipped && <span className="text-xs font-semibold text-error">Intentó adelantar algún video</span>}
              </span>
              <span className="flex items-center gap-3">
                <span className="w-28 h-2 rounded-full bg-surface-container overflow-hidden"><span className="block h-full bg-secondary" style={{ width: `${percent}%` }} /></span>
                <span className="text-sm font-bold text-primary w-10 text-right">{percent}%</span>
                <span className="material-symbols-outlined text-outline">{expanded ? 'expand_less' : 'expand_more'}</span>
              </span>
            </button>
            {expanded && (
              <div className="overflow-x-auto border-t border-surface-variant">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-on-surface-variant">
                    <th className="px-4 py-2">Lección</th><th className="px-4 py-2">Tiempo visto</th><th className="px-4 py-2">Llegó hasta</th><th className="px-4 py-2">Estado</th>
                  </tr></thead>
                  <tbody>
                    {report.lessons.map((lesson, i) => {
                      const row = student.lessons[i]
                      const pct = row.duration_seconds ? Math.min(100, Math.round((row.max_seconds / row.duration_seconds) * 100)) : null
                      return (
                        <tr key={lesson.id} className="border-t border-surface-container-low">
                          <td className="px-4 py-2 text-primary">{lesson.title}</td>
                          <td className="px-4 py-2">{lesson.type === 'video' ? duration(row.watched_seconds) : '—'}</td>
                          <td className="px-4 py-2">{lesson.type === 'video' ? (pct === null ? 'Sin abrir' : `${pct}% del video`) : '—'}</td>
                          <td className="px-4 py-2">
                            {row.completed_at ? <span className="text-green-700 font-semibold">Completada</span> : <span className="text-on-surface-variant">Pendiente</span>}
                            {row.skipped && <span className="block text-xs text-error">Adelantó partes</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}
