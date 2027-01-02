import { test } from 'node:test'
import assert from 'node:assert/strict'
import { leerCatalogo, tarifasVisibles } from '../src/lib/wix-catalogo.ts'

const id='11111111-1111-4111-8111-111111111111'
const base={eventId:id,id:'general',name:'Entrada',saleStatus:'SALE_STARTED',feeType:'FEE_ADDED_AT_CHECKOUT'}
const fixedPrice={value:'2150',currency:'MXN'}
const entrada={...base,pricingMethod:{fixedPrice}}
test('solo tarifas visibles del congreso, variantes en pesos y anticipos identificados',()=>{
  const tarifas=tarifasVisibles([entrada,{...entrada,hidden:true},{...entrada,eventId:'otro'},
    {...base,name:'RESERVACIÓN',pricingMethod:{pricingOptions:{optionDetails:[
      {name:'Doble',price:fixedPrice},{name:'Sencilla',price:{...fixedPrice,value:'2500'}}
    ]}}},{...base,pricingMethod:{fixedPrice:{...fixedPrice,currency:'USD'}}}],id)
  assert.deepEqual(tarifas.map(t=>t.price),[2150,2150,null])
  assert.equal(tarifas[1].options?.[1].price,2500)
  assert.equal(tarifas[1].deposit,true)
})
const cred={siteId:id,apiKey:'test'}
const row={id,title:'Congreso',status:'UPCOMING',eventPageUrl:{base:'https://www.eventosgrupofenix.com',path:'/event-details/test'},
  registration:{type:'TICKETING',tickets:{stockManagerAppId:'seat'}}}
test('si el plano no está disponible conserva las tarifas y reporta el evento',async()=>{
  const [item]=await leerCatalogo(cred,async path=>Response.json(String(path).includes('ticket-definitions')?
    {ticketDefinitions:[entrada]}:{events:[row]}),async()=>{throw Error()})
  assert.equal(item.tarifas?.length,1)
  assert.equal(item.design,undefined)
  assert.match(item.aviso!,/Plano/)
})
test('un fallo de tarifas no borra tarifas previas ni detiene cancelaciones',async()=>{
  const items=await leerCatalogo(cred,async path=>String(path).includes('ticket-definitions')?
    new Response(null,{status:403}):Response.json({events:[row,{...row,status:'CANCELED'}]}),async()=>assert.fail())
  assert.equal(items[0].tarifas,undefined)
  assert.match(items[0].aviso!,/tarifas/)
  assert.equal(items[1].canceled,true)
})
test('las entradas generales no abren el navegador ni crean un plano',async()=>{
  let calls=0
  const [item]=await leerCatalogo(cred,async path=>Response.json(String(path).includes('ticket-definitions')?
    {ticketDefinitions:[entrada]}:{events:[{...row,registration:{type:'TICKETING'}}]}),async()=>{calls++;throw Error()})
  assert.equal(calls,0)
  assert.equal(item.tarifas?.[0].price,2150)
  assert.equal(item.design,undefined)
})
