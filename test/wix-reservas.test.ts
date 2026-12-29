import {test} from 'node:test'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {wixCheckout,prepareSelection} from '../src/lib/wix-reservas.ts'
import type {Plano} from '../src/lib/plano.ts'

function setup(){
 const eventId=randomUUID(),event=randomUUID(),buyer=randomUUID(),id=randomUUID()
 const definitions={a:randomUUID(),b:randomUUID()}
 const source={wix:{sourceUrl:'https://www.eventosgrupofenix.com/event-details/demo',eventId,occupied:[] as string[]},definitions,prices:{a:750,b:950},link:undefined}
 const plano:Plano={formato:'fenix-plano/1',nombre:'Demo',zonas:[{clave:'a',nombre:'Luneta',color:'#ffffff'},{clave:'b',nombre:'VIP',color:'#ffbb22'}],areas:[],filas:[
  {zona:'a',fila:'A',asientos:[['A1','1',0,0]]},{zona:'b',fila:'B',asientos:[['B1','1',0,40]]}]}
 const selection={seats:['A1','B1'],cents:170000}
 const config={siteId:randomUUID(),apiKey:'mock',events:{[eventId]:event}}
 let pending:Record<string,unknown>={}
 const run=async(op:string,args:Record<string,unknown>)=>{
  if(op==='wix_begin'&&!pending.attempt)pending=args
  if(op==='wix_attach')pending={...pending,...args}
  if(op==='wix_clear')pending={}
  return pending
 }
 const calls:string[]=[]
 const result={id,status:'PENDING',expirationDate:new Date(Date.now()+60000).toISOString(),
  tickets:[{quantity:1,eventId,ticketDefinitionId:definitions.b,ticketInfo:{seatId:'B1'},price:{value:'950',currency:'MXN'}},
  {quantity:1,eventId,ticketDefinitionId:definitions.a,ticketInfo:{seatId:'A1'},price:{value:'750',currency:'MXN'}}]}
 const request:typeof fetch=async(url,opts)=>{
  calls.push(opts!.method!)
  assert.equal(String(url),'https://www.wixapis.com/events/v1/ticket-reservations'+(opts?.method==='GET'?'/'+id:''))
  if(opts?.method==='POST')assert.deepEqual(JSON.parse(String(opts.body)),{ticketReservation:{tickets:[
   {quantity:1,ticketDefinitionId:definitions.a,ticketInfo:{seatId:'A1'}},
   {quantity:1,ticketDefinitionId:definitions.b,ticketInfo:{seatId:'B1'}}]}})
  return Response.json({ticketReservation:result})
 }
 return {calls,result,opts:{event,buyer,revision:1,config,plano,source,selection,run,request,blocked:new Set<string>()}}
}

test('Wix recibe un renglón por asiento y reanudar no vuelve a reservar',async()=>{
 const {opts,result,calls}=setup()
 const r=await wixCheckout(opts)
 assert.deepEqual(r.items,[
  {id:'B1',label:'VIP · Fila B · Asiento 1',cents:95000},
  {id:'A1',label:'Luneta · Fila A · Asiento 1',cents:75000}
 ])
 assert.equal(r.url,opts.source.wix.sourceUrl+'/ticket-form?reservationId='+result.id)
 opts.source.wix.occupied.push('A1')
 assert.equal((await wixCheckout(opts)).url,r.url)
 assert.deepEqual(await wixCheckout({...opts,selection:undefined}),r)
 result.status='CONFIRMED'
 assert.equal((await wixCheckout({...opts,selection:undefined})).confirmed,true)
 assert.deepEqual(calls,['POST','GET','GET','GET'])
})
test('bloquea precio alterado, silla inexistente, repetida, ocupada y evento equivocado',async()=>{
 const {opts,calls}=setup()
 for(const selection of [{seats:['A1','A1'],cents:150000},{seats:['A1'],cents:1},{seats:['X'],cents:75000}])
  assert.throws(()=>prepareSelection(opts.plano,opts.source,opts.blocked,selection))
 await assert.rejects(wixCheckout({...opts,event:'otro'}))
 await assert.rejects(wixCheckout({...opts,blocked:new Set(['A1'])}))
 opts.source.wix.occupied.push('A1')
 await assert.rejects(wixCheckout(opts))
 assert.equal(calls.length,0)
})
test('no abre el pago si Wix devuelve un precio, asiento, estado o plazo incorrecto',async()=>{
 for(const key of ['price','id','status','time']){
  const {opts,result}=setup()
  if(key==='price')result.tickets[0].price.value='999'
  if(key==='id')result.tickets[1].ticketInfo.seatId='A2'
  if(key==='status')result.status='EXPIRED'
  if(key==='time')result.expirationDate=new Date(0).toISOString()
  await assert.rejects(wixCheckout(opts))
 }
})
test('si Wix rechaza la reserva o no responde, nunca se entrega un enlace',async()=>{
 for(const status of [403,409,429,503]){
  const {opts}=setup()
  await assert.rejects(wixCheckout({...opts,request:async()=>new Response(null,{status})}))
 }
})
