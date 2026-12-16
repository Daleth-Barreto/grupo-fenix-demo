import type { APIRoute } from 'astro'

export const prerender = false
import { requireRole, json, pickFields } from '../../../../lib/admin-auth'
import { wixEventUrl } from '../../../../lib/wix-event'

const EVENT_FIELDS = [
  'title', 'slug', 'description', 'category', 'modality', 'start_date', 'end_date',
  'location', 'price', 'hours', 'featured', 'cover_image',
  'includes', 'venue_name', 'venue_description', 'venue_image', 'published', 'wix_event_url',
]

export const GET: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response

  const { data, error } = await auth.db
    .from('events')
    .select('*')
    .eq('id', params.id)
    .single()

  if (error) return json({ error: error.message }, 500)
  return json({ data })
}

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response

  try {
    const body = pickFields(await request.json(), EVENT_FIELDS)
    if (Object.prototype.hasOwnProperty.call(body, 'wix_event_url')) {
      const value = body.wix_event_url
      const normalized = wixEventUrl(value)
      if (value != null && value !== '' && !normalized) return json({ error: 'Usa el enlace público de un evento de eventosgrupofenix.com.' }, 400)
      body.wix_event_url = normalized ?? null
    }
    const { data, error } = await auth.db
      .from('events')
      .update(body)
      .eq('id', params.id)
      .select()
      .single()

    if (error) return json({ error: error.message }, 500)
    return json({ data })
  } catch (e: any) {
    return json({ error: e.message }, 400)
  }
}

export const DELETE: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response

  const { data, error } = await auth.db
    .from('events')
    .delete()
    .eq('id', params.id)
    .select()
    .single()

  if (error) return json({ error: error.message }, 500)
  return json({ data })
}
