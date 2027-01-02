import { Capacitor } from '@capacitor/core'
import type { Review } from './wix-review'
import { openWixPayment, paymentUrl } from './mobile-wix'

// Wix no garantiza el checkout en iframes externos. Mantener el enlace de respaldo visible.
// Ni cargar el iframe ni volver al resumen confirma una compra.
function embeddedCheckout(dialog:HTMLDialogElement,value:string){
  const url=paymentUrl(value)
  const frame=document.createElement('iframe')
  frame.title='Formulario y pago de Wix Events'
  frame.referrerPolicy='no-referrer'
  frame.sandbox.add('allow-forms','allow-scripts','allow-same-origin','allow-popups')
  frame.allow='payment https://www.eventosgrupofenix.com'
  frame.style.cssText='display:block;width:100%;height:100%;border:0'
  const external=dialog.querySelector<HTMLAnchorElement>('[data-external]')!
  const back=dialog.querySelector<HTMLButtonElement>('[data-return]')!
  dialog.showModal()
  external.href=url.href
  back.onclick=()=>dialog.close()
  return new Promise<void>(resolve=>{
    dialog.onclose=()=>{
      frame.remove()
      external.removeAttribute('href')
      back.onclick=dialog.onclose=null
      resolve()
    }
    frame.src=url.href
    dialog.querySelector('[data-frame]')!.replaceChildren(frame)
  })
}

const money=new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'})
const price=(cents:number)=>money.format(cents/100)

export function reviewReservation(review:Review,url:string,expires:string){
  const dialog=document.querySelector<HTMLDialogElement>('#revision-wix')!
  const get=<T extends HTMLElement=HTMLElement>(name:string)=>dialog.querySelector<T>('[data-'+name+']')!
  const form=dialog.querySelector('form')!
  const next=get<HTMLButtonElement>('next')
  const fields=get('fields'), list=get('items')
  fields.replaceChildren()
  list.replaceChildren()
  const native=Capacitor.isNativePlatform()
  const embedded=!native?document.querySelector<HTMLDialogElement>('#pago-wix'):null
  const registration=native?review.registration:null
  const same=get<HTMLInputElement>('same'),first=get<HTMLInputElement>('first'),last=get<HTMLInputElement>('last')
  const buyer=get<HTMLFieldSetElement>('buyer')
  same.checked=true
  same.onchange=()=>{get('identity').hidden=first.disabled=last.disabled=same.checked}
  get('identity').hidden=first.disabled=last.disabled=true
  const count=registration?(registration.separate?review.items.length:1):0
  const subtotal=review.items.reduce((sum,s)=>sum+s.cents,0)
  const {total}=review
  const deadline=Date.parse(expires)
  const groups:HTMLFieldSetElement[]=[]
  const people:HTMLElement[]=[]
  let step=0,opening=false
  const estimated=review.comision == null ? null : subtotal+review.comision
  get('caption').textContent=total!==null?'Total en Wix':estimated!==null?'Total estimado':'Subtotal de entradas'
  get('total').textContent=price(total??estimated??subtotal)+' MXN'
  get('delta').textContent=estimated!==null && (total===null || total===estimated)
    ? 'Entradas '+price(subtotal)+' · Comisión Wix '+price(estimated-subtotal)
    : total===null?'Wix confirmará los cargos y el total antes del pago.':
      total===subtotal?'':'Entradas '+price(subtotal)+' · Ajustes de Wix '+price(total-subtotal)
  get('email').textContent=review.email
  for(const item of review.items){
    const li=document.createElement('li')
    li.className='flex items-start justify-between gap-3 py-3 text-sm'
    const name=document.createElement('div'),guest=document.createElement('p'),amount=document.createElement('strong')
    name.textContent=item.label
    guest.className='break-words text-on-surface-variant'
    people.push(guest)
    name.appendChild(guest)
    amount.textContent=price(item.cents)
    li.appendChild(name)
    li.appendChild(amount)
    list.appendChild(li)
  }
  if(registration)for(let i=0;i<count;i++){
    const group=document.createElement('fieldset')
    const legend=document.createElement('legend')
    legend.textContent=registration.separate?review.items[i].label:'Datos de compra'
    legend.className='text-sm font-semibold text-primary'
    group.appendChild(legend)
    for(const field of registration.fields){
      const label=document.createElement('label')
      label.className='mt-3 block text-sm font-semibold'
      label.textContent=field.label+(field.mandatory?'':' (opcional)')
      const input=document.createElement(field.name==='comment'?'textarea':'input')
      input.name=field.name
      input.required=field.mandatory
      input.maxLength=field.maxLength
      input.className='mt-1 block min-h-12 w-full rounded-xl border border-outline-variant bg-surface p-3 text-base font-normal'
      if(input instanceof HTMLInputElement){
        input.type=field.name==='phone'?'tel':field.name==='email'?'email':'text'
        const types:Record<string,string>={firstName:'given-name',lastName:'family-name',email:'email',phone:'tel'}
        input.setAttribute('autocomplete','section-guest'+i+' '+types[field.name])
      }
      if(field.name==='email'&&i===0)input.value=review.email
      if(field.name==='email'&&!registration.separate)input.readOnly=true
      input.oninput=()=>input.setCustomValidity('')
      label.appendChild(input)
      group.appendChild(label)
    }
    fields.appendChild(group)
    groups.push(group)
  }
  const controls=(group:HTMLFieldSetElement)=>group.querySelectorAll<HTMLInputElement|HTMLTextAreaElement>('input,textarea')
  const guests=()=>groups.map(group=>Object.fromEntries(Array.from(controls(group),el=>[el.name,el.value.trim()])))
  function render(){
    const summary=step===count
    groups.forEach((group,i)=>{group.disabled=group.hidden=i!==step})
    get('review').hidden=!summary
    buyer.disabled=buyer.hidden=!summary||!registration?.separate
    get('step').textContent=count?'Paso '+(step+1)+' de '+(count+1):'Lugares apartados'
    dialog.querySelector('h2')!.textContent=summary?'Resumen de compra':'Asistente '+(step+1)
    get('back').hidden=step===0
    get('skip').hidden=summary
    get('error').textContent=''
    next.textContent=embedded?'Continuar aquí con Wix':summary&&count?'Enviar datos e ir al pago':summary?'Continuar en Wix':step+1===count?'Revisar compra':'Siguiente asistente'
    get('hint').textContent=!summary?'Los datos se compartirán con Wix al continuar desde el resumen.':
      count?'Al continuar enviaremos estos datos a Wix y avanzaremos hasta el pago. Si Wix solicita algún dato adicional, complétalo allí. El cobro requiere tu confirmación.':
      'Tu selección ya está apartada. Completa los datos de asistencia y confirma el pago real en Wix.'
    if(summary)guests().forEach((g,i)=>{people[i].textContent=g.firstName+' '+g.lastName})
    get('scroll').scrollTop=0
  }
  function tick(){
    const seconds=Math.max(0,Math.ceil((deadline-Date.now())/1000))
    get('clock').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')
    next.disabled=get<HTMLButtonElement>('skip').disabled=opening||!seconds
    if(!seconds)get('error').textContent='El apartado venció. Cierra y vuelve a elegir tus lugares.'
  }
  return new Promise<void>(resolve=>{
    const timer=setInterval(tick,1000)
    function close(){if(!opening)dialog.close()}
    dialog.oncancel=e=>{if(opening)e.preventDefault()}
    dialog.onclose=()=>{
      clearInterval(timer)
      fields.replaceChildren()
      first.value=last.value=''
      same.onchange=null
      list.replaceChildren()
      get('email').textContent=''
      form.onsubmit=dialog.onclose=dialog.oncancel=null
      for(const key of ['back','skip','close'])get(key).onclick=null
      resolve()
    }
    async function proceed(skip=false){
      tick()
      if(next.disabled)return
      opening=true
      tick()
      try{
        const attendees=guests()
        const data=skip||!registration?undefined:{
          guests:attendees,separate:registration.separate,
          buyer:{email:review.email,firstName:same.checked?attendees[0].firstName:first.value.trim(),
            lastName:same.checked?attendees[0].lastName:last.value.trim()}
        }
        if(data&&(!data.buyer.firstName||!data.buyer.lastName)){
          get('error').textContent='Completa el nombre del comprador.'
          return
        }
        if(embedded){
          await embeddedCheckout(embedded,url)
          return
        }
        await openWixPayment(url,data)
        dialog.close()
      }catch{
        get('error').textContent='No se pudo abrir Wix. Tu reserva se conserva hasta que termine el tiempo.'
      }finally{opening=false;tick()}
    }
    get('close').onclick=close
    get('skip').onclick=()=>void proceed(true)
    get('back').onclick=()=>{if(!opening){step--;render();tick()}}
    form.onsubmit=e=>{
      e.preventDefault()
      if(step===count){void proceed();return}
      for(const input of controls(groups[step])){
        if(input.required&&!input.value.trim()){
          input.setCustomValidity('Completa este campo.')
          input.reportValidity()
          return
        }
      }
      step++
      render()
      tick()
    }
    render()
    tick()
    dialog.showModal()
  })
}
