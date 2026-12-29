import type { APIRoute } from 'astro'
import { json, requireRole } from '../../../lib/admin-auth'
import { wixEventUrl } from '../../../lib/wix-event'
import { planoDesdeWix } from '../../../lib/plano-wix'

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
    // Se entrega ya convertido al formato propio: plano, precios por zona y lugares vendidos en Wix.
    const response = json(planoDesdeWix(await readWixPlan(url)))
    response.headers.set('Cache-Control','private, no-store')
    return response
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    console.error('Importación de plano Wix',message.slice(0,220) || 'Error')
    // Los errores del convertidor ya están escritos para el admin.
    if (/plano de Wix|Wix no|Revisa|aforo|disponibilidad|fila de Wix/i.test(message)) return json({error:message},422)
    return json({error:'Wix no entregó el plano. Comprueba que «Seleccionar entradas» abra el mapa y vuelve a intentar.'},502)
  } finally { busy = false }
}
