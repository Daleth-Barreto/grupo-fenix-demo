// Sincronización de congresos: Wix Events (fuente de verdad) → tabla events de la app.
import { createClient } from '@supabase/supabase-js'
import { getEnv } from './server-env'
import { eventoDesdeWix, type EventoWix, type ResultadoSync } from './wix-eventos-datos'

export { avisoValido } from './wix-eventos-datos'
const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i

function credenciales() {
  const siteId = getEnv('WIX_SITE_ID').trim()
  const apiKey = getEnv('WIX_API_KEY').trim()
  return apiKey && UUID.test(siteId) ? { siteId, apiKey } : null
}

/** Lee de Wix los eventos publicados que no han terminado (y los cancelados, para ocultarlos). */
export async function leerEventosWix(request: typeof fetch = fetch): Promise<EventoWix[]> {
  const cred = credenciales()
  if (!cred) throw Error('Falta configurar WIX_SITE_ID o WIX_API_KEY.')
  const res = await request('https://www.wixapis.com/events/v3/events/query', {
    method: 'POST',
    headers: { Authorization: cred.apiKey, 'wix-site-id': cred.siteId, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      query: {
        filter: { status: { $in: ['UPCOMING', 'STARTED', 'CANCELED'] } },
        sort: [{ fieldName: 'dateAndTimeSettings.startDate', order: 'ASC' }],
        paging: { limit: 100 },
      },
      fields: ['DETAILS', 'URLS'],
      includeDrafts: false,
    }),
    signal: AbortSignal.timeout(20000),
  })
  if (res.status === 401 || res.status === 403) throw Error('La llave de Wix no tiene permiso para leer eventos.')
  if (!res.ok) throw Error('Wix respondió ' + res.status + ' al leer eventos.')
  const data = (await res.json()) as { events?: unknown[] }
  return (data.events ?? []).map(eventoDesdeWix).filter((e): e is EventoWix => e !== null)
}

/** Lee Wix y aplica los cambios en la base. Lo usan el botón del admin, el cron y la automatización de Wix. */
export async function sincronizarWix(request: typeof fetch = fetch): Promise<ResultadoSync> {
  const token = getEnv('SEATJS_SERVER_KEY')
  if (!token) throw Error('Falta SEATJS_SERVER_KEY en el servidor.')
  const eventos = await leerEventosWix(request)
  const db = createClient(getEnv('PUBLIC_SUPABASE_URL'), getEnv('PUBLIC_SUPABASE_ANON_KEY'), { auth: { persistSession: false } })
  const { data, error } = await db.rpc('fenix_wix_events_sync', { token, items: eventos })
  if (error) throw Error('No se pudo guardar la sincronización: ' + error.message)
  return { ...(data as Omit<ResultadoSync, 'leidos'>), leidos: eventos.length }
}

