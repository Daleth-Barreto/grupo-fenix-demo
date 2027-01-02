import { randomUUID } from 'node:crypto'
import { tarifasVisibles } from './wix-catalogo.ts'
import { desgloseWix } from './wix-precios.ts'
import { WixProblem } from './wix-reservas.ts'
import { mxn } from './wix-review.ts'
import type { WixConfig } from './wix-orders.ts'

type Definition = Parameters<typeof tarifasVisibles>[0][number] & {
  limitPerCheckout?:number
}
type Item = {id:string; option:string; quantity:number; cents:number}
type Line = {ticketDefinitionId:string;quantity:number;ticketInfo?:{pricingOptionId:string}}
type Reservation = {id:string;status:string;expirationDate:string;tickets:(Line & {
  eventId:string;price:{currency:string;value:string}
})[]}
const uuid=/^[a-f0-9-]{36}$/i
const key=(line:Line)=>line.ticketDefinitionId+':'+(line.ticketInfo?.pricingOptionId||'')

export function prepararEntradas(eventId:string, definitions:Definition[], cart:Item[]) {
  if(!Array.isArray(cart)||!cart.length||cart.length>8) throw new WixProblem('Elige de 1 a 8 entradas.',400)
  const tarifas=tarifasVisibles(definitions,eventId)
  const items:{id:string;label:string;cents:number}[]=[]
  const counts=new Map<string,number>()
  const seen=new Set<string>()
  let comision=0
  const lines=cart.map(item=>{
    if(!item||!Number.isInteger(item.quantity)||item.quantity<1||item.quantity+items.length>8)
      throw new WixProblem('Elige de 1 a 8 entradas.',400)
    const t=tarifas.find(t=>t.id===item.id)
    const d=definitions.find(d=>d.eventId===eventId&&d.id===item.id)
    if(!d||!t||t.status!=='SALE_STARTED')throw new WixProblem('Esta tarifa ya no está disponible. Actualiza la ficha.')
    const count=(counts.get(t.id)??0)+item.quantity
    if(d.limitPerCheckout && count>d.limitPerCheckout)throw new WixProblem('Máximo '+d.limitPerCheckout+' entradas para '+t.name+'.')
    counts.set(t.id,count)
    const line:Line={ticketDefinitionId:t.id,quantity:item.quantity}
    let price=t.price,label=t.name
    if(t.options?.length){
      const matches=d.pricingMethod?.pricingOptions?.optionDetails?.filter(o=>o.name===item.option)
      const id=matches?.[0]?.optionId
      if(matches?.length!==1||!id||!uuid.test(id))throw new WixProblem('Revisa la opción de entrada.')
      line.ticketInfo={pricingOptionId:id}
      price=t.options.find(o=>o.name===item.option)?.price??null
      if(item.option!==t.name)label+=' · '+item.option
    }else if(item.option!=='')throw new WixProblem('Opción no disponible.')
    const amount=desgloseWix([{precio:price,comision:t.fee}])
    if(!amount||amount.total!==item.cents||!amount.base)throw new WixProblem('Cambió la tarifa. Actualiza la ficha antes de continuar.')
    const id=key(line)
    if(seen.has(id))throw new WixProblem('Entrada duplicada.',400)
    seen.add(id)
    comision+=amount.cargo*item.quantity
    for(let n=0;n<item.quantity;n++)items.push({id,label,cents:amount.base})
    return line
  })
  return {lines,items,comision}
}

export async function reservarEntradas(config:WixConfig,eventId:string,url:string,buyer:string,cart:Item[],
  run:(op:string,args:Record<string,unknown>)=>Promise<any>,request=fetch){
  const headers={Authorization:config.apiKey,'wix-site-id':config.siteId,'Content-Type':'application/json'}
  const call=(path:string,body?:object)=>request('https://www.wixapis.com/'+path,{
    headers,method:body?'POST':'GET',body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
  })
  const response=await call('events-ticket-definitions/v3/ticket-definitions/query',{
    query:{filter:{eventId:{$eq:eventId}},paging:{limit:100}}
  })
  if(!response.ok)throw new WixProblem('No pudimos verificar las tarifas. Intenta de nuevo.',503)
  const {ticketDefinitions}=await response.json() as {ticketDefinitions:Definition[]}
  const {items,lines,comision}=prepararEntradas(eventId,ticketDefinitions,cart)
  const attempt=randomUUID()
  const seats=items.map(i=>i.id).sort()
  const pending=await run('wix_simple_begin',{buyer,attempt,url,seats})
  const own=pending.attempt===attempt
  const clear=()=>run('wix_clear',{buyer,attempt:pending.attempt})
  if(!own&&!uuid.test(pending.reservation))throw new WixProblem('Estamos preparando tu apartado. Espera unos segundos.',429)
  const endpoint='events/v1/ticket-reservations'
  const result=own ? await call(endpoint,{ticketReservation:{tickets:lines}}) : await call(endpoint+'/'+pending.reservation)
  if(!result.ok){
    if(own&&result.status<500)await clear()
    throw new WixProblem('No fue posible apartar esas entradas. Revisa la cantidad y vuelve a intentar.')
  }
  const {ticketReservation:r}=await result.json() as {ticketReservation:Reservation}
  if(!r||!uuid.test(r.id)||(!own&&r.id!==pending.reservation))throw new WixProblem('Respuesta de Wix incompleta.')
  if(r.status!=='PENDING'||!(Date.parse(r.expirationDate)>Date.now())){
    if(['CONFIRMED','CANCELED','CANCELED_MANUALLY','EXPIRED'].includes(r.status))await clear()
    throw new WixProblem(r.status==='CONFIRMED'?'Ya completaste el pedido. Consulta Mis boletos.':'El apartado venció. Vuelve a intentarlo.')
  }
  if(!own&&JSON.stringify(pending.seats)!==JSON.stringify(seats))
    throw new WixProblem('Ya tienes un apartado activo. Retoma la selección anterior o espera a que venza.')
  const valid=r.tickets?.length===lines.length&&lines.every(l=>r.tickets.some(t=>t.eventId===eventId&&
    key(l)===key(t)&&t.quantity===l.quantity&&mxn(t.price)===items.find(i=>i.id===key(l))?.cents))
  if(!valid){
    if(own && (await call(endpoint+'/'+r.id+'/cancel',{})).ok)await clear()
    throw new WixProblem('Wix devolvió una tarifa distinta. Actualiza la ficha.')
  }
  if(own)await run('wix_attach',{buyer,attempt,reservation:r.id,expires:r.expirationDate})
  return {items,comision,id:r.id,expires:r.expirationDate,url:url.replace(/\/$/,'')+'/ticket-form?reservationId='+r.id}
}
