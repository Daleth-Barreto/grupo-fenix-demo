// Solo en el WebView de importación iniciado por el administrador.
(() => {
  if (location.origin !== 'https://www.eventosgrupofenix.com' || !location.pathname.startsWith('/event-details/')) return
  const url = location.origin + location.pathname.replace(/\/$/, '')
  const summary = value => {
    const source = new URL(value, location.href)
    return source.origin === location.origin &&
      source.pathname.startsWith('/_api/seating-reservations/v1/reservations/seating-reservation-summary/')
  }
  function send(data) {
    if (data?.plan?.sections) window.mobileApp?.postMessage({detail:{url,plan:data.plan}})
  }
  const originalFetch = window.fetch
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this,args)
    if (response.ok && response.url && summary(response.url)) response.clone().json().then(send).catch(()=>{})
    return response
  }
  const open = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (...args) {
    if (summary(args[1])) this.addEventListener('load',()=>{
      if (this.status !== 200) return
      try { send(this.responseType === 'json' ? this.response : JSON.parse(this.responseText)) } catch {}
    },{once:true})
    return open.apply(this,args)
  }
})()
