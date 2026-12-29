import { build } from 'esbuild'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
const remote=process.argv.includes('--stripe')
const pay=remote&&process.argv.includes('--pagar-test')
async function payTestSession(session){
 assert.equal(session.livemode,false)
 assert.equal(new URL(session.url).origin,'https://checkout.stripe.com')
 const {chromium}=await import('playwright-core')
 const {STRIPE_TEST_SECRET_KEY,WIX_API_KEY,...safeEnv}=process.env
 const browser=await chromium.launch({channel:'msedge',headless:true,env:safeEnv})
 const p=await browser.newPage()
 try{
  p.setDefaultTimeout(6000)
  await p.goto(session.url,{waitUntil:'domcontentloaded',timeout:35000})
  let frame
  for(let i=0;i<40&&!frame;i++){
   for(const f of p.frames())if(f.url().startsWith('https://js.stripe.com/')&&await f.locator('input:visible').count()>=4){frame=f;break}
   if(!frame)await p.waitForTimeout(350)
  }
  if(!frame)throw Error('Sin formulario')
  const email=frame.getByPlaceholder(/@/).first()
  if(await email.count()&&await email.isEditable())await email.fill('pruebas@example.com')
  await frame.getByPlaceholder(/Número de tarjeta|Card number/i).fill('4242424242424242')
  await frame.getByPlaceholder(/MM/i).first().fill('1234')
  await frame.getByPlaceholder(/Código de seguridad|CVC|CVV/i).fill('123')
  await frame.getByPlaceholder(/Nombre y apellido|Full name/i).fill('Prueba local')
  const cp=frame.getByPlaceholder(/Postal|ZIP/i)
  if(await cp.count()&&await cp.first().isVisible())await cp.first().fill('72000')
  await frame.getByRole('button',{name:/^Pago$|^Pagar$|^Pay$/i}).last().click()
  await p.waitForURL('http://127.0.0.1:*/**',{timeout:20000,waitUntil:'commit'})
 }catch(e){
  await p.screenshot({path:'.vercel/stripe-sandbox.png'})
  console.log('Diagnóstico',e.name,e.message.split('\n')[0].slice(0,90))
  throw Error('El navegador no pudo terminar el checkout de prueba')
 }finally{await browser.close()}
}
const key=remote?process.env.STRIPE_TEST_SECRET_KEY:'sk_test_mock'
if(!key?.startsWith('sk_test_')) throw Error('Se requiere una clave de prueba')
const buyer=randomUUID(),event=randomUUID(),course=randomUUID(),map=randomUUID()
const simulated=new Map()
let order,delivered=false, linked=true
const mail=[],code=randomUUID(),secret='whsec_'+randomUUID()
const server=createServer(async(req,res)=>{
 const path=req.url.split('?')[0], name=path.split('/').pop()
 const json=x=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(x))}
 let data='';for await(const b of req)data+=b
 if(path==='/auth/v1/user')return json({id:buyer,email:'demo@example.com'})
 if(name==='user_profiles')return json([{role:'student'}])
 if(name==='courses')return json([{id:course,title:'Curso de prueba',price:150}])
 if(name==='events')return json([{id:event,title:'Congreso de prueba',start_date:'2035-12-02',price:375,seatjs_enabled:req.url.includes(map)}])
 if(name==='emails'){mail.push({key:req.headers['idempotency-key'],...JSON.parse(data)});return json({id:'test'})}
 if(name==='fenix_seatjs'){
  const {operation,args}=JSON.parse(data)
  if(operation==='load')return json({revision:1,design:{...(linked?{wix:{occupied:[]}}:{}),plano:{formato:'fenix-plano/1',zonas:[{clave:'P',nombre:'Platea'}],filas:[{zona:'P',asientos:[['A1','1',0,0]]}],areas:[]},prices:{P:240},blocked:[]},orders:order?[order]:[]})
  if(operation==='hold')order={...args,state:'held',event_id:map,id:randomUUID()}
  if(operation==='attach')order.session_id=args.session
  if(operation==='paid')order.state='paid'
  if(operation==='mail')return json(delivered?[]:[{code,place:'Platea A1'}])
  if(operation==='mail_done')delivered=args.sent
  return json(order)
 }
 if(name==='sessions'){
  const form=new URLSearchParams(data),id='cs_test_'+randomUUID()
  const metadata=Object.fromEntries([...form].filter(([k])=>k.startsWith('metadata[')).map(([k,v])=>[k.slice(9,-1),v]))
  const item={id,metadata,created:Math.floor(Date.now()/1000),customer_email:'demo@example.com',client_reference_id:form.get('client_reference_id'),amount_total:Number(form.get('line_items[0][price_data][unit_amount]')),currency:'mxn',url:'https://checkout.stripe.com/c/pay/'+id,livemode:false,status:'complete',payment_status:'paid'}
  simulated.set(id,item);return json(item)
 }
 if(simulated.has(name))return json(simulated.get(name))
 if(req.method!=='GET'){res.statusCode=500;console.error('Escritura inesperada',name)}
 return json([])
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
try {
 const origin='http://127.0.0.1:'+server.address().port
 Object.assign(process.env,{STRIPE_MODE:'test',STRIPE_TEST_SECRET_KEY:key,STRIPE_API_BASE:remote?'':origin,
  EMAIL_FROM:'test@example.com',RESEND_API_KEY:'mock',RESEND_API_URL:origin+'/emails',STRIPE_TEST_WEBHOOK_SECRET:secret,
  PUBLIC_SUPABASE_URL:origin,PUBLIC_SUPABASE_ANON_KEY:'demo',SEATJS_SERVER_KEY:'demo',SUPABASE_SERVICE_ROLE_KEY:''})
 await mkdir('.vercel',{recursive:true})
 await build({entryPoints:{webhook:'src/pages/api/stripe/webhook-asientos.ts',checkout:'src/pages/api/checkout/session.ts',status:'src/pages/api/checkout/status.ts',plano:'src/pages/api/plano/[id].ts'},bundle:true,define:{'import.meta.env':JSON.stringify({PUBLIC_SUPABASE_URL:origin})},platform:'node',format:'esm',packages:'external',outdir:'.vercel/audit-stripe',plugins:[{name:'env',setup(b){
  b.onResolve({filter:/^astro:env\/server$/},()=>({path:'env',namespace:'fixture'}))
  b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const getSecret=k=>process.env[k]'}))
 }}]})
 const {POST}=await import('../.vercel/audit-stripe/checkout.js')
 const {POST:plano}=await import('../.vercel/audit-stripe/plano.js')
 const {GET}=await import('../.vercel/audit-stripe/status.js')
 const stripe=remote?new Stripe(key):null
 const ctx=(body,path='/')=>({params:{id:map},url:new URL(path,origin),request:new Request(origin+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer demo'},body:JSON.stringify(body)})})
 const legacy=await (await plano(ctx({}))).json()
 assert.equal(legacy.enabled,false)
 assert.equal(legacy.design,null)
 assert.equal((await plano(ctx({seats:['A1'],revision:1}))).status,409)
 assert.equal(order,undefined)
 linked=false
 console.log('Plano Wix sin enlace bloqueado. Stripe no recibió la butaca.')
 for(const [label,fn,body,amount] of [['curso',POST,{course_id:course},15000],['congreso',POST,{event_id:event},37500],['butaca',plano,{seats:['A1'],revision:1},24000]]){
  const res=await fn(ctx(body)),data=await res.json()
  if(!data.url)throw Error(label+' HTTP '+res.status+' '+data.error)
  const id=new URL(data.url).pathname.split('/').pop()
  assert.ok(id.startsWith('cs_test_'))
  const s=remote?await stripe.checkout.sessions.retrieve(id):simulated.get(id)
  try {
   assert.equal(s.livemode,false);assert.equal(s.amount_total,amount)
   if(pay)await payTestSession(s)
   if(fn===POST){
    const result=await (await GET(ctx(undefined,'/?session_id='+id))).json()
    assert.equal(result.test,true);assert.equal(result.paid,pay||!remote)
   }else{
    if(!remote){
     const {POST:receive}=await import('../.vercel/audit-stripe/webhook.js')
     const payload=JSON.stringify({id:'evt_fixture',type:'checkout.session.completed',livemode:false,data:{object:s}})
     const signature=Stripe.webhooks.generateTestHeaderString({payload,secret})
     const post=sig=>receive({url:new URL(origin),request:new Request(origin,{method:'POST',headers:{'stripe-signature':sig},body:payload})})
     assert.equal((await post('invalid')).status,400)
     assert.equal((await post(signature)).status,200)
     assert.equal((await post(signature)).status,200)
     assert.equal(mail.length,1)
     assert.equal(mail[0].key,'seat-'+code)
     assert.ok(mail[0].html.includes('Platea A1'))
     assert.ok(mail[0].html.includes('/api/qr.png?c='+code))
     assert.equal(delivered,true)
     console.log('Firma inválida rechazada, webhook repetido, un único correo local')
    }
    const receipt=await (await plano(ctx({session:id}))).json()
    assert.equal(receipt.receipt.state,remote&&!pay?'open':'paid')
   }
   console.log(label,amount/100,'MXN',pay?'Checkout pagado en sandbox':remote?'Checkout de prueba abierto':'pago simulado confirmado')
  }finally{if(remote&&(await stripe.checkout.sessions.retrieve(id)).status==='open')await stripe.checkout.sessions.expire(id)}
 }
}finally{server.close()}
