type WixTicket = {
  ticketNumber: string; name?: string; checkInUrl?: string; ticketPdfUrl?: string
  canceled?: boolean; archived?: boolean; anonymized?: boolean; checkIn?: {created?: string}
  orderNumber?: string; orderStatus?: string
  seat?: {rowLabel?: string; seatLabel?: string}
}
type WixOrder = {
  orderNumber: string; eventId: string; status: string; email?: string; confirmed?: boolean
  archived?: boolean; anonymized?: boolean; tickets?: WixTicket[]
}
export type WixConfig = {appId:string; secret:string; instance:string; events:Record<string,string>}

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
  const token = await request('https://www.wixapis.com/oauth2/token',{
    method:'POST', cache:'no-store', redirect:'error', signal, headers:{'Content-Type':'application/json'},
    body:JSON.stringify({grant_type:'client_credentials',client_id:config.appId,
      client_secret:config.secret,instance_id:config.instance}),
  })
  if (!token.ok) throw Error('Wix OAuth')
  const {access_token} = await token.json() as {access_token?:string}
  if (!access_token) throw Error('Wix OAuth')
  const orders:WixOrder[] = []
  for (let page=0;page<10;page++) {
    const params = new URLSearchParams({searchPhrase:email,status:'PAID',limit:'50',offset:String(orders.length)})
    for (const id of Object.keys(config.events)) params.append('eventId',id)
    for (const field of ['DETAILS','TICKETS','FORM']) params.append('fieldset',field)
    const res = await request('https://www.wixapis.com/events/v1/orders?'+params,{
      headers:{Authorization:access_token},cache:'no-store',redirect:'error',signal,
    })
    if (!res.ok) throw Error('Wix Events')
    const result = await res.json() as {orders?:WixOrder[];total?:number}
    if (!result.orders?.length) break
    orders.push(...result.orders)
    if (orders.length >= (result.total ?? orders.length)) break
  }
  const tickets = ownedTickets(orders,email,config.events)
  return [...new Map(tickets.map(t=>[t.checkInUrl,t])).values()]
}
