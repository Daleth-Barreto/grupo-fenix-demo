import type { APIRoute } from 'astro'

export const prerender = false
import { requireRole, json, pickFields } from '../../../../lib/admin-auth'
import { wixEventUrl } from '../../../../lib/wix-event'

const EVENT_FIELDS = [
  'title', 'slug', 'description', 'category', 'modality', 'start_date', 'end_date',
  'location', 'price', 'hours', 'featured', 'cover_image',
  'includes', 'venue_name', 'venue_description', 'venue_image', 'published', 'wix_event_url',
]

export const GET: APIRoute = async ({ request, locals }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response

  const { data, error } = await auth.db
    .from('events')
    .select('*')
    .order('created_at', { ascending: false })

  if (error) return json({ error: error.message }, 500)
  return json({ data })
}

export const POST: APIRoute = async ({ request, locals }) => {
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
    const row = { ...body, created_by: auth.userId }
    const { data, error } = await auth.db
      .from('events')
      .insert([row])
      .select()
      .single()

    if (error) return json({ error: error.message }, 500)
    return json({ data }, 201)
  } catch (e: any) {
    return json({ error: e.message }, 400)
  }
}
