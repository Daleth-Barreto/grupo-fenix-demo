import type { APIRoute } from 'astro'
import { json, requireRole } from '../../../lib/admin-auth'
import { wixEventUrl } from '../../../lib/wix-event'

export const prerender = false
let busy = false
export const POST: APIRoute = async ({request,locals}) => {
  const auth = await requireRole(request,locals,['admin','instructor'])
  if (!auth.ok) return auth.response
  const body = await request.json().catch(()=>null) as {url?:unknown} | null
  const url = wixEventUrl(body?.url)
  if (!url) return json({error:'Pega la ficha de un evento de Grupo Fénix.'},400)
  if (busy) return json({error:'Hay una importación en curso. Inténtalo en unos segundos.'},429)
  busy = true
  try {
    const {readWixPlan} = await import('../../../lib/wix-plan')
    const response = json(await readWixPlan(url))
    response.headers.set('Cache-Control','private, no-store')
    return response
  } catch (error) {
    console.error('Importación de plano Wix',error instanceof Error ? error.message.slice(0,220) : 'Error')
    return json({error:'Wix no entregó el plano. Comprueba que «Seleccionar entradas» abra el mapa y vuelve a intentar.'},502)
  } finally { busy = false }
}
