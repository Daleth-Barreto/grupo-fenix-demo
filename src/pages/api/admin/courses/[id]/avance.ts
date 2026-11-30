import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../../../lib/admin-auth'

export const prerender = false

interface LessonRow { id: string; title: string; type: string; video_url: string | null; position: number; module_id: string }
interface PositionRow { user_id: string; lesson_id: string; seconds: number; watched_seconds?: number; max_seconds?: number; duration_seconds?: number; updated_at: string }

// Avance de cada inscrito: tiempo que vio de cada lección, hasta dónde llegó y si la completó.
export const GET: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response
  const courseId = params.id as string

  const [{ data: course }, { data: modules }, { data: enrollments, error: enrollError }] = await Promise.all([
    auth.db.from('courses').select('id, title').eq('id', courseId).maybeSingle(),
    auth.db.from('modules').select('id, title, position').eq('course_id', courseId).order('position'),
    auth.db.from('enrollments').select('user_id, status, created_at').eq('course_id', courseId),
  ])
  if (!course) return json({ error: 'Curso no encontrado.' }, 404)
  if (enrollError) return json({ error: enrollError.message }, 500)

  const moduleIds = (modules ?? []).map((m) => m.id)
  const { data: lessonRows } = moduleIds.length
    ? await auth.db.from('lessons').select('id, title, type, video_url, position, module_id').in('module_id', moduleIds)
    : { data: [] as LessonRow[] }
  const moduleOrder = new Map(moduleIds.map((id, i) => [id, i]))
  const lessons = ((lessonRows ?? []) as LessonRow[]).sort((a, b) => (moduleOrder.get(a.module_id)! - moduleOrder.get(b.module_id)!) || a.position - b.position)

  const userIds = [...new Set((enrollments ?? []).map((e) => e.user_id).filter(Boolean))] as string[]
  const lessonIds = lessons.map((l) => l.id)
  const [{ data: profiles }, { data: positions }, { data: progress }] = await Promise.all([
    userIds.length ? auth.db.from('user_profiles').select('id, full_name').in('id', userIds) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
    userIds.length && lessonIds.length ? auth.db.from('lesson_positions').select('*').in('lesson_id', lessonIds).in('user_id', userIds) : Promise.resolve({ data: [] as PositionRow[] }),
    userIds.length ? auth.db.from('user_progress').select('user_id, lesson_id, completed_at').eq('course_id', courseId).in('user_id', userIds) : Promise.resolve({ data: [] as { user_id: string; lesson_id: string; completed_at: string }[] }),
  ])

  const names = new Map((profiles ?? []).map((p) => [p.id, p.full_name || 'Sin nombre']))
  const done = new Map((progress ?? []).map((p) => [`${p.user_id}:${p.lesson_id}`, p.completed_at]))
  const pos = new Map(((positions ?? []) as PositionRow[]).map((p) => [`${p.user_id}:${p.lesson_id}`, p]))

  const students = userIds.map((userId) => {
    const rows = lessons.map((lesson) => {
      const p = pos.get(`${userId}:${lesson.id}`)
      const duration = p?.duration_seconds ?? 0
      const max = Math.max(p?.max_seconds ?? 0, p?.seconds ?? 0)
      return {
        lesson_id: lesson.id,
        watched_seconds: p?.watched_seconds ?? 0,
        max_seconds: max,
        duration_seconds: duration,
        // Adelantó si dice que llegó más lejos de lo que realmente reprodujo.
        skipped: duration > 0 && (p?.watched_seconds ?? 0) + 30 < Math.min(max, duration) * 0.9,
        completed_at: done.get(`${userId}:${lesson.id}`) ?? null,
        last_seen: p?.updated_at ?? null,
      }
    })
    return {
      user_id: userId,
      name: names.get(userId) ?? 'Sin nombre',
      total_watched: rows.reduce((sum, r) => sum + r.watched_seconds, 0),
      completed: rows.filter((r) => r.completed_at).length,
      lessons: rows,
    }
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'))

  return json({
    course,
    lessons: lessons.map((l) => ({ id: l.id, title: l.title, type: l.type })),
    students,
  })
}
