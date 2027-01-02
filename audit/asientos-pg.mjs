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
// psql en Windows convierte los argumentos al juego de caracteres local.
const sql=q=>execFileSync(join(bin,'psql'),params,{...opts,stdio:'pipe',input:q+';'}).trim()
const eid=randomUUID(), user=randomUUID()
const rpc=(op,args,eventId=eid)=>"select public.fenix_seatjs('local','"+op+"','" +eventId+"','"+JSON.stringify(args)+"');"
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
 sql(`create role anon; create role authenticated;
   create type public.event_modality as enum ('presencial','en_linea');
   create table public.events(id uuid primary key default gen_random_uuid(),title text,start_date date,location text,
     description text,category text,modality event_modality,end_date date,venue_name text,cover_image text,
     published boolean,price numeric,updated_at timestamptz);
   insert into public.events(id,title,category,start_date,published)
   values('${eid}','Encuentro  de Psicología','congreso','2027-05-21',true)`)
 run('psql',[...params,'-f','docs/sql/seatjs.sql'])
 run('psql',[...params,'-f','docs/sql/sincronizar_wix.sql'])
 sql("update events set seatjs_enabled=true")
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
 // Cron, webhook y botón de admin pueden recibir el mismo congreso a la vez.
 const wid=randomUUID(),url='https://www.eventosgrupofenix.com/event-details/psicologia'
 const event={wix_event_id:wid,title:'1er. Encuentro de Psicología',start_date:'2027-05-21',wix_event_url:url,
   design:{...replacement,wix:{sourceUrl:url,eventId:wid,occupied:['B1'],importedAt:'2027-01-01T12:00:00Z'}}}
 const sync=items=>{
   const json=JSON.stringify(items).replace(/[^\x00-\x7f]/g,ch=>'\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0'))
   return "select public.fenix_wix_events_sync('local',$json$"+json+"$json$)"
 }
 const batch=async items=>Promise.all(Array.from({length:4},async()=>JSON.parse(
   (await promisify(execFile)(join(bin,'psql'),[...params,'-c',sync(items)],opts)).stdout)))
 const snapshot=()=>sql(`select m.revision,m.design,o.id,o.state,o.seats,t.code,t.place from fenix_seats.maps m
   join fenix_seats.orders o using(event_id) join fenix_seats.tickets t on t.order_id=o.id where m.event_id='${eid}'`)
 const before=snapshot()
 assert.ok(before.includes(mail[0].code))
 const links=await batch([event,event])
 assert.equal(links.reduce((n,x)=>n+x.enlazados,0),1)
 assert.equal(sql('select count(*) from events'),'1')
 assert.equal(sql("select id from events where published and wix_event_id='"+wid+"'"),eid)
 assert.equal(snapshot(),before)
 assert.throws(()=>sql(hold(['A1'],user,2)),/Lugar apartado/)
 const next={...event,wix_event_id:randomUUID(),start_date:'2028-05-21',wix_event_url:url+'-2028',design:undefined}
 const imports=await batch([next])
 assert.equal(imports.reduce((n,x)=>n+x.creados,0),1)
 assert.equal(sql("select count(*) from events where not published"),'1')
 sql("insert into events(category,start_date,title) values ('congreso','2027-05-21','Psicología'),('congreso','2027-05-21','Psicología')")
 const conflict={...event,wix_event_id:randomUUID(),wix_event_url:url+'-otro',title:'Psicología'}
 assert.deepEqual(JSON.parse(sql(sync([conflict]))).revisar,[conflict.title])
 assert.equal(sql('select count(*) from events'),'4')
 assert.equal(JSON.parse(sql(sync([{...event,wix_event_id:randomUUID(),app_id:eid}]))).revisar.length,1)
 assert.equal(snapshot(),before)
 console.log('4 sincronizaciones concurrentes: una asociación, otra edición en borrador, plano, venta y QR intactos.')
 // Dos eventos distintos en Wix no pueden apropiarse de la misma ficha por el orden de llegada.
 sql("insert into events(category,start_date,title) values ('congreso','2029-05-21','Encuentro de Psicología')")
 const candidates=[1,2].map(n=>({...next,start_date:'2029-05-21',wix_event_id:randomUUID(),wix_event_url:url+'-edicion-'+n}))
 for(const items of [candidates,[...candidates].reverse()]){
   const result=JSON.parse(sql(sync(items)))
   assert.equal(result.revisar.length,2)
   assert.equal(result.enlazados+result.creados,0)
 }
 // Un mapa importado sin ediciones también debe proteger los lugares ocupados.
 const imported={...next,wix_event_id:randomUUID(),wix_event_url:url+'-2030',start_date:'2030-05-21'}
 imported.design={...initial,wix:{...event.design.wix,eventId:imported.wix_event_id,sourceUrl:imported.wix_event_url,occupied:['A1']}}
 assert.equal(JSON.parse(sql(sync([imported]))).planos,1)
 const getMap=()=>JSON.parse(sql("select design from fenix_seats.maps join events on id=event_id where wix_event_id='"+imported.wix_event_id+"'"))
 const changed=structuredClone(imported)
 changed.design.plano=replacement.plano
 changed.design.wix.importedAt='2027-01-02T12:00:00Z'
 changed.design.wix.occupied=[]
 assert.equal(JSON.parse(sql(sync([changed]))).pendientes,1)
 assert.deepEqual(getMap(),imported.design)
 changed.design.plano=initial.plano
 changed.design.wix.occupied=['A1','B1']
 assert.equal(JSON.parse(sql(sync([changed]))).planos,1)
 assert.equal(JSON.parse(sql(sync([imported]))).pendientes,1)
 assert.deepEqual(getMap(),changed.design)
 const delayed=structuredClone(changed)
 changed.design.wix.importedAt='2027-01-04T12:00:00Z'
 assert.equal(JSON.parse(sql(sync([changed]))).planos,0)
 delayed.design.wix.occupied=[]
 for(const date of ['2027-01-03','2027-01-04']){
   delayed.design.wix.importedAt=date+'T12:00:00Z'
   assert.equal(JSON.parse(sql(sync([delayed]))).pendientes,1)
   assert.deepEqual(getMap(),changed.design)
 }
 console.log('Vínculos ambiguos omitidos, geometría protegida y ocupación actualizada sin retrocesos.')
 // Verificar las reservas Wix en un evento independiente sin la venta de A1.
 assert.throws(()=>sql(rpc('save',{revision:2,design:{...initial,wix:{occupied:[],eventId:wid}}})),/Plano con ventas/)
 const wixId=sql("insert into events(seatjs_enabled) values(true) returning id")
 const wixRpc=(op,args)=>rpc(op,args,wixId)
 sql(wixRpc('save',{revision:0,design:{...initial,wix:{occupied:[],eventId:wid}}}))
 assert.throws(()=>sql(wixRpc('hold',{seats:['B1'],buyer:user,revision:1,total:15000})),/Reserva exclusiva en Wix/)
 const attempt=randomUUID(),reservation=randomUUID()
 const begin={buyer:user,attempt,revision:1,seats:['B1']}
 const other={...begin,attempt:randomUUID()}
 const claims=await Promise.all([begin,other].map(async args=>JSON.parse((await promisify(execFile)(join(bin,'psql.exe'),[...params,'-c',wixRpc('wix_begin',args)],{env})).stdout)))
 assert.equal(claims[0].attempt,claims[1].attempt)
 const winner=claims[0].attempt
 sql(wixRpc('wix_attach',{buyer:user,attempt:winner,reservation,expires:new Date(Date.now()+600000).toISOString()}))
 assert.equal(JSON.parse(sql(wixRpc('wix_lookup',begin))).reservation,reservation)
 assert.ok(!JSON.parse(sql(wixRpc('wix_lookup',{...begin,buyer:randomUUID()}))).reservation)
 assert.throws(()=>sql(wixRpc('save',{revision:1,design:initial})),/apartados activos/)
 sql(wixRpc('wix_clear',{buyer:user,attempt:winner}))
 assert.ok(!JSON.parse(sql(wixRpc('wix_lookup',begin))).reservation)
 console.log('Reserva Wix única por comprador, privada y recuperable. Bloqueada la reserva local.')
 console.log('Reemplazo bloqueado, precio editable, correo asociado al pedido y un solo boleto.')
} finally {
 if(started) run('pg_ctl',['-D',db,'-m','fast','-w','stop'])
 rmSync(root,{recursive:true,force:true})
}
