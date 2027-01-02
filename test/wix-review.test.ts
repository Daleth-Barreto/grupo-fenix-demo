import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {reviewWix,registrationFor,mxn} from '../src/lib/wix-review.ts'

const inputs=['firstName','lastName','email','phone','comment'].map(name=>({
  name,label:name,mandatory:true,type:'TEXT',array:false,maxLength:50
}))
const event={id:'demo',registration:{tickets:{guestsAssignedSeparately:true}},form:{controls:[{type:'INPUT',inputs}]}}
const config={siteId:'site',apiKey:'dummy',events:{demo:'local'}}
const items=[{id:'A1',label:'Fila A · Asiento 1',cents:10000}]
test('consulta el total de la reserva con cargos sin enviar correos ni crear una orden',async()=>{
  const result=await reviewWix(config,'demo','reservation','a@example.org',items,async(url,init)=>{
    if(init?.method==='GET'){
      assert.equal(url,'https://www.wixapis.com/events/v3/events/demo?fields=FORM&fields=REGISTRATION')
      return Response.json({event})
    }
    assert.equal(url,'https://www.wixapis.com/events/v1/checkout/invoices/reservation')
    assert.deepEqual(JSON.parse(String(init?.body)),{eventId:'demo'})
    return Response.json({invoice:{grandTotal:{currency:'MXN',value:'102.50'}}})
  })
  assert.equal(result.total,10250)
  assert.equal(result.registration?.separate,true)
  assert.equal(result.registration?.fields.length,5)
})
test('no inventa un total ni omite controles desconocidos',async()=>{
  const result=await reviewWix(config,'demo','res','a@example.org',items,async()=>new Response(null,{status:503}))
  assert.equal(result.total,null)
  assert.equal(result.registration,null)
  assert.equal(mxn({currency:'USD',value:'50'}),null)
  assert.equal(mxn({currency:'MXN',value:'50.012'}),null)
  assert.equal(registrationFor(event,'otro'),null)
  assert.equal(registrationFor({...event,form:{controls:[...event.form.controls,{type:'CHECKBOX',inputs:[]}]}},'demo'),null)
})

const script=readFileSync(new URL('../src/lib/wix-prefill.js',import.meta.url),'utf8').trim()
const steps=readFileSync(new URL('../src/lib/wix-steps.js',import.meta.url),'utf8').trim()
const expected='https://www.eventosgrupofenix.com/event-details/demo/ticket-form?reservationId=demo'
class Input{
  isConnected=true
  type='text'
  text=''
  labels:{textContent:string}[]
  validity={valid:true}
  constructor(label:string){this.labels=[{textContent:'*'+label}]}
  getClientRects(){return [1]}
  getAttribute(){return null}
  get value(){return this.text}
  set value(s:string){this.text=s}
  dispatchEvent(){}
}
const buyer={firstName:'Ana',lastName:'Prueba',email:'compra@example.org'}
const guest={firstName:'Luis',lastName:'Prueba',email:'uno@example.org',phone:'0000000000',comment:'Prueba'}
async function simulate(options:{url?:string;conflict?:boolean;payment?:boolean;redirect?:boolean;multiple?:boolean;stuck?:boolean;invalid?:boolean;duringWait?:'navigate'|'edit'}={}){
  const guests=options.multiple?[guest,{...guest,firstName:'Eva'}]:[guest]
  const window:Record<string,unknown>={}
  window.top=window
  const location=new URL(options.url??expected)
  const fields=['Nombre','Apellido','Email','Número de teléfono','¿Quieres agregar un comentario?']
  const pages=[fields.slice(0,3),...guests.map(()=>fields),['Número de tarjeta']].map(p=>p.map(s=>new Input(s)))
  if(options.conflict)pages[0][2].value='otra@example.org'
  if(options.invalid)pages[0][1].validity.valid=false
  let index=0
  const clicks:string[]=[]
  const button=(textContent:string,expanded=false)=>({
    textContent,isConnected:true,getClientRects:()=>[1],
    getAttribute:(s:string)=>expanded&&s==='aria-expanded'?'true':null,
    click(){
      clicks.push(textContent)
      if(options.redirect)location.href=expected+'2'
      if(!options.stuck)index++
    }
  })
  const document={querySelectorAll(selector:string){
    if(selector==='input,textarea')return pages[index]
    if(selector==='button,[role="button"]')return index?[button('Entrada n.º '+index+' - ZONA LUNETA',true)]:[]
    if(selector!=='button')return []
    if(index>guests.length||options.payment)return [button('Realizar pedido'),button('Continuar')]
    return [...(index?[button('Siguiente entrada')]:[]),button('Continuar')]
  }}
  await runInNewContext(script+'(expected,data,'+steps+')',{window,document,location,expected,data:{buyer,guests,separate:true},
    HTMLInputElement:Input,HTMLTextAreaElement:class {},Event,setTimeout:(cb:()=>void,ms:number)=>{
      if(ms===8500&&options.duringWait==='navigate')location.pathname='/otro-evento'
      if(ms===8500&&options.duringWait==='edit')pages[0][0].value='Manual'
      cb()
    }})
  return {clicks,values:pages.map(page=>page.map(el=>el.value))}
}
test('Una navegación o edición durante la espera cancela el autollenado',async()=>{
  for(const duringWait of ['navigate','edit'] as const){
    const {clicks,values}=await simulate({duringWait})
    assert.deepEqual(clicks,[])
    assert.equal(values[0][0],duringWait==='edit'?'Manual':'')
    assert.equal(values[0][1],'')
  }
})
test('Wix por pasos usa correo de compra, rellena por entrada y se detiene antes de pagar',async()=>{
  for(const multiple of [false,true]){
    const {clicks,values}=await simulate({multiple})
    assert.deepEqual(clicks,multiple?['Continuar','Siguiente entrada','Continuar']:['Continuar','Continuar'])
    assert.deepEqual(values[0],Object.values(buyer))
    assert.deepEqual(values[1],Object.values(guest))
    if(multiple)assert.equal(values[2][0],'Eva')
    assert.deepEqual(values[values.length-1],[''])
  }
})
test('se detiene si hay conflicto, otra reserva, formulario inválido, pago o redirección',async()=>{
  for(const options of [{url:expected+'2'},{conflict:true},{payment:true},{invalid:true}]){
    const {clicks,values}=await simulate(options)
    assert.deepEqual(clicks,[])
    if(!('invalid' in options))assert.equal(values[0][0],'')
  }
  for(const options of [{redirect:true},{stuck:true}]){
    const {clicks,values}=await simulate(options)
    assert.deepEqual(clicks,['Continuar'])
    assert.equal(values[1][0],'')
  }
})
