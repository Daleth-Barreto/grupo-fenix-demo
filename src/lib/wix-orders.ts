import { timingSafeEqual } from 'node:crypto'

type WixTicket = {
  ticketNumber: string; name?: string; checkInUrl?: string; ticketPdfUrl?: string
  canceled?: boolean; archived?: boolean; anonymized?: boolean; checkIn?: {created?: string}
  orderNumber?: string; orderStatus?: string
  seat?: {rowLabel?: string; seatLabel?: string}
}
type WixOrder = {
  reservationId?:string
  orderNumber: string; eventId: string; status: string; email?: string; confirmed?: boolean
  archived?: boolean; anonymized?: boolean; tickets?: WixTicket[]
}
export type WixConfig = {apiKey:string; siteId:string; events:Record<string,string>}
type Reservation = {
  id:string; status:string
  tickets?:{eventId:string;ticketInfo?:{seatId?:string;seatInfo?:WixTicket['seat']}}[]
}

function reader(config:WixConfig,request:typeof fetch,signal:AbortSignal) {
  return async (path:string) => {
    const response = await request('https://www.wixapis.com/events/v1/'+path,{
      headers:{Authorization:config.apiKey,'wix-site-id':config.siteId},
      cache:'no-store',redirect:'error',signal,
    })
    if (!response.ok) throw Error('Wix Events '+response.status)
    return response.json()
  }
}

// No emparejar por la posición de los boletos en el arreglo.
async function setSeats(order:WixOrder,read:ReturnType<typeof reader>) {
  if (!order.reservationId || !/^[a-f0-9-]{36}$/i.test(order.reservationId)) return
  const {ticketReservation:r} = await read('ticket-reservations/'+order.reservationId) as {ticketReservation?:Reservation}
  if (!r || r.id!==order.reservationId || r.status!=='CONFIRMED') return
  const lines=(r.tickets ?? []).filter(l=>l.eventId===order.eventId && l.ticketInfo?.seatId)
  const matches = new Map<string,WixTicket['seat']>()
  for (const {ticketInfo:seat} of lines.slice(0,12)) {
    if (!seat?.seatId || !seat.seatInfo?.seatLabel || !seat.seatInfo.rowLabel) continue
    const query=new URLSearchParams({eventId:order.eventId,orderNumber:order.orderNumber,seatId:seat.seatId})
    const {tickets}=await read('tickets?'+query) as {tickets?:WixTicket[]}
    if (tickets?.length!==1 || tickets[0].orderNumber!==order.orderNumber) continue
    const number=tickets[0].ticketNumber
    matches.set(number,matches.has(number)?undefined:seat.seatInfo)
  }
  for (const ticket of order.tickets ?? []) {
    const seat=matches.get(ticket.ticketNumber)
    if (seat) ticket.seat=seat
  }
}

export function automationOrder(input:unknown,secret:string):string|null {
  if (!input || typeof input!=='object' || secret.length<32) return null
  const body=('data' in input ? input.data : input) as {secret?:unknown;orderNumber?:unknown}|null
  if (typeof body?.secret!=='string') return null
  const a=Buffer.from(body.secret), b=Buffer.from(secret)
  if (a.length!==b.length || !timingSafeEqual(a,b)) return null
  const id=typeof body.orderNumber==='string'?body.orderNumber.trim():''
  return /^[\w-]{1,36}$/.test(id)?id:''
}

export async function verifyWixOrder(config:WixConfig,orderNumber:string,request=fetch) {
  const query=new URLSearchParams({orderNumber,status:'PAID'})
  for (const id of Object.keys(config.events)) query.append('eventId',id)
  for (const field of ['DETAILS','TICKETS','FORM']) query.append('fieldset',field)
  const {orders}=await reader(config,request,AbortSignal.timeout(10000))('orders?'+query) as {orders?:WixOrder[]}
  const exact=orders?.filter(o=>o.orderNumber===orderNumber && config.events[o.eventId])
  if (exact?.length!==1) return null
  const order=exact[0]
  if (!order.email || !ownedTickets([order],order.email,config.events).length) return null
  return {email:order.email.trim().toLowerCase(),event:config.events[order.eventId],orderNumber}
}

function originalPdf(value?:string) {
  if (!value) return
  try {
    const url = new URL(value)
    if (url.origin === 'https://apps.wix.com' && url.pathname.startsWith('/events/doc/tickets/') &&
        !url.username && !url.password) return url.href
  } catch { /* No abrir enlaces mal formados. */ }
}

export function ownedTickets(orders:WixOrder[], email:string, events:Record<string,string>) {
  const buyer = email.trim().toLowerCase()
  if (!buyer) return []
  return orders.flatMap(order => {
    if (!Object.prototype.hasOwnProperty.call(events,order.eventId) || order.status !== 'PAID' || order.confirmed === false ||
        order.archived || order.anonymized || order.email?.trim().toLowerCase() !== buyer) return []
    return (order.tickets ?? []).flatMap(t => {
      if (!t.ticketNumber || t.canceled || t.archived || t.anonymized ||
          (t.orderStatus && t.orderStatus !== 'PAID') ||
          (t.orderNumber && t.orderNumber !== order.orderNumber)) return []
      const qr = t.checkInUrl
      if (!qr || qr !== 'https://www.wixevents.com/check-in/'+t.ticketNumber+','+order.eventId) return []
      const seat = t.seat?.rowLabel && t.seat.seatLabel
        ? 'Fila '+t.seat.rowLabel+' · Asiento '+t.seat.seatLabel : ''
      return [{
        code:t.ticketNumber, event:events[order.eventId], checkInUrl:qr, pdf:originalPdf(t.ticketPdfUrl),
        place:[t.name,seat].filter(Boolean).join(' · ') || 'Entrada', used:!!t.checkIn?.created,
      }]
    })
  })
}

// Consultar el estado actual evita conservar códigos de entradas anuladas en el dispositivo.
export async function fetchWixTickets(config:WixConfig, email:string, request=fetch) {
  if (!email.trim() || !Object.keys(config.events).length) return []
  const signal = AbortSignal.timeout(12000)
  const read=reader(config,request,signal)
  const orders:WixOrder[] = []
  for (let page=0;page<10;page++) {
    const params = new URLSearchParams({searchPhrase:email,status:'PAID',limit:'50',offset:String(orders.length)})
    for (const id of Object.keys(config.events)) params.append('eventId',id)
    for (const field of ['DETAILS','TICKETS','FORM']) params.append('fieldset',field)
    const result = await read('orders?'+params) as {orders?:WixOrder[];total?:number}
    if (!result.orders?.length) break
    orders.push(...result.orders)
    if (orders.length >= (result.total ?? orders.length)) break
  }
  const paid=orders.filter(o=>ownedTickets([o],email,config.events).length)
  // Si la cuenta solo autoriza pedidos, el QR y PDF siguen disponibles.
  const seats=reader(config,request,AbortSignal.timeout(6000))
  await Promise.allSettled(paid.slice(-5).map(o=>setSeats(o,seats)))
  const tickets = ownedTickets(paid,email,config.events)
  return [...new Map(tickets.map(t=>[t.checkInUrl,t])).values()]
}
