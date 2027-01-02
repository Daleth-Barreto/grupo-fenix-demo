import type { APIRoute } from 'astro'

export const prerender = false
import { requireRole, json, errorBase, pickFields } from '../../../../lib/admin-auth'
import { getEnv } from '../../../../lib/server-env'
import { wixEventUrl } from '../../../../lib/wix-event'

const EVENT_FIELDS = [
  'title', 'slug', 'description', 'category', 'modality', 'start_date', 'end_date',
  'location', 'price', 'hours', 'featured', 'cover_image',
  'includes', 'venue_name', 'venue_description', 'venue_image', 'published', 'wix_event_url', 'seatjs_enabled',
]

export const GET: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response

  const { data, error } = await auth.db
    .from('events')
    .select('*')
    .eq('id', params.id)
    .single()

  if (error) return errorBase(error)
  return json({ data })
}

export const PUT: APIRoute = async ({ params, request, locals }) => {
  const auth = await requireRole(request, locals, ['admin', 'instructor'])
  if (!auth.ok) return auth.response

  try {
    const body = pickFields(await request.json(), EVENT_FIELDS)
    if (body.seatjs_enabled === true) {
      if (body.wix_event_url) return json({error:'Selecciona un solo canal de venta.'},400)
      body.wix_event_url=null
      const { data, error } = await auth.db.rpc('fenix_seatjs', {
        token: getEnv('SEATJS_SERVER_KEY'), operation: 'load', eid: params.id,
      })
      if (error || !data?.design) return json({error:'Todavía no hay un plano guardado. Ábrelo con «Diseñar auditorio o subir foto», guárdalo y desde ahí activa la venta.'},400)
    }
    if (Object.prototype.hasOwnProperty.call(body, 'wix_event_url')) {
      const value = body.wix_event_url
      const normalized = wixEventUrl(value)
      if (value != null && value !== '' && !normalized) return json({ error: 'Usa el enlace público de un evento de eventosgrupofenix.com.' }, 400)
      body.wix_event_url = normalized ?? null
      if (normalized) body.seatjs_enabled=false
    }
    const { data, error } = await auth.db
      .from('events')
      .update(body)
      .eq('id', params.id)
      .select()
      .single()

    if (error?.message.includes('Canal con pedidos activos')) return json({error:'No puedes cambiar de boletera mientras haya apartados o ventas en el plano.'},409)
    if (error) return errorBase(error)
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

  if (error) return errorBase(error)
  return json({ data })
}
