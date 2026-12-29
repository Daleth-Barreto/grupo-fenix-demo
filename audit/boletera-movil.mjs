import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
import { planoDesdeWix } from '../src/lib/plano-wix.ts'
const id='22222222-2222-2222-2222-222222222222'
const fixture='test/fixtures/wix-puebla.json'
const {plano,precios,wix}=planoDesdeWix(JSON.parse(readFileSync(fixture)))
const mock=createServer((req,res)=>{
 res.setHeader('Content-Type','application/json')
 res.end(JSON.stringify([{id,title:'Encuentro Internacional Universitario de Psicología',start_date:'2030-01-01',seatjs_enabled:true}]))
})
await new Promise(r=>mock.listen(0,'127.0.0.1',r))
Object.assign(process.env,{PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+mock.address().port,PUBLIC_SUPABASE_ANON_KEY:'demo',WIX_API_KEY:'',ASTRO_TELEMETRY_DISABLED:'1'})
const {dev}=await import('astro')
let server,browser
try{
 server=await dev({server:{host:'127.0.0.1',port:4361},devToolbar:{enabled:false},logLevel:'error'})
 const origin='http://127.0.0.1:'+server.address.port
 browser=await chromium.launch({channel:'msedge',headless:true})
 for(const [width,height,admin,linked,direct] of [[365,800,false,true,true],[360,780,false,true],[375,812,false],[320,568,false],[390,844,true]]){
  const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true})
  let status={}, saved, unavailable=false, outage=false
  p.on('dialog',d=>d.accept())
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>console.log('error',e.message.slice(0,120)))
  await p.route('**/*',r=>{
    const url=new URL(r.request().url())
    if(direct&&url.hostname==='www.eventosgrupofenix.com')return r.fulfill({contentType:'text/html',body:'<h1>Formulario Wix simulado</h1>'})
    if(url.origin!==origin)return r.abort()
    if(url.pathname.startsWith('/api/plano/')){
      const body=r.request().postDataJSON()
      if(body.action==='save'){saved=body.design;console.log('guardado simulado',body.design.blocked.length)}
      if(direct&&body.action==='wix_reserve'){
        saved=body
        return r.fulfill({json:{url:'https://www.eventosgrupofenix.com/event-details/demo/ticket-form?reservationId=12345678-1234-1234-1234-123456789012',expires:new Date(Date.now()+120000).toISOString()}})
      }
      if(linked){
        if(outage)return r.fulfill({json:{revision:1,design:null,syncError:'Compra pausada.'}})
        const occupied=unavailable?plano.filas.flatMap(f=>f.asientos.map(a=>a[0])):wix.occupied
        return r.fulfill({json:{revision:1,enabled:!!direct,wixDirect:!!direct,status,usadosArea:{},wixLink:'https://www.eventosgrupofenix.com/event-details/demo#tickets-picker',design:{plano,prices:precios,blocked:[],wix:{...wix,occupied}}}})
      }
      if(body.seats)status[body.seats[0]]='apartado'
      if(body.seats)return r.fulfill({status:409,json:{error:'Lugar apartado. Actualiza el mapa.'}})
      return r.fulfill({json:{revision:1,enabled:true,status,usadosArea:{},design:admin?null:{plano,prices:precios,blocked:[],wix}}})
    }
    return r.continue()
  })
  await p.goto(origin+'/app/boletera/'+id+(admin?'?modo=admin':''),{waitUntil:'domcontentloaded',timeout:45000})
  console.log(p.url(),(await p.locator('body').innerText()).slice(0,100))
  const shot=name=>p.screenshot({path:'audit/nuevo-'+name+'.png'})
  await p.waitForFunction(()=>document.querySelector('#aviso')?.textContent!=='Cargando plano…')
  if(admin){
    await p.waitForFunction(()=>!!document.querySelector('#archivo').onchange)
    console.log('importador y alto',await p.locator('#wix-url').boundingBox(),height)
    await shot('admin-inicio')
    await p.locator('#archivo').setInputFiles(fixture)
  }
  await p.waitForSelector('circle.libre')
  console.log({width,admin,ancho:await p.evaluate(()=>document.documentElement.scrollWidth),asientos:await p.locator('circle.mapa-asiento').count()})
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
  if(!admin)await shot('cliente-'+width)
  const tap=async()=>{
    const point=await p.evaluate(()=>{
      const mid=innerHeight*.46
      return Array.from(document.querySelectorAll('circle.libre:not(.elegido)')).map(el=>{
        const b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2
        return {el,x,y,d:b.width,dist:Math.abs(x-innerWidth/2)+Math.abs(y-mid)}
      }).sort((a,b)=>a.dist-b.dist).slice(0,50).filter(o=>document.elementFromPoint(o.x,o.y)===o.el).map(({x,y,d})=>[x,y,d])[0]
    })
    if(!point)throw Error('sin lugar visible')
    await p.touchscreen.tap(point[0],point[1])
    return Math.round(point[2])
  }
  const diam=[]
  for(let i=0;i<6;i++){
   diam.push(await tap())
   if(admin?Number(await p.locator('#bloqueados').innerText()):await p.locator('circle.elegido').count())break
  }
  console.log('diámetros',diam)
  if(admin){
    await p.locator('#guardar').scrollIntoViewIfNeeded()
    await shot('admin-precios')
    await p.locator('#guardar').tap()
    await p.waitForFunction(()=>document.querySelector('#guardar').textContent==='Guardado')
    assert.equal(saved.blocked.length,1)
    await p.locator('#nuevo').tap()
    await p.locator('#filas').fill('4')
    await p.locator('#curva').fill('34')
    await p.locator('#poner-fila').tap()
    await p.locator('#escenario').tap()
    assert.equal(await p.locator('circle.mapa-asiento').count(),48)
    await p.locator('#ir-mapa').tap()
    await p.evaluate(()=>scrollTo(0,0))
    await shot('manual')
    await p.locator('#nombre-zona').fill('Preferente')
    await p.locator('#agregar-zona').tap()
    await p.locator('#fila-activa').selectOption('0')
    await p.locator('#zona-activa').selectOption({index:1})
    await p.locator('#asignar-zona').tap()
    await p.locator('#mover-3').tap()
    await p.locator('#deshacer').tap()
    const jpeg=await p.evaluate(()=>{
      const c=document.createElement('canvas');c.width=660;c.height=382
      const g=c.getContext('2d'),grad=g.createLinearGradient(0,0,660,320)
      grad.addColorStop(0,'#dddacf');grad.addColorStop(1,'#ffffff')
      g.fillStyle=grad;g.fillRect(0,0,660,382)
      g.fillStyle='#21334a';g.fillRect(170,12,320,32)
      for(let r=0;r<7;r++)for(let j=0;j<12;j++){
        g.fillStyle=r<3?'#193957':'#136f72'
        g.beginPath();g.arc(48+47*j+(j>=6?47:0)+r*1.3,80+r*44+j*.45,13,0,Math.PI*2);g.fill()
      }
      return c.toDataURL('image/jpeg',.78).split(',')[1]
    })
    await p.locator('#foto').setInputFiles({name:'plano.jpg',mimeType:'image/jpeg',buffer:Buffer.from(jpeg,'base64')})
    await p.waitForSelector('#muestra',{state:'visible'})
    await p.locator('#revision-foto').scrollIntoViewIfNeeded()
    console.log('JPEG',await p.locator('#conteo').innerText())
    await shot('foto')
    await p.locator('#usar-foto').tap()
    assert.equal(await p.locator('circle.mapa-asiento').count(),84)
    await p.locator('#precios input').first().fill('199')
    await p.locator('#guardar').tap()
    await p.waitForFunction(()=>document.querySelector('#guardar').textContent==='Guardado')
    assert.equal(saved.plano.filas.length,7)
    assert.equal(saved.prices.central,199)
    await p.locator('#archivo').setInputFiles({name:'copia.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...saved,blocked:[saved.plano.filas[0].asientos[0][0]]}))})
    await p.waitForFunction(()=>document.querySelector('#bloqueados').textContent==='1')
  }else if(direct){
    assert.equal(await p.locator('#compra-wix').isVisible(),false)
    assert.equal(await p.locator('#pagar').isEnabled(),true)
    await p.locator('#pagar').tap()
    await p.waitForURL('**/demo/ticket-form?reservationId=*')
    assert.equal(saved.seats.length,1)
    assert.ok(saved.cents>0)
    assert.equal(await p.locator('h1').textContent(),'Formulario Wix simulado')
    console.log('Pago directo al formulario con reservationId sin reabrir el selector')
  }else if(linked){
    assert.equal(await p.locator('circle.elegido').count(),1)
    assert.equal(await p.locator('#pagar').isVisible(),false)
    assert.equal(await p.locator('#compra-wix').isVisible(),true)
    unavailable=true
    const refresh=()=>p.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
    await refresh()
    await p.waitForFunction(()=>document.querySelector('#aviso').textContent.includes('Cambió la disponibilidad'))
    assert.equal(await p.locator('circle.elegido').count(),0)
    outage=true
    await refresh()
    await p.locator('#compra-wix').waitFor({state:'hidden'})
    outage=false
    unavailable=false
    await refresh()
    await p.waitForSelector('circle.libre')
    console.log('Ocupación, caída y recuperación Wix verificadas')
  }else{
    await p.locator('#ver-lista').tap()
    await shot('seleccion-'+width)
    await p.locator('#pagar').tap()
    await p.waitForFunction(()=>document.querySelector('#aviso').textContent.includes('Lugar apartado'))
    assert.equal(await p.locator('#pagar').isEnabled(),false)
    assert.equal(await p.locator('circle.elegido').count(),0)
    console.log('tras conflicto',await p.locator('#resumen').innerText(),'botón activo',await p.locator('#pagar').isEnabled())
  }
  await p.close()
 }
} finally {await browser?.close();await server?.stop();mock.close()}
