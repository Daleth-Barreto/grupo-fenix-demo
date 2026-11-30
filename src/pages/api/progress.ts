import type { APIRoute } from 'astro'

export const prerender = false
import { requireRole, json } from '../../lib/admin-auth'
import { hasCourseAccess } from '../../lib/course-access'
import type { SupabaseClient } from '@supabase/supabase-js'

const ROLES = ['student', 'instructor', 'admin'] as const
const END_MARGIN = 5

// Una lección de video solo se completa si se vio hasta el final sin adelantar.
async function watchedWholeVideo(db: SupabaseClient, userId: string, lessonId: string): Promise<boolean> {
  const { data: lesson } = await db.from('lessons').select('type, video_url').eq('id', lessonId).maybeSingle()
  if (!lesson || lesson.type !== 'video' || !lesson.video_url) return true
  const { data: position, error } = await db.from('lesson_positions').select('*').eq('user_id', userId).eq('lesson_id', lessonId).maybeSingle()
  if (error) return false
  const row = (position ?? {}) as { max_seconds?: number; duration_seconds?: number }
  // Sin la columna (el SQL aún no se corre) no se puede comprobar: se deja pasar como antes.
  if (position && row.max_seconds === undefined) return true
  return (row.duration_seconds ?? 0) > 0 && (row.max_seconds ?? 0) >= (row.duration_seconds ?? 0) - END_MARGIN
}

// Lista las lecciones completadas del usuario, en un curso o en todos.
export const GET: APIRoute = async ({ request, locals, url }) => {
  const auth = await requireRole(request, locals, [...ROLES])
  if (!auth.ok) return auth.response

  let query = auth.db
    .from('user_progress')
    .select('course_id, lesson_id')
    .eq('user_id', auth.userId)

  const courseId = url.searchParams.get('course_id')
  if (courseId) query = query.eq('course_id', courseId)

  const { data, error } = await query
  if (error) return json({ error: error.message }, 500)

  const rows = (data ?? []) as Array<{ course_id: string; lesson_id: string }>
  return json({ lesson_ids: rows.map((r) => r.lesson_id), rows })
}

// Marca o desmarca una lección. El usuario solo puede tocar su propio progreso.
export const POST: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, [...ROLES])
  if (!auth.ok) return auth.response

  try {
    const body: any = await request.json()
    const courseId = typeof body?.course_id === 'string' ? body.course_id : ''
    const lessonId = typeof body?.lesson_id === 'string' ? body.lesson_id : ''
    const completed = body?.completed === true

    if (!courseId || !lessonId) return json({ error: 'course_id y lesson_id requeridos' }, 400)
    if (!(await hasCourseAccess(auth.db, auth.userId, auth.role, courseId))) {
      return json({ error: 'No estás inscrito en este curso.' }, 403)
    }

    if (completed && !(await watchedWholeVideo(auth.db, auth.userId, lessonId))) {
      return json({ error: 'Termina de ver el video para completar la lección.' }, 409)
    }

    if (completed) {
      const { error } = await auth.db
        .from('user_progress')
        .upsert({ user_id: auth.userId, course_id: courseId, lesson_id: lessonId }, { onConflict: 'user_id,lesson_id' })
      if (error) return json({ error: error.message }, 500)
    } else {
      const { error } = await auth.db
        .from('user_progress')
        .delete()
        .eq('user_id', auth.userId)
        .eq('lesson_id', lessonId)
      if (error) return json({ error: error.message }, 500)
    }

    return json({ ok: true, completed })
  } catch (e: any) {
    return json({ error: e.message }, 400)
  }
}
