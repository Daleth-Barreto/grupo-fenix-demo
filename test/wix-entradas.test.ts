import {test} from 'node:test'
import assert from 'node:assert/strict'
import {prepararEntradas,reservarEntradas} from '../src/lib/wix-entradas.ts'

const optionId='00000000-0000-4000-8000-000000000001'
const id='00000000-0000-4000-8000-000000000002'
const price={value:'2250.00',currency:'MXN'}
const base={id:'a',eventId:'evento',name:'Admisión',feeType:'FEE_ADDED_AT_CHECKOUT',saleStatus:'SALE_STARTED',pricingMethod:{fixedPrice:price}}
const hotel={...base,id:'h',name:'Hotel',limitPerCheckout:2,pricingMethod:{pricingOptions:{
  optionDetails:[{name:'Doble',optionId,price:{...price,value:'6500'}}]
}}}
const item={id:'a',option:'',quantity:1,cents:230625}
const doble={id:'h',option:'Doble',quantity:2,cents:666250}

test('Wix valida precio, disponibilidad, habitación y límites en servidor',()=>{
  const prepare=(cart:typeof item[])=>prepararEntradas('evento',[base,hotel],cart)
  const data=prepare([item,doble])
  assert.equal(data.comision,38125)
  assert.equal(data.items.length,3)
  assert.equal(data.lines[1].ticketInfo?.pricingOptionId,optionId)
  for(const change of [{quantity:0},{quantity:9},{quantity:1.2},{option:'Doble'},{cents:1}])
    assert.throws(()=>prepare([{...item,...change}]))
  assert.throws(()=>prepare([item,item]))
  assert.throws(()=>prepare([{...doble,quantity:3}]))
  assert.throws(()=>prepararEntradas('evento',[{...base,hidden:true}],[item]))
  assert.throws(()=>prepararEntradas('evento',[{...base,saleStatus:'ENDED'}],[item]))
})

test('El reintento conserva la reserva y una diferencia de precio cancela el apartado nuevo',async()=>{
  let pending:Record<string,unknown>|undefined, created=0,canceled=0
  const run=async(op:string,args:Record<string,unknown>)=>{
    if(op==='wix_simple_begin')return pending??=args
    if(op==='wix_attach')Object.assign(pending!,args)
    if(op==='wix_clear')pending=undefined
  }
  const request:typeof fetch=async(input,init)=>{
    if(String(input).endsWith('/query'))return Response.json({ticketDefinitions:[base]})
    if(String(input).endsWith('/cancel')){canceled++;return Response.json({})}
    if(init?.method==='POST')created++
    return Response.json({ticketReservation:{id,status:'PENDING',expirationDate:new Date(Date.now()+60000).toISOString(),
      tickets:[{eventId:'evento',ticketDefinitionId:'a',quantity:1,price:created===1?price:{...price,value:'999'}}]}})
  }
  const reserve=()=>reservarEntradas({apiKey:'fixture',siteId:'fixture',events:{}},'evento','https://example.org/event-details/a','buyer',[item],run,request)
  assert.equal((await reserve()).url,'https://example.org/event-details/a/ticket-form?reservationId='+id)
  assert.equal((await reserve()).id,id)
  assert.equal(created,1)
  pending=undefined
  await assert.rejects(reserve(),/tarifa distinta/)
  assert.equal(canceled,1)
  assert.equal(pending,undefined)
})
