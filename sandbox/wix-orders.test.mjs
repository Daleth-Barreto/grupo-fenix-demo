import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ownedTickets,fetchWixTickets,automationOrder,verifyWixOrder} from '../src/lib/wix-orders.ts'
import {client,discover,draft,saveDraft,probe} from './wix-setup.mjs'

const email='persona@example.invalid'
const events={congreso:'local'}
const config={apiKey:'test',siteId:'site',events}
const ticket={ticketNumber:'ABC',checkInUrl:'https://www.wixevents.com/check-in/ABC,congreso',
  ticketPdfUrl:'https://apps.wix.com/events/doc/tickets/Ticket.pdf?request=test',name:'VIP'}
const order={orderNumber:'123',eventId:'congreso',status:'PAID',email,tickets:[ticket]}
test('las cortesías confirmadas aparecen en la cartera y pasan la verificación del aviso',async()=>{
  const free={...order,status:'FREE',confirmed:true,tickets:[{...ticket,orderStatus:'FREE'}]}
  const mock=async url=>{
    assert.deepEqual(new URL(url).searchParams.getAll('status'),['PAID','FREE'])
    return Response.json({orders:[free]})
  }
  const [card]=await fetchWixTickets(config,email,mock)
  assert.equal(card.complimentary,true)
  assert.equal(card.checkInUrl,ticket.checkInUrl)
  assert.equal((await verifyWixOrder(config,'123',mock)).email,email)
  for (const patch of [{confirmed:false},{confirmed:undefined},{email:'other@example.invalid'},
    {tickets:[{...ticket,orderStatus:'PAID'}]},{tickets:[{...ticket,canceled:true}]},{status:'OFFLINE_PENDING'}])
    assert.deepEqual(ownedTickets([{...free,...patch}],email,events),[])
})
test('conserva el contenido original del QR y enlaza el PDF de Wix',()=>{
  const [t]=ownedTickets([order],email.toUpperCase(),events)
  assert.equal(t.checkInUrl,ticket.checkInUrl)
  assert.equal(t.pdf,ticket.ticketPdfUrl)
  assert.equal(t.place,'VIP')
})
test('usa la butaca de cada ticketDetails y admite únicamente el dominio de descarga autorizado',async()=>{
  const url='https://events.wixapps.net/tickets/example'
  const tickets=['21','20'].map((seatLabel,i)=>({...ticket,
    ticketNumber:'ABC'+i,checkInUrl:ticket.checkInUrl.replace('ABC','ABC'+i),
    ticketDetails:{sectionLabel:'Platea',rowLabel:'F',seatLabel},
    ticketPdfUrl:i?url.replace('.net','.net.example.org'):url,
  }))
  let calls=0
  const cards=await fetchWixTickets(config,email,async()=>{
    calls++
    return Response.json({orders:[{...order,reservationId:'11111111-2222-3333-4444-555555555555',tickets}]})
  })
  assert.equal(calls,1)
  assert.deepEqual(cards.map(t=>t.place),['VIP · Platea · Fila F · Asiento 21','VIP · Platea · Fila F · Asiento 20'])
  assert.equal(cards[0].pdf,url)
  assert.equal(cards[1].pdf,undefined)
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
  assert.equal(automationOrder({secret,orderNumber:123},secret),'123')
  assert.equal(automationOrder({secret,orderNumber:1.1},secret),'')
  assert.equal(automationOrder({secret:'otro',orderNumber:'123'},secret),null)
  assert.equal(automationOrder({secret,orderNumber:'../abc'},secret),'')
  assert.equal(automationOrder({secret:''},''),null)
})

test('zona, mesa y asiento sin fila y sin duplicar el tipo de entrada',()=>{
  const seat={sectionLabel:'VIP',areaLabel:'Terraza',tableLabel:'3',seatLabel:'B'}
  const cards=ownedTickets([{...order,tickets:[{...ticket,seat},{...ticket,orderArchived:true}]}],email,events)
  assert.deepEqual(cards.map(t=>t.place),['VIP · Terraza · Mesa 3 · Asiento B'])
})

const uuid='11111111-2222-3333-4444-555555555555'
test('diagnóstico de una compra sin exponer datos de acceso',async()=>{
  const call=client({WIX_API_KEY:'key',WIX_SITE_ID:uuid},async(url,options)=>{
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'key')
    assert.equal(new URL(url).origin,'https://www.wixapis.com')
    return Response.json({orders:[{...order,eventId:uuid,tickets:[{...ticket,checkInUrl:ticket.checkInUrl.replace('congreso',uuid)}]}]})
  })
  assert.deepEqual(await probe(call,{[uuid]:'local'}),{pedidos:true,boletos:true,muestra:true,qr:true,pdf:true,reserva:false})
  const denied=client({WIX_API_KEY:'key',WIX_SITE_ID:uuid},async()=>new Response(email,{status:403}))
  await assert.rejects(probe(denied,{[uuid]:'local'}),{message:'Wix 403 en events/v1/orders'})
})

test('descubre los esquemas, valida sin publicar y bloquea un borrador con advertencias',async()=>{
  const catalog=await discover(async path=>path.includes('triggers')?
    {results:[{appId:uuid,triggerKey:'ticket-paid',payloadDataSchema:{properties:{orderNumber:{type:'string'}}}}]}:
    {actions:[{appId:uuid,actionKey:'http',inputSchema:{}}]})
  const spec={triggerAppId:uuid,triggerKey:'ticket-paid',actionAppId:uuid,actionKey:'http',
    orderPath:'orderNumber',inputMapping:{url:'$URL',method:'POST',body:{orderNumber:'$ORDER',secret:'$SECRET'}}}
  const secret='z'.repeat(40)
  assert.throws(()=>draft(catalog,{...spec,orderPath:'guest.email'},secret))
  assert.throws(()=>draft(catalog,{...spec,actionKey:'other'},secret))
  const automation=draft(catalog,spec,secret)
  const [action]=Object.values(automation.configuration.actions)
  assert.deepEqual(action.appDefinedInfo.inputMapping.body,{orderNumber:"{{ var('orderNumber') }}",secret})
  const calls=[]
  const call=async path=>{
    calls.push(path.split('/').pop())
    return {status:'VALID',automation:{id:uuid}}
  }
  await assert.rejects(saveDraft(async()=>({status:'VALID_WITH_WARNINGS'}),automation,true))
  await saveDraft(call,automation)
  await saveDraft(call,automation,true)
  assert.deepEqual(calls,['validate','validate','drafts'])
})
test('el aviso solo toma el correo de una compra pagada y exacta',async()=>{
  const mock=orders=>async url=>{
    assert.equal(new URL(url).searchParams.get('orderNumber'),'123')
    assert.equal(new URL(url).searchParams.get('limit'),'2')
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
