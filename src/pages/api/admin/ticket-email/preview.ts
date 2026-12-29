import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../../lib/admin-auth'
import { getEvent, listTickets } from '../../../../lib/catalog'
import { ticketEmailHtml } from '../../../../lib/ticket-email'
import { appUrl } from '../../../../lib/email'
import { formatDateRange } from '../../../../utils/format'

export const prerender = false

// Vista previa del correo del boleto de un evento, con datos de ejemplo del asistente.
export const GET: APIRoute = async ({ request, locals, url }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response
  // Con la sesión del admin, para que también funcione en borradores.
  const event = await getEvent(url.searchParams.get('event_id') ?? '', auth.db)
  if (!event) return json({ error: 'Evento no encontrado.' }, 404)
  const [ticket] = await listTickets(event.id, false, auth.db)
  const html = ticketEmailHtml({
    siteUrl: appUrl('', url.origin),
    attendee: 'Nombre del asistente',
    eventTitle: event.title,
    dateText: formatDateRange(event.date_start, event.date_end),
    location: event.location,
    venue: event.venue_name,
    ticketName: ticket?.name ?? null,
    price: ticket ? ticket.price : null,
    orderDate: new Date(),
    ticketCode: '00000000-0000-4000-8000-000000000000',
    coverImage: event.image_url,
  })
  return json({ html })
}
