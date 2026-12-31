// Prueba local con PostgreSQL en memoria, sin credenciales ni llamadas externas.
// npm install --prefix .vercel/qa-pg --no-save --ignore-scripts @electric-sql/pglite@0.6.4
import { PGlite } from '../.vercel/qa-pg/node_modules/@electric-sql/pglite/dist/index.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const pg=new PGlite()
const eid=randomUUID(),buyer=randomUUID()
const call=async(op,args={})=>(await pg.query("select public.fenix_seatjs('local',$1,$2,$3) as result",[op,eid,JSON.stringify(args)])).rows[0].result
try{
  await pg.exec("create role anon; create role authenticated; create table public.events(id uuid primary key,title text,start_date date,location text)")
  const sql=readFileSync('docs/sql/seatjs.sql','utf8')
  await pg.exec(sql)
  await pg.exec(sql)
  await pg.exec("insert into fenix_seats.settings(digest) values(encode(sha256(convert_to('local','UTF8')),'hex'))")
  await pg.query('insert into public.events(id)values($1)',[eid])
  const design={plano:{zonas:[{clave:'wix-1'}]},wix:{eventId:'demo',occupied:['B']},blocked:['C']}
  const stripe={...design,cobro:'stripe'}
  const hold={revision:1,seats:['A'],buyer,total:75000,closedEvent:'demo',occupied:['B']}
  await call('save',{revision:0,design})
  const channel=enabled=>pg.query('update public.events set seatjs_enabled=$2 where id=$1',[eid,enabled])
  await assert.rejects(call('hold',hold),/Versión/)
  await channel(true)
  await assert.rejects(call('hold',hold),/exclusiva/)
  const attempt=randomUUID()
  await call('wix_begin',{buyer,attempt,revision:1,seats:['A']})
  await assert.rejects(channel(false),/Canal con pedidos/)
  await assert.rejects(call('save',{revision:1,design:stripe}),/apartados/)
  await call('wix_clear',{buyer,attempt})
  await call('save',{revision:1,design:stripe})
  await assert.rejects(call('hold',hold),/Versión/)
  hold.revision=2
  await assert.rejects(call('wix_begin',{...hold,attempt}),/Versión/)
  for(const params of [{closedEvent:null},{closedEvent:'otro'},{occupied:null},{seats:['B']},{seats:['C']}]){
    await assert.rejects(call('hold',{...hold,...params}),/exclusiva|bloqueado/)
  }
  const results=await Promise.allSettled(Array.from({length:16},()=>call('hold',{...hold,buyer:randomUUID()})))
  const winners=results.filter(r=>r.status==='fulfilled')
  assert.equal(winners.length,1)
  assert.ok(results.every(r=>r.status==='fulfilled'||/Lugar apartado/.test(r.reason.message)))
  const id=winners[0].value.id
  await assert.rejects(channel(false),/Canal con pedidos/)
  await assert.rejects(call('save',{revision:2,design}),/apartados/)
  await call('attach',{id,session:'cs_test_simulado'})
  await call('paid',{id,session:'cs_test_simulado'})
  await assert.rejects(channel(false),/Canal con pedidos/)
  await call('paid',{id,session:'cs_test_simulado'})
  await assert.rejects(call('hold',hold),/apartado/)
  await assert.rejects(call('save',{revision:2,design}),/ventas/)
  assert.equal((await pg.query('select * from fenix_seats.tickets')).rows.length,1)
  console.log('OK: 16 solicitudes, un apartado, un boleto, sin cambio de canal con pedidos.')
}finally{await pg.close()}
