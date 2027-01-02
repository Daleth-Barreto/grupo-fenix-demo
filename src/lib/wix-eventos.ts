// Sincronización de congresos: Wix Events (fuente de verdad) → tabla events de la app.
import { createClient } from '@supabase/supabase-js'
import { getEnv } from './server-env'
import { leerCatalogo } from './wix-catalogo'
import { type ResultadoSync } from './wix-eventos-datos'

export { avisoValido } from './wix-eventos-datos'
const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i

function credenciales() {
  const siteId = getEnv('WIX_SITE_ID').trim()
  const apiKey = getEnv('WIX_API_KEY').trim()
  return apiKey && UUID.test(siteId) ? { siteId, apiKey } : null
}

/** Lee de Wix los eventos publicados que no han terminado (y los cancelados, para ocultarlos). */
export async function leerEventosWix(request: typeof fetch = fetch) {
  const cred = credenciales()
  if (!cred) throw Error('Falta configurar WIX_SITE_ID o WIX_API_KEY.')
  return leerCatalogo(cred,request,async url=>{
    const {readWixPlan}=await import('./wix-plan')
    return readWixPlan(url)
  })
}

/** Lee Wix y aplica los cambios en la base. Lo usan el botón del admin, el cron y la automatización de Wix. */
export async function sincronizarWix(request: typeof fetch = fetch): Promise<ResultadoSync> {
  const token = getEnv('SEATJS_SERVER_KEY')
  if (!token) throw Error('Falta SEATJS_SERVER_KEY en el servidor.')
  const eventos = await leerEventosWix(request)
  const links=JSON.parse(getEnv('WIX_EVENT_MAP')||'{}') as Record<string,string>
  const items=eventos.map(e=>({...e,app_id:UUID.test(links[e.wix_event_id])?links[e.wix_event_id]:undefined}))
  const db = createClient(getEnv('PUBLIC_SUPABASE_URL'), getEnv('PUBLIC_SUPABASE_ANON_KEY'), { auth: { persistSession: false } })
  const { data, error } = await db.rpc('fenix_wix_events_sync', { token, items })
  if (error) throw Error('No se pudo guardar la sincronización: ' + error.message)
  const avisos=eventos.filter(e=>e.aviso).map(e=>e.title+' · '+e.aviso)
  for (const title of data.revisar ?? []) avisos.push(title+' · Revisa el vínculo con Wix. Se omitió la sincronización para evitar duplicados.')
  return { avisos, ...(data as Omit<ResultadoSync, 'leidos'|'avisos'>), leidos: eventos.length }
}

