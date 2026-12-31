(async (expected,data,plan)=>{
  const allowed=()=>window===window.top && location.href===expected &&
    location.origin==='https://www.eventosgrupofenix.com' && /\/ticket-form$/.test(location.pathname)
  const visible=el=>el.getClientRects().length && !el.disabled && el.getAttribute('aria-disabled')!=='true'
  const pause=()=>new Promise(resolve=>setTimeout(resolve,200))
  function snapshot(){
    const buttons=Array.from(document.querySelectorAll('button')).filter(visible)
    const texts=buttons.map(b=>b.textContent.trim())
    // Wix renders the ticket accordion as a div with role=button.
    const active=Array.from(document.querySelectorAll('button,[role="button"]')).filter(b=>visible(b)&&b.getAttribute('aria-expanded')==='true')
      .map(b=>(b.getAttribute('aria-label')||b.textContent).trim().match(/^Entrada\s*(?:n[.º°o]*\s*|#)?(\d+)\b/i)).filter(Boolean)
    const inputs=Array.from(document.querySelectorAll('input,textarea')).filter(el=>
      visible(el)&&!el.readOnly&&['text','email','tel','textarea'].includes(el.type))
    const payment=texts.some(s=>/realizar pedido|pagar|place order/i.test(s))||
      inputs.some(el=>el.autocomplete?.startsWith('cc-')||/card|cvv|cvc/i.test(el.id))
    const fields=inputs.map(el=>({value:el.value,labels:[el.name,el.placeholder,el.getAttribute('aria-label'),
      ...Array.from(el.labels||[],l=>l.textContent)].filter(Boolean)}))
    return {inputs,buttons,view:{fields,buttons:texts,payment,ticket:active.length>1?-1:Number(active[0]?.[1]||0)}}
  }
  // Wix muestra campos antes de terminar de inicializar la reserva en móvil.
  // Espera una vez y vuelve a validar el documento, la URL y los valores.
  let settled=false
  // One click per recognized step. Never retry a submission or follow a redirect.
  for(let step=0;step<=(data.separate?data.guests.length:0);step++){
    let advanced=false
    for(let i=0;i<60 && allowed();i++){
      const {view,inputs}=snapshot()
      if(view.payment)return
      const match=plan(view,data,step)
      if(!match){await pause();continue}
      if(!settled){
        if(document.readyState && document.readyState!=='complete'){await pause();continue}
        settled=true
        await new Promise(resolve=>setTimeout(resolve,8500))
        if(!allowed()||inputs.some(input=>!input.isConnected||input.value))return
        continue
      }
      for(const [j,input] of inputs.entries()){
        if(!allowed()||!input.isConnected)return
        if(input.value||!match.values[j])continue
        const proto=input instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype
        Object.getOwnPropertyDescriptor(proto,'value').set.call(input,match.values[j])
        input.dispatchEvent(new Event('input',{bubbles:true}))
        input.dispatchEvent(new Event('change',{bubbles:true}))
      }
      await pause()
      if(!allowed())return
      const now=snapshot()
      const ready=plan(now.view,data,step)
      if(!ready||now.inputs.some((el,j)=>el.value!==ready.values[j]||!el.validity.valid))return
      const button=now.buttons[now.view.buttons.indexOf(ready.action)]
      if(!button||!button.isConnected||button.form?.querySelector('input[type=checkbox][required]:not(:checked)'))return
      button.click()
      advanced=true
      break
    }
    if(!advanced)return
  }
})
