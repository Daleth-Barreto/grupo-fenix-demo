// Injected into the runner's local test server only.
;(async()=>{
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const $=s=>document.querySelector(s)
  async function until(check){
    for(let i=0;i<240;i++){if(check())return;await wait(250)}
    throw Error('timeout')
  }
  async function shot(step){
    await wait(1000)
    await fetch('/api/qa',{method:'POST',body:step})
    for(let i=0;i<120;i++){
      if((await (await fetch('/api/qa?step='+step,{cache:'no-store'})).text())==='done')return
      await wait(500)
    }
    throw Error('no screenshot')
  }
  if(location.pathname==='/app/login'){
    if(!window.Capacitor?.isNativePlatform()||new URLSearchParams(location.search).get('next')!=='/app/inicio')throw Error('not native')
    await until(()=>$('input[type=email]'))
    await shot('login')
    location.assign('/admin/cursos')
    return
  }
  const qa=await (await fetch('/qa-seat.json')).json()
  const ruta=location.pathname
  async function catalogShot(step){
    await document.fonts.ready
    if(ruta.startsWith('/admin/') && $('#admin-menu-toggle').getBoundingClientRect().top<45)throw Error('admin bajo la barra de estado')
    await Promise.race([wait(4500),Promise.all([...document.images].filter(i=>i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{})))])
    await shot(step)
  }
  if(ruta==='/admin/cursos'){
    await until(()=>document.querySelectorAll('article.crud-row').length===5 && document.body.innerText.includes('Borrador Wix'))
    if(![...document.querySelectorAll('.crud-row')].every(row=>row.innerText.includes('Por confirmar')&&!row.innerText.includes('$0')))throw Error('precio admin')
    await catalogShot('admin-cursos')
    $('article.crud-row [data-action=edit]').click()
    await until(()=>$('textarea[name=description]')?.value.includes('Temario'))
    if($('input[name=published]')?.checked)throw Error('curso publicado')
    await catalogShot('admin-curso')
    location.assign('/admin/eventos')
    return
  }
  if(ruta==='/admin/eventos'){
    await until(()=>document.querySelectorAll('article.crud-row').length===5 && document.body.innerText.includes('Psicología'))
    await catalogShot('admin-congresos')
    location.assign('/app/cursos/catalogo')
    return
  }
  if(ruta==='/app/cursos/catalogo'){
    await until(()=>document.querySelectorAll('#courses-grid h3').length===5)
    const cards=[...document.querySelectorAll('#courses-grid a')]
    if(cards.length!==5||cards.some(card=>!card.innerText.includes('Por confirmar')||card.innerText.includes('$0')))throw Error('precio de catálogo')
    cards[0].scrollIntoView({block:'center'})
    await catalogShot('cliente-cursos')
    location.assign(cards[0].href)
    return
  }
  if(ruta.startsWith('/app/checkout/curso/')){
    await until(()=>document.body.innerText.includes('Precio por confirmar'))
    if($('main form')||$('main button')||document.body.innerText.includes('$0'))throw Error('pago sin precio')
    await catalogShot('cliente-curso')
    location.assign('/app/congresos')
    return
  }
  if(ruta==='/app/congresos'){
    const link='#events-grid a[href="/app/congresos/'+qa.id+'"]'
    await until(()=>$(link))
    $(link).scrollIntoView({block:'center'})
    await catalogShot('cliente-congresos')
    location.assign('/app/congresos/'+qa.id)
    return
  }
  if(ruta==='/app/congresos/'+qa.id){
    await until(()=>$('#entradas')?.innerText.includes('750'))
    if(document.querySelectorAll('a[href="/app/boletera/'+qa.id+'"]').length!==1)throw Error('botón de asientos duplicado')
    await catalogShot('cliente-congreso')
    $('#entradas').scrollIntoView({block:'center'})
    await catalogShot('cliente-tarifas')
    location.assign('/app/boletera/'+qa.id)
    return
  }
  // Entradas simples: ficha y pantalla de pago (sin pulsar «Probar pago»).
  if(ruta==='/app/congresos/'+qa.simple){
    await until(()=>$('a[href*="entrada="]'))
    await shot('simples-ficha')
    location.assign($('a[href*="entrada="]').getAttribute('href'))
    return
  }
  if(ruta==='/app/checkout/'+qa.simple){
    await until(()=>[...document.querySelectorAll('button')].some(b=>/Stripe|pago/i.test(b.textContent)))
    await shot('simples-checkout')
    location.assign('/app/congresos/'+qa.enlaceWix)
    return
  }
  // Wix Events: solo la ficha; el botón abre Wix y no se toca.
  if(ruta==='/app/congresos/'+qa.enlaceWix){
    await until(()=>[...document.querySelectorAll('a')].some(a=>/Ver entradas en Wix/.test(a.textContent)))
    if([...document.links].filter(a=>a.textContent.includes('Ver entradas en Wix')).length!==1)throw Error('botón Wix duplicado')
    await shot('wix-ficha')
    location.assign('/app/boletera/'+qa.propio)
    return
  }
  if(!ruta.startsWith('/app/boletera/'))return
  if(ruta==='/app/boletera/'+qa.abierto){
    await until(()=>$('#canal').textContent==='Venta pausada')
    if(!$('#carrito').hidden||!$('#mapa').hidden||!$('#pagar').disabled)throw Error('venta abierta')
    await shot('venta-pausada')
    return
  }
  const importado=ruta==='/app/boletera/'+qa.cerrado
  const propio=ruta==='/app/boletera/'+qa.propio
  const index=propio?qa.propioIndex:qa.index
  const selector='circle.libre[data-i="'+index+'"]'
  await until(()=>$(selector)&&$('#pagar').textContent.includes(propio||importado?'Pagar':'Apartar'))
  await document.fonts.ready
  function check(){
    const bounds=s=>$(s).getBoundingClientRect()
    if(bounds('.boletera header a').top<45||bounds('#leyenda').bottom>bounds('#carrito').top+1)throw Error('overlap')
  }
  await shot(propio?'propio-plano':importado?'importado-plano':'plano')
  check()
  const svg=$('#mapa svg')
  // Synthetic touches do not have an OS pointer capture.
  const capture=svg.setPointerCapture
  svg.setPointerCapture=()=>{}
  for(let n=0;n<4&&!$('.mapa-asiento.elegido');n++){
    const c=$(selector),r=c.getBoundingClientRect()
    const x=r.x+r.width/2,y=r.y+r.height/2
    for(const type of ['pointerdown','pointerup'])c.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:1,clientX:x,clientY:y}))
    await wait(600)
  }
  svg.setPointerCapture=capture
  if(!$(selector+'.elegido')||$('#pagar').disabled)throw Error('selection')
  check()
  if(propio){
    if(!/Pagar/.test($('#pagar').textContent))throw Error('cobro stripe')
    await shot('propio-seleccion')
    location.assign('/app/boletera/'+qa.cerrado)
    return
  }
  if(importado){
    if(!$('#total').textContent.includes('750')||!$('.mapa-asiento.ocupado'))throw Error('precio u ocupación')
    await shot('importado-stripe')
    location.assign('/app/boletera/'+qa.abierto)
    return
  }
  if(!$('#total').textContent.includes('768.75')||!$('#desglose-wix').innerText.includes('18.75'))throw Error('comisión del plano')
  check()
  await shot('seleccion')
  $('#pagar').click()
  await until(()=>$('#revision-wix[open] input[name=firstName]'))
  for(const [key,value] of Object.entries({firstName:'Prueba',lastName:'Fénix',email:'prueba@example.com',phone:'2025550143',comment:'Prueba sin compra'})){
    const input=$('#revision-wix [name='+key+']')
    input.value=value
    input.dispatchEvent(new Event('input',{bubbles:true}))
  }
  await shot('asistente')
  $('#revision-wix [data-next]').click()
  await until(()=>$('#revision-wix [data-items]').getClientRects().length && $('#revision-wix [data-items]').innerText.includes('750'))
  if(!$('#revision-wix [data-total]').innerText.includes('768.75')||!$('#revision-wix [data-delta]').innerText.includes('18.75'))throw Error('comisión del resumen')
  await shot('resumen')
  location.assign('/app/congresos/'+qa.simple)
})().catch(async e=>{
  const error=document.createElement('p')
  error.textContent=String(e).slice(0,120)
  error.style='position:fixed;top:100px;left:10px;z-index:9999;background:white;color:crimson'
  document.body.append(error)
  await fetch('/api/qa',{method:'POST',body:'error'})
})
