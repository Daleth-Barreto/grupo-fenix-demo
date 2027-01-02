import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../../lib/admin-auth'
import { getEvent } from '../../../../lib/catalog'
import { seatStore } from '../../../../lib/seat-orders'
import { wixConfig } from '../../../../lib/wix-config'
import { wixEventUrl } from '../../../../lib/wix-event'
import { reservarEntradas } from '../../../../lib/wix-entradas'
import { WixProblem } from '../../../../lib/wix-reservas'
import { reviewWix } from '../../../../lib/wix-review'
import { isEventPast } from '../../../../utils/format'

export const prerender = false

export const POST:APIRoute=async({params,request,locals})=>{
  const auth=await requireRole(request,locals,['student','instructor','admin'])
  if(!auth.ok)return auth.response
  if(!auth.emailVerified||!auth.email)return json({error:'Verifica tu correo antes de reservar.'},403)
  const cart=await request.json().catch(()=>null)
  if(!Array.isArray(cart)||!cart.length||cart.length>8)return json({error:'Selección inválida.'},400)
  try{
    const id=params.id!
    const [event,config]=await Promise.all([getEvent(id),wixConfig()])
    const wid=Object.keys(config?.events??{}).find(key=>config?.events[key]===id)
    const url=wixEventUrl(event?.wix_event_url)
    if(!event||event.seatjs_enabled||!config||!wid||!url||isEventPast(event.date_end))
      return json({error:'Este congreso no admite esta reserva.'},409)
    const result=await reservarEntradas(config,wid,url,auth.userId,cart,seatStore(id))
    const review=await reviewWix(config,wid,result.id,auth.email,result.items)
    return json({review:{...review,comision:result.comision},url:result.url,expires:result.expires})
  }catch(e){
    if(e instanceof WixProblem)return json({error:e.message},e.status)
    return json({error:'No pudimos confirmar el apartado. Vuelve a intentarlo con la misma selección.'},503)
  }
}
