import { execFileSync,execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync, writeFileSync,readFileSync,rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { validarPlano } from '../src/lib/plano.ts'
const bin=process.env.PG_AUDIT_BIN || 'C:/Program Files/PostgreSQL/16/bin'
const root=mkdtempSync(join(tmpdir(),'fenix-audit-')), db=join(root,'db')
const port=String(51000+Math.floor(Math.random()*10000)),env={...process.env,PGPASSWORD:randomUUID(),PGCLIENTENCODING:'UTF8'}
const opts={env,windowsHide:true,encoding:'utf8',stdio:['ignore','pipe','pipe']}
const run=(name,args)=>execFileSync(join(bin,name),args,name==='pg_ctl'?{...opts,stdio:'ignore'}:opts)
const params=['-X','-qAt','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',port,'-U','audit','-d','postgres']
const sql=q=>run('psql',[...params,'-c',q]).trim()
const eid=randomUUID(), user=randomUUID()
const rpc=(op,args)=>"select public.fenix_seatjs('local','"+op+"','"+eid+"','"+JSON.stringify(args)+"');"
const hold=(seats,buyer=randomUUID(),revision=1)=>rpc('hold',{seats,buyer,revision,total:15000})
function design(ids) {
 const plano={formato:'fenix-plano/1',nombre:'Auditorio',zonas:[{nombre:'Platea',clave:'P',color:'#ff3322'}],areas:[],
  filas:[{zona:'P',fila:'A',asientos:ids.map(id=>[id,'1',0,0])},{zona:'P',fila:'B',asientos:[['B1','1',0,30]]}]}
 return {plano,prices:{P:150},blocked:[]}
}
const initial=design(['A1']), replacement=design(['A1-new'])
assert.deepEqual(validarPlano(initial.plano),[])
assert.deepEqual(validarPlano(replacement.plano),[])
assert.ok(validarPlano(design(['A1','A1-new']).plano).length)
let started=false
try {
 writeFileSync(join(root,'pw'),env.PGPASSWORD)
 run('initdb',['-D',db,'-A','scram-sha-256','--pwfile='+join(root,'pw'),'-U','audit','-E','UTF8','--locale=C'])
 run('pg_ctl',['-D',db,'-l',join(root,'log'),'-o','-h 127.0.0.1 -p '+port,'-w','start'])
 started=true
 sql("create role anon; create role authenticated; create table public.events(id uuid primary key,title text,start_date date,location text);insert into public.events(id) values('"+eid+"')")
 run('psql',[...params,'-f','docs/sql/seatjs.sql'])
 sql("insert into fenix_seats.settings(digest) values(encode(sha256(convert_to('local','UTF8')),'hex'))")
 sql(rpc('save',{revision:0,design:initial}))
 const attempts=await Promise.allSettled(Array.from({length:20},()=>promisify(execFile)(join(bin,'psql'),[...params,'-c',"begin; "+hold(['A1'])+"select pg_sleep(0.2);commit;"],opts)))
 const wins=attempts.filter(x=>x.status==='fulfilled').length
 const blocked=attempts.filter(x=>x.status==='rejected'&&x.reason.stderr.includes('Lugar apartado')).length
 console.log({wins,blocked})
 assert.equal(wins,1);assert.equal(blocked,19)
 const id=sql('select id from fenix_seats.orders')
 const link={id,session:'cs_test_demo'}
 assert.throws(()=>sql(hold(['B1','A1'])),/Lugar apartado/)
 assert.throws(()=>sql(rpc('save',{revision:1,design:{}})),/apartados activos/)
 sql(rpc('attach',link))
 sql(rpc('paid',link));sql(rpc('paid',link));sql(rpc('released',link))
 assert.equal(sql('select count(*) from fenix_seats.tickets'),'1')
 assert.throws(()=>sql(hold(['A1'])),/Lugar apartado/)
 const cancel=JSON.parse(sql(hold(['B1'],user)))
 sql(rpc('released',{id:cancel.id}))
 assert.ok(JSON.parse(sql(hold(['B1'],user))).id)
 sql(rpc('released',{id:sql("select id from fenix_seats.orders where state='held'")}))
 assert.throws(()=>sql(rpc('save',{revision:1,design:replacement})),/Plano con ventas/)
 sql(rpc('save',{revision:1,design:{...initial,prices:{P:180}}}))
 assert.throws(()=>sql(hold(['A2'])),/Versi/)
 assert.throws(()=>sql(hold(['A1'],user,2)),/Lugar apartado/)
 console.log('Pago repetido, cancelación, revisión y bloqueo por ID comprobados.')
 assert.throws(()=>sql(hold(['A1-new','A1-new'],user,2)),/Selecci/)
 const mail=JSON.parse(sql(rpc('mail',link)))
 assert.equal(mail.length,1)
 assert.deepEqual(JSON.parse(sql(rpc('mail',link))),[])
 sql(rpc('mail_done',{id,code:mail[0].code,sent:true}))
 assert.deepEqual(JSON.parse(sql(rpc('mail',link))),[])
 assert.deepEqual(JSON.parse(sql(rpc('mail',{...link,session:'cs_test_wrong'}))),[])
 assert.equal(sql('select count(*) from fenix_seats.tickets'),'1')
 sql(rpc('save',{revision:2,design:{...initial,wix:{occupied:[],eventId:randomUUID()}}}))
 assert.throws(()=>sql(hold(['B1'],user,3)),/Reserva exclusiva en Wix/)
 const attempt=randomUUID(),reservation=randomUUID()
 const begin={buyer:user,attempt,revision:3,seats:['B1']}
 const other={...begin,attempt:randomUUID()}
 const claims=await Promise.all([begin,other].map(async args=>JSON.parse((await promisify(execFile)(join(bin,'psql.exe'),[...params,'-c',rpc('wix_begin',args)],{env})).stdout)))
 assert.equal(claims[0].attempt,claims[1].attempt)
 const winner=claims[0].attempt
 sql(rpc('wix_attach',{buyer:user,attempt:winner,reservation,expires:new Date(Date.now()+600000).toISOString()}))
 assert.equal(JSON.parse(sql(rpc('wix_lookup',begin))).reservation,reservation)
 assert.ok(!JSON.parse(sql(rpc('wix_lookup',{...begin,buyer:randomUUID()}))).reservation)
 assert.throws(()=>sql(rpc('save',{revision:3,design:initial})),/apartados activos/)
 sql(rpc('wix_clear',{buyer:user,attempt:winner}))
 assert.ok(!JSON.parse(sql(rpc('wix_lookup',begin))).reservation)
 console.log('Reserva Wix única por comprador, privada y recuperable. Bloqueada la reserva local.')
 console.log('Reemplazo bloqueado, precio editable, correo asociado al pedido y un solo boleto.')
} finally {
 if(started) run('pg_ctl',['-D',db,'-m','fast','-w','stop'])
 rmSync(root,{recursive:true,force:true})
}
