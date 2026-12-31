import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inventarioStripe } from '../src/lib/wix-stripe.ts'
import { lectorWix } from '../src/lib/wix-disponibilidad.ts'
import { planoDesdeWix, type ImportacionWix } from '../src/lib/plano-wix.ts'

const config={apiKey:'test',siteId:'test',events:{demo:'fenix'}}
function fixture(){
  const data:ImportacionWix=JSON.parse(readFileSync('test/fixtures/wix-puebla.json','utf8'))
  data.sourceUrl='https://www.eventosgrupofenix.com/event-details/demo'
  data.plan.externalId='wix.events.v1.event:demo'
  const design=planoDesdeWix(data)
  const reader=lectorWix(async()=>data)
  let status='CLOSED_MANUALLY'
  const request=async()=>Response.json({event:{id:'demo',slug:'demo',registration:{type:'TICKETING',status}}})
  const check=()=>inventarioStripe('fenix',design,design,config,reader,request)
  return {data,design,reader,request,check,set:(s:string)=>{status=s}}
}

test('Stripe exige cierre manual. Pausar, agotar o perder Wix no habilita el pago',async()=>{
  const f=fixture()
  for(const s of ['OPEN_TICKETS','SOLD_OUT','PAUSED','UNKNOWN','']){
    f.set(s)
    await assert.rejects(f.check(),/Cierra manualmente/)
  }
  await assert.rejects(inventarioStripe('fenix',f.design,null,config,f.reader,async()=>new Response(null,{status:503})),/pausado/)
})
test('Se actualiza la ocupación aunque el caché contenga una butaca libre',async()=>{
  const f=fixture()
  const seat=f.data.places!.find(s=>!s.occupied)!
  await f.reader(f.design)
  seat.occupied=1
  const fresh=await f.check()
  assert.ok(fresh?.occupied.includes(seat.placeId))
})
test('Reapertura durante la lectura, inventario incompleto y falta de origen cierran la venta',async()=>{
  const f=fixture()
  const changes=lectorWix(async()=>{f.set('OPEN_TICKETS');return f.data})
  await assert.rejects(inventarioStripe('fenix',f.design,null,config,changes,f.request),/Cierra/)
  f.set('CLOSED_MANUALLY')
  f.data.places!.pop()
  await assert.rejects(f.check(),/pausado/)
  await assert.rejects(inventarioStripe('fenix',{plano:f.design.plano},null,config),/origen/)
  await assert.rejects(inventarioStripe('otro',f.design,null,config),/origen/)
  await assert.rejects(inventarioStripe('fenix',f.design,null,null),/origen/)
})
test('El plano propio no depende de Wix. No se puede borrar el vínculo del mismo evento',async()=>{
  const {design}=fixture()
  const native={plano:{...design.plano,zonas:[]}}
  assert.equal(await inventarioStripe('otro',native,null,config),undefined)
  await assert.rejects(inventarioStripe('fenix',native,null,config),/origen/)
  await assert.rejects(inventarioStripe('fenix',native,design,null),/origen/)
})
