// Only in the disposable Actions checkout. No credentials or live reservations.
import fs from 'node:fs'
import {expandirPlano,nombreAsiento} from '../../src/lib/plano.ts'
import assert from 'node:assert/strict'
assert.equal(process.env.GITHUB_ACTIONS,'true')
const id='8ac7910e-5502-434f-a126-ee78cc697cda'
const {plan,cursos,eventos}=await import('./imports.mjs')
eventos[0].id=id
const {plano,prices,blocked,wix}=plan.design
const seats=expandirPlano(plano).seats
const eligible=seats.filter(s=>prices[s.category]===750&&!blocked.includes(s.id)&&!wix.occupied.includes(s.id)&&!plan.status[s.id])
assert.ok(eligible.length)
const seat=eligible[Math.floor(eligible.length/2)]
const item={id:seat.id,label:nombreAsiento(plano,seat),cents:75000}
const replace=(file,from,to)=>{
  const src=fs.readFileSync(file,'utf8')
  assert.ok(src.includes(from))
  fs.writeFileSync(file,src.replace(from,()=>to))
}
// Tres eventos falsos (solo en este checkout) para los otros tipos de boleto.
const simple='00000000-0000-4000-8000-000000000001',enlaceWix='00000000-0000-4000-8000-000000000002',propio='00000000-0000-4000-8000-000000000003'
const cerrado='00000000-0000-4000-8000-000000000004',abierto='00000000-0000-4000-8000-000000000005'
const falsos={
  [cerrado]:{title:'PRUEBA - Plano importado · Wix cerrado',seatjs_enabled:true},
  [abierto]:{title:'PRUEBA - Stripe pausado · Wix abierto',seatjs_enabled:true},
  [simple]:{title:'PRUEBA - Entradas simples'},
  [enlaceWix]:{title:'PRUEBA - Wix Events',wix_event_url:'https://www.eventosgrupofenix.com/event-details/encuentro-internacional-universitario-de-psicologia'},
  [propio]:{title:'PRUEBA - Plano de asientos',seatjs_enabled:true,price:600},
}
const filas='ABCDE'.split('').map((fila,f)=>({zona:'central',fila,asientos:Array.from({length:12},(_,n)=>[fila+(n+1),String(n+1),60+n*40,80+f*44])}))
const planoPropio={formato:'fenix-plano/1',nombre:'Auditorio de prueba',zonas:[{clave:'central',nombre:'Central',color:'#1aa37a'}],filas,areas:[],escenario:{x:60,y:10,ancho:440,alto:30,texto:'ESCENARIO'}}
const respuestaPropia={revision:1,design:{plano:planoPropio,prices:{central:600},blocked:['A1'],cobro:'stripe'},status:{},usadosArea:{},enabled:true}
const fn='export async function getEvent(id: string, client?: SupabaseClient): Promise<Event | null> {'
replace('src/lib/catalog.ts',fn,fn+`
  const imported=qaEvents.find(e=>e.id===id)
  if(imported)return toEvent(imported)
  const qa=(${JSON.stringify(falsos)} as Record<string,Partial<Event>>)[id]
  if(qa)return {id,description:'Evento de prueba del simulador. No es real.',category:'Congreso',date_start:'2027-03-15',date_end:'2027-03-16',location:'',modality:'Presencial',price:500,includes:['Acceso a todas las conferencias'],...qa} as Event`)
// Dataset in the temporary runner only. Preview copies have no enrollment or real purchase.
const catalog='src/lib/catalog.ts'
fs.appendFileSync(catalog, '\nconst qaEvents:EventRow[]='+JSON.stringify(eventos.map(e=>({...e,published:true})))+'\nconst qaCourses:CourseRow[]='+JSON.stringify(cursos)+'\n')
replace(catalog,'Promise<EventList> {','Promise<EventList> { return {events:qaEvents.map(toEvent),failed:false};')
replace(catalog,'courses: PublicCourse[]; failed: boolean }> {','courses: PublicCourse[]; failed: boolean }> { return {courses:qaCourses.map(toCourse),failed:false};')
replace(catalog,'Promise<PublicCourse | null> {','Promise<PublicCourse | null> { const qa=qaCourses.find(c=>c.id===id);if(qa)return toCourse(qa);')
replace('src/pages/app/congresos/[id].astro','const hasWixWallet =','const hasWixWallet = event.id==="'+id+'" ||')
replace('src/components/admin/AdminGuard.tsx','const check = async () => {','const check = async () => { setAuthorized(true);setLoading(false);return;')
const lists={'/api/admin/events':eventos,'/api/admin/courses':cursos}
replace('src/lib/admin-fetch.ts','  const { data: { session } }',
  '  const lists='+JSON.stringify(lists)+' as Record<string,unknown>\n'+
  '  if(Object.hasOwn(lists,input))return Response.json({data:lists[input]})\n'+
  '  const { data: { session } }')
const tk='export async function listTickets(eventId: string, requireInventory = false, client?: SupabaseClient): Promise<EventTicket[]> {'
replace('src/lib/catalog.ts',tk,tk+`
  if(eventId==='${simple}')return [{id:'${simple.slice(0,-2)}11',name:'General',kind:'admision',description:null,includes:[],price:500,sold_out:false}]`)
const sp='export async function listSpeakers(eventId: string): Promise<Speaker[]> {'
replace('src/lib/catalog.ts',sp,sp+`
  if(qaEvents.some(e=>e.id===eventId)||${JSON.stringify(Object.keys(falsos))}.includes(eventId))return []`)
replace('astro.config.mjs','export default defineConfig({','export default defineConfig({devToolbar:{enabled:false},')
replace('src/layouts/BaseLayout.astro','</body>','<script is:inline src="/qa-ios.js"></script></body>')
fs.copyFileSync('.github/ios/driver.js','public/qa-ios.js')
fs.writeFileSync('public/qa-seat.json',JSON.stringify({index:seats.indexOf(seat),id,simple,enlaceWix,propio,propioIndex:13,cerrado,abierto}))
const review={items:[item],total:76875,comision:1875,email:'prueba@example.com',registration:{separate:true,
  fields:['firstName','lastName','email','phone','comment'].map((name,i)=>({name,label:['Nombre','Apellido','Correo electrónico','Teléfono','Comentario'][i],mandatory:true,maxLength:100}))}}
fs.writeFileSync('src/pages/api/plano/[id].ts',`
export const prerender=false
export async function POST({request,params}){
  const b=await request.json()
  if (params.id==='${abierto}') return Response.json({revision:1,design:null,enabled:false,paused:'Wix abierto'})
  if (params.id==='${cerrado}') return Response.json(${JSON.stringify({revision:1,design:{...plan.design,cobro:'stripe'},status:plan.status,usadosArea:{},enabled:true})})
  if (params.id==='${propio}') return b.seats ? new Response(null,{status:400}) : Response.json(${JSON.stringify(respuestaPropia)})
  if (!b.action && !b.seats) return Response.json(${JSON.stringify({...plan,comisiones:{[seat.category]:true}})})
  if(b.action!=='wix_reserve'||b.seats.length!==1||b.seats[0]!==${JSON.stringify(item.id)}||b.cents!==75000||b.revision!==${plan.revision})
    return new Response(null,{status:400})
  return Response.json({url:'https://example.invalid/',expires:new Date(Date.now()+600000).toISOString(),review:${JSON.stringify(review)}})
}`)
fs.writeFileSync('src/pages/api/qa.ts',`
import fs from 'node:fs'
export const prerender=false
export function GET({url}){
  return new Response(fs.existsSync('done-'+url.searchParams.get('step'))?'done':'wait')
}
export async function POST({request}){
  const step=await request.text()
  if(!/^(login|admin-cursos|admin-curso|admin-congresos|cliente-cursos|cliente-curso|cliente-congresos|cliente-congreso|cliente-tarifas|plano|seleccion|asistente|resumen|simples-ficha|simples-checkout|wix-ficha|propio-plano|propio-seleccion|importado-plano|importado-stripe|venta-pausada|error)$/.test(step))return new Response(null,{status:400})
  fs.writeFileSync('qa-'+step,'ready')
  return new Response('ok')
}`)
fs.writeFileSync('seleccion.json',JSON.stringify(item))
