import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../../lib/admin-auth'

export const prerender = false

// Boleto del propio usuario: siempre se filtra por su id, nunca se entrega el de otra persona.
export const GET: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, ['student', 'instructor', 'admin'])
  if (!auth.ok) return auth.response

  const { data, error } = await auth.db
    .from('enrollments')
    .select('id, order_id, ticket_code, events(id, title, start_date, end_date, location)')
    .eq('user_id', auth.userId)
    .eq('event_id', params.eventId as string)
    .in('status', ['activo', 'completado'])
    .limit(1)

  if (error) {
    console.error('[boleto]', error.message)
    return json({ error: 'No se pudo cargar tu boleto.' }, 500)
  }
  const enrollment = data?.[0] as any
  if (!enrollment?.events) return json({ error: 'No estás inscrito en este evento.' }, 404)
  if (!enrollment.ticket_code) return json({ error: 'Tu boleto todavía no está disponible.' }, 500)

  const [{ data: days }, { data: order }] = await Promise.all([
    auth.db.from('checkins').select('check_in_date').eq('enrollment_id', enrollment.id),
    enrollment.order_id
      ? auth.db.from('orders').select('metadata').eq('id', enrollment.order_id).eq('user_id', auth.userId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])

  return json({
    data: {
      ticket_code: enrollment.ticket_code,
      seat_label: typeof order?.metadata?.seat_label === 'string' ? order.metadata.seat_label : null,
      event: enrollment.events,
      days_attended: (days ?? []).length,
    },
  })
}
