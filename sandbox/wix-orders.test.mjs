import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ownedTickets,fetchWixTickets} from '../src/lib/wix-orders.ts'

const email='persona@example.invalid'
const events={congreso:'local'}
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
    if(!calls++)return Response.json({access_token:'test'})
    assert.equal(options.headers.Authorization,'test')
    assert.equal(new URL(url).searchParams.get('searchPhrase'),email)
    return Response.json({orders:[order],total:2})
  }
  const result=await fetchWixTickets({appId:'test',secret:'test',instance:'test',events},email,request)
  assert.equal(result.length,1)
  assert.equal(calls,3)
})
