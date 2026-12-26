import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ownedTickets,fetchWixTickets,automationOrder,verifyWixOrder} from '../src/lib/wix-orders.ts'

const email='persona@example.invalid'
const events={congreso:'local'}
const config={apiKey:'test',siteId:'site',events}
const ticket={ticketNumber:'ABC',checkInUrl:'https://www.wixevents.com/check-in/ABC,congreso',
  ticketPdfUrl:'https://apps.wix.com/events/doc/tickets/Ticket.pdf?request=test',name:'VIP'}
const order={orderNumber:'123',eventId:'congreso',status:'PAID',email,tickets:[ticket]}
test('conserva el contenido original del QR y enlaza el PDF de Wix',()=>{
  const [t]=ownedTickets([order],email.toUpperCase(),events)
  assert.equal(t.checkInUrl,ticket.checkInUrl)
  assert.equal(t.pdf,ticket.ticketPdfUrl)
  assert.equal(t.place,'VIP')
})
test('filtra compradores, pagos pendientes, códigos ajenos y cancelaciones',()=>{
  for(const patch of [{email:'otro@example.invalid'},{status:'PENDING'},{confirmed:false},{eventId:'otro'},
    {archived:true},{tickets:[{...ticket,canceled:true}]},{tickets:[{...ticket,ticketNumber:'XYZ'}]}]){
    assert.deepEqual(ownedTickets([{...order,...patch}],email,events),[])
  }
})
test('conserva asiento si está documentado en la respuesta y reconoce accesos registrados',()=>{
  const [t]=ownedTickets([{...order,tickets:[{...ticket,checkIn:{created:'2026-01-01'},seat:{rowLabel:'F',seatLabel:'20'}}]}],email,events)
  assert.equal(t.used,true)
  assert.equal(t.place,'VIP · Fila F · Asiento 20')
})
test('consulta por correo, pagina y evita duplicar boletos', async()=>{
  let calls=0
  const request=async(url,options)=>{
    calls++
    assert.equal(options.headers.Authorization,'test')
    assert.equal(options.headers['wix-site-id'],'site')
    assert.equal(new URL(url).searchParams.get('searchPhrase'),email)
    return Response.json({orders:[order],total:2})
  }
  const result=await fetchWixTickets(config,email,request)
  assert.equal(result.length,1)
  assert.equal(calls,2)
})
test('la automatización requiere secreto y un número de pedido',()=>{
  const secret='x'.repeat(40)
  assert.equal(automationOrder({data:{secret,orderNumber:'123'}},secret),'123')
  assert.equal(automationOrder({secret,orderNumber:'123'},secret),'123')
  assert.equal(automationOrder({secret:'otro',orderNumber:'123'},secret),null)
  assert.equal(automationOrder({secret,orderNumber:'../abc'},secret),'')
  assert.equal(automationOrder({secret:''},''),null)
})
test('el aviso solo toma el correo de una compra pagada y exacta',async()=>{
  const mock=orders=>async url=>{
    assert.equal(new URL(url).searchParams.get('orderNumber'),'123')
    return Response.json({orders})
  }
  assert.deepEqual(await verifyWixOrder(config,'123',mock([order])),{event:'local',orderNumber:'123',email})
  for(const patch of [{orderNumber:'456'},{status:'PENDING'},{eventId:'otro'},{tickets:[]}]){
    assert.equal(await verifyWixOrder(config,'123',mock([{...order,...patch}])),null)
  }
})
test('dos butacas en orden inverso se relacionan por número de boleto y no por posición',async()=>{
  const reservationId='12345678-1234-1234-1234-123456789abc'
  const tickets=[ticket,{...ticket,ticketNumber:'DEF',checkInUrl:ticket.checkInUrl.replace('ABC','DEF')}]
  const mock=async url=>{
    const u=new URL(url)
    if (u.pathname.endsWith('/orders'))return Response.json({orders:[{...order,reservationId,tickets}]})
    if(u.pathname.endsWith(reservationId))return Response.json({ticketReservation:{
      id:reservationId,status:'CONFIRMED',tickets:['21','20'].map(seatId=>({eventId:'congreso',ticketInfo:{seatId,seatInfo:{rowLabel:'F',seatLabel:seatId}}})),
    }})
    return Response.json({tickets:[{orderNumber:'123',ticketNumber:u.searchParams.get('seatId')==='20'?'ABC':'DEF'}]})
  }
  const cards=await fetchWixTickets(config,email,mock)
  assert.equal(cards[0].place,'VIP · Fila F · Asiento 20')
  assert.equal(cards[1].place,'VIP · Fila F · Asiento 21')
  const partial=await fetchWixTickets(config,email,async url=>url.includes('/orders?')?mock(url):new Response(null,{status:403}))
  assert.equal(partial[0].place,'VIP')
  assert.equal(partial[0].checkInUrl,ticket.checkInUrl)
})
