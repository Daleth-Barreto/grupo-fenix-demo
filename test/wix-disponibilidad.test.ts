import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {lectorWix} from '../src/lib/wix-disponibilidad.ts'
import {planoDesdeWix, type ImportacionWix} from '../src/lib/plano-wix.ts'

function fixture(){
  const data:ImportacionWix=JSON.parse(readFileSync('test/fixtures/wix-puebla.json','utf8'))
  data.sourceUrl='https://www.eventosgrupofenix.com/event-details/demo'
  data.plan.externalId='wix.events.v1.event:demo'
  return data
}

test('agrupa lecturas y refleja ocupación, liberación y cambios de tarifa',async()=>{
  const data=fixture(), d=planoDesdeWix(data)
  let n=0, now=0
  const read=lectorWix(async()=>{n++;return data},()=>now)
  const seat=data.places!.find(s=>!s.occupied)!
  await Promise.all([read(d),read(d)])
  assert.equal(n,1)
  now+=30000
  seat.occupied=1
  data.prices![d.plano.zonas[0].clave]=999
  const update=await read(d)
  assert.equal(update.prices[d.plano.zonas[0].clave],999)
  assert.ok(update.wix.occupied.includes(seat.placeId))
  now+=30000
  seat.occupied=0
  assert.ok(!(await read(d)).wix.occupied.includes(seat.placeId))
  assert.equal(n,3)
})

test('rechaza otro evento, enlaces externos, datos incompletos y cambios en filas',async()=>{
  const data=fixture(), d=planoDesdeWix(data)
  const read=lectorWix(async()=>data)
  await assert.rejects(read({...d,wix:{...d.wix!,sourceUrl:'https://example.org/'}}))
  await assert.rejects(read({...d,wix:{...d.wix!,eventId:'otro'}}))
  d.plano.filas[0].fila='otra'
  await assert.rejects(read(d))
  data.places!.pop()
  await assert.rejects(lectorWix(async()=>data)(d))
})
