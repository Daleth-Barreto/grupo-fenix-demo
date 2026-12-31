// Only in the disposable Actions checkout. No credentials or live reservations.
import fs from 'node:fs'
import {expandirPlano,nombreAsiento} from '../../src/lib/plano.ts'
import assert from 'node:assert/strict'
assert.equal(process.env.GITHUB_ACTIONS,'true')
const id='8ac7910e-5502-434f-a126-ee78cc697cda'
const res=await fetch('https://grupo-fenix-demo.vercel.app/api/plano/'+id,{
  method:'POST',headers:{'Content-Type':'application/json'},body:'{}',redirect:'error',signal:AbortSignal.timeout(65000)
})
assert.equal(res.status,200)
const plan=await res.json()
assert.ok(plan.enabled && plan.wixDirect && !plan.receipt)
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
const fn='export async function getEvent(id: string, client?: SupabaseClient): Promise<Event | null> {'
replace('src/lib/catalog.ts',fn,fn+`
  if(id==='${id}')return {id,title:'1er. Encuentro Internacional Universitario de Psicología',seatjs_enabled:true} as Event`)
replace('astro.config.mjs','export default defineConfig({','export default defineConfig({devToolbar:{enabled:false},')
replace('src/layouts/BaseLayout.astro','</body>','<script is:inline src="/qa-ios.js"></script></body>')
fs.copyFileSync('.github/ios/driver.js','public/qa-ios.js')
fs.writeFileSync('public/qa-seat.json',JSON.stringify({index:seats.indexOf(seat),id}))
const review={items:[item],total:null,email:'prueba@example.com',registration:{separate:true,
  fields:['firstName','lastName','email','phone','comment'].map((name,i)=>({name,label:['Nombre','Apellido','Correo electrónico','Teléfono','Comentario'][i],mandatory:true,maxLength:100}))}}
fs.writeFileSync('src/pages/api/plano/[id].ts',`
export const prerender=false
export async function POST({request}){
  const b=await request.json()
  if (!b.action && !b.seats) return Response.json(${JSON.stringify(plan)})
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
  if(!/^(login|plano|seleccion|asistente|resumen|error)$/.test(step))return new Response(null,{status:400})
  fs.writeFileSync('qa-'+step,'ready')
  return new Response('ok')
}`)
fs.writeFileSync('seleccion.json',JSON.stringify(item))
