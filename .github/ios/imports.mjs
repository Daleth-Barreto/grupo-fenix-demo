// Public Wix snapshot, synthetic IDs and occupancy. No Supabase or Wix credentials.
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { PGlite } from '../../.vercel/qa-pg/node_modules/@electric-sql/pglite/dist/index.js'
import { randomUUID } from 'node:crypto'

const read=file=>fs.readFileSync(file,'utf8')
const {courses,congresos}=JSON.parse(read('.github/ios/catalogo.json'))
const map=JSON.parse(read('.github/ios/plano.json'))
const db=new PGlite()
await db.exec(`create role anon; create role authenticated;
create type public.event_modality as enum ('presencial','en_linea');
create table public.events(id uuid primary key default gen_random_uuid(),title text,description text,category text,modality event_modality,start_date date,end_date date,location text,venue_name text,cover_image text,published boolean,price numeric,updated_at timestamptz);
create table public.courses(id uuid primary key default gen_random_uuid(),title text not null,description text,cover_image text,price numeric,updated_at timestamptz default now(),published boolean default true,category text,requires_enrollment boolean);`)
for(const f of ['seatjs','sincronizar_wix','sincronizar_cursos_wix'])await db.exec(read('docs/sql/'+f+'.sql'))
await db.exec("insert into fenix_seats.settings(digest) values(encode(sha256(convert_to('fixture','UTF8')),'hex'))")
const events=congresos.map(e=>{
  const wid=randomUUID()
  const design=e.wix_event_url.includes('universitario-de-psicologia') ? {...map,blocked:[],wix:{
    sourceUrl:e.wix_event_url,eventId:wid,occupied:['qa-1','qa-2','qa-3','qa-100']
  }}:undefined
  return {...e,wix_event_id:wid,design}
})
for(const [kind,items] of [['courses',courses],['events',events]]){
  await db.exec('set role anon')
  for(const expected of [items.length,0]){
    const result=await db.query("select public.fenix_wix_"+kind+"_sync('fixture',$1::jsonb) as stats",[JSON.stringify(items)])
    assert.equal(result.rows[0].stats.creados,expected)
    console.log(kind,result.rows[0].stats)
  }
  await db.exec('reset role')
}
export const cursos=(await db.query('select * from courses order by title')).rows
export const eventos=(await db.query('select * from events order by seatjs_enabled desc,start_date')).rows
assert.ok([...cursos,...eventos].every(row=>row.published===false))
const design=(await db.query('select design from fenix_seats.maps')).rows[0].design
export const plan={design,revision:1,enabled:true,wixDirect:true,wixLink:design.wix.sourceUrl,status:{},usadosArea:{}}
// Validar la sincronización en memoria después de generar los datos de las capturas.
const original=events.find(e=>e.design)
const edited=structuredClone(design)
edited.plano.filas[0].asientos[0][2]+=15
edited.blocked=['qa-9']
edited.prices['wix-1']=999
await db.query('update fenix_seats.maps set revision=2, design=$1',[JSON.stringify(edited)])
const refresh=async item=>(await db.query("select public.fenix_wix_events_sync('fixture',$1::jsonb) as stats",[JSON.stringify([item])])).rows[0].stats
const incoming=structuredClone(original)
incoming.design.wix.occupied=['qa-2','qa-5']
incoming.design.wix.importedAt='2027-01-01T12:00:00.000Z'
assert.equal((await refresh(incoming)).planos,1)
assert.equal((await refresh(incoming)).planos,0)
assert.equal((await refresh(original)).pendientes,1)
const mismatch=structuredClone(incoming)
mismatch.design.plano.filas[0].asientos[0][0]='other'
mismatch.design.wix.occupied=[]
assert.equal((await refresh(mismatch)).pendientes,1)
assert.deepEqual((await db.query('select revision,design from fenix_seats.maps')).rows,
  [{revision:2,design:{...edited,wix:incoming.design.wix}}])
const simpleEvent=eventos.find(e=>e.wix_event_url&&!e.seatjs_enabled)
const beginSimple=(url,attempt)=>db.query("select public.fenix_seatjs('fixture','wix_simple_begin',$1,$2::jsonb) as pending",
  [simpleEvent.id,JSON.stringify({buyer:simpleEvent.id,url,attempt,seats:['tarifa:']})])
await assert.rejects(beginSimple(simpleEvent.wix_event_url,simpleEvent.id),/Versión distinta/)
await db.query('update public.events set published=true where id=$1',[simpleEvent.id])
await assert.rejects(beginSimple('otro',simpleEvent.id),/Versión distinta/)
const firstHold=await beginSimple(simpleEvent.wix_event_url,simpleEvent.id)
const retryHold=await beginSimple(simpleEvent.wix_event_url,'00000000-0000-4000-8000-000000000002')
assert.equal(firstHold.rows[0].pending.attempt,simpleEvent.id)
assert.deepEqual(firstHold.rows,retryHold.rows)
await db.close()
