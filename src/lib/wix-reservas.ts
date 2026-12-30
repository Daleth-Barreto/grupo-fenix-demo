import { randomUUID } from 'node:crypto'
import { expandirPlano, nombreAsiento, type Plano } from './plano.ts'
import { wixEventUrl } from './wix-event.ts'
import type { consultarWix } from './wix-disponibilidad.ts'
import type { WixConfig } from './wix-orders.ts'

type Source = Awaited<ReturnType<typeof consultarWix>>
type Selection = { seats: string[]; cents: number }
type Line = {ticketDefinitionId:string; quantity:number; ticketInfo:{seatId:string}}
type Reservation = {
  id:string; status:string; expirationDate:string
  tickets:(Line & {eventId:string; price:{value:string;currency:string}})[]
}
type Store=(operation:string,args:Record<string,unknown>)=>Promise<any>
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
export class WixProblem extends Error {
  readonly status:number
  constructor(message:string,status=409){super(message);this.status=status}
}

export function prepareSelection(plano:Plano, source:Source, blocked:Set<string>, selection:Selection){
  const ids=selection.seats
  if(!Array.isArray(ids)||!ids.length||ids.length>8||new Set(ids).size!==ids.length||
    ids.some(id=>typeof id!=='string'||!id||id.length>36)) throw new WixProblem('Selección inválida.',400)
  const seats=new Map(expandirPlano(plano).seats.map(s=>[s.id,s]))
  const amounts=new Map<string,number>()
  const tickets=ids.map(seatId=>{
    const s=seats.get(seatId)
    if(!s || blocked.has(seatId)) throw new WixProblem('Una de las butacas ya no está disponible.')
    const ticketDefinitionId=source.definitions[s.category]
    const amount=Math.round((source.prices[s.category]??0)*100)
    if(!uuid.test(ticketDefinitionId)||!Number.isSafeInteger(amount)||amount<1000) throw new WixProblem('Wix no ofrece esa tarifa.')
    amounts.set(seatId,amount)
    return {ticketDefinitionId,quantity:1,ticketInfo:{seatId}}
  })
  if([...amounts.values()].reduce((a,b)=>a+b,0)!==selection.cents) throw new WixProblem('El precio cambió. Revisa el total antes de continuar.')
  return {tickets,amounts}
}

export async function wixCheckout(opts:{
  config:WixConfig; event:string; buyer:string; revision:number; run:Store; source:Source
  plano:Plano; blocked:Set<string>; selection?:Selection; request?:typeof fetch
}){
  const {config,event,buyer,revision,run,source,plano,blocked,selection,request=fetch}=opts
  const eventId=source.wix.eventId
  const url=wixEventUrl(source.wix.sourceUrl)
  if(!url||!eventId||config.events[eventId]!==event) throw new WixProblem('El congreso no está vinculado a Wix.',503)
  const expected=selection && prepareSelection(plano,source,blocked,selection)
  const attempt=randomUUID()
  const pending=await run(selection?'wix_begin':'wix_lookup',{buyer,revision,attempt,seats:selection?.seats})
  const own=pending?.attempt===attempt
  const clear=()=>run('wix_clear',{buyer,attempt:pending.attempt})
  if(!own&&!pending?.reservation){
    if(!selection)return {}
    throw new WixProblem('Se está preparando tu reserva. Espera unos segundos.',429)
  }
  const resume=!own
  if(resume&&!uuid.test(pending.reservation)) throw new WixProblem('Reserva inválida.')
  if(own && selection!.seats.some(id=>source.wix.occupied.includes(id))){
    await clear()
    throw new WixProblem('Wix ya marcó uno de tus lugares como ocupado.')
  }
  const endpoint='https://www.wixapis.com/events/v1/ticket-reservations'
  const response=await request(endpoint+(resume?'/'+pending.reservation:''),{
    method:resume?'GET':'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000),
    headers:{Authorization:config.apiKey,'wix-site-id':config.siteId,'Content-Type':'application/json'},
    body:resume?undefined:JSON.stringify({ticketReservation:{tickets:expected!.tickets}})
  }).catch(()=>null)
  // Un fallo de red no implica que Wix haya rechazado el apartado. Evitar reintentos ciegos.
  if(!response||response.status>=500)throw new WixProblem('No pudimos confirmar la reserva en Wix. Espera antes de reintentar.',503)
  if(!response.ok){
    if(own)await clear()
    if([401,403].includes(response.status))throw new WixProblem('Wix no autorizó las reservas para este sitio.',503)
    if(response.status===429)throw new WixProblem('Wix pide esperar unos segundos.',429)
    throw new WixProblem('Wix no pudo confirmar esos lugares. Comprueba la disponibilidad.')
  }
  const data=await response.json().catch(()=>null) as {ticketReservation?:Reservation}|null
  const r=data?.ticketReservation
  if(!r||!uuid.test(r.id)||(resume&&r.id!==pending.reservation)) throw new WixProblem('Respuesta de Wix incompleta.',502)
  if(r.status!=='PENDING'||!(Date.parse(r.expirationDate)>Date.now())){
    if(resume && ['CONFIRMED','EXPIRED','CANCELED_MANUALLY','CANCELED'].includes(r.status))await clear()
    if(!selection)return {confirmed:r.status==='CONFIRMED'}
    throw new WixProblem(r.status==='CONFIRMED'?'Revisa tu compra en Mis boletos.':'La reserva ya no está vigente.')
  }
  if(!Array.isArray(r.tickets)) throw new WixProblem('Respuesta de Wix incompleta.',502)
  const ids:string[]=pending.seats
  const lines=expected??prepareSelection(plano,source,blocked,{seats:ids,cents:r.tickets.reduce((sum,t)=>sum+Math.round(Number(t.price?.value)*100),0)})
  if(resume&&selection&&(ids.length!==selection.seats.length||ids.some(id=>!selection.seats.includes(id))))
    throw new WixProblem('Ya tienes una reserva activa. Retómala o espera a que venza.')
  const valid=Array.isArray(r.tickets)&&r.tickets.length===lines.tickets.length&&lines.tickets.every(line=>
    r.tickets.some(t=>t.eventId===eventId && t.quantity===1 && t.ticketDefinitionId===line.ticketDefinitionId &&
      t.ticketInfo?.seatId===line.ticketInfo.seatId && t.price?.currency==='MXN' &&
      Math.round(Number(t.price.value)*100)===lines.amounts.get(line.ticketInfo.seatId)))
  if(!valid)throw new WixProblem('Wix devolvió lugares o precios diferentes. No se abrió el pago.')
  if(own)await run('wix_attach',{buyer,attempt,reservation:r.id,expires:r.expirationDate})
  const seats=new Map(expandirPlano(plano).seats.map(s=>[s.id,s]))
  const items=r.tickets.map(t=>{
    const id=t.ticketInfo.seatId
    return {id,label:nombreAsiento(plano,seats.get(id)!),cents:lines.amounts.get(id)!}
  })
  return {url:url+'/ticket-form?reservationId='+r.id,expires:r.expirationDate,items}
}
