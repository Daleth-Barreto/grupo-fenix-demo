import { itemRoutes, EVENT_TICKET } from '../../../../lib/admin-crud'

export const prerender = false
const routes = itemRoutes(EVENT_TICKET)
export const { GET, PUT } = routes
export const DELETE: typeof routes.DELETE = async (context) => {
  const response = await routes.DELETE(context)
  if (response.status !== 500) return response
  const body = await response.clone().json().catch(() => null) as { error?: string } | null
  return typeof body?.error === 'string' && body.error.includes('event_seats_ticket_id_fkey')
    ? Response.json({ error: 'Esta entrada está asociada a una zona. Retira la zona del mapa antes de eliminar el tipo.' }, { status: 409 })
    : response
}
