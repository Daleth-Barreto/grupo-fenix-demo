import { Capacitor } from '@capacitor/core'
import { wixTicketsUrl } from './wix-event'
import picker from './wix-picker.js?raw'
import prefill from './wix-prefill.js?raw'
import steps from './wix-steps.js?raw'

/** La reserva ya contiene los asientos. Nunca ejecutar el selector en el formulario de pago. */
type Attendees={buyer:{firstName:string;lastName:string;email:string};guests:Record<string,string>[];separate:boolean}
export function paymentUrl(value:string) {
  const u=new URL(value)
  if(u.origin!=='https://www.eventosgrupofenix.com' || u.username || u.password ||
    !/^\/event-details\/[a-z0-9-]+\/ticket-form$/i.test(u.pathname) ||
    !/^\?reservationId=[a-f\d-]{36}$/i.test(u.search) || u.hash) throw Error('Enlace de pago inválido.')
  return u
}
export async function openWixPayment(value:string,data?:Attendees) {
  const u=paymentUrl(value)
  if(!Capacitor.isNativePlatform()) return location.assign(u.href)
  const {InAppBrowser, ToolBarType}=await import('@capgo/capacitor-inappbrowser')
  const options={url:u.href,toolbarType:ToolBarType.NAVIGATION,title:'Pagar en Wix',javascriptBridgeOrigins:[]}
  if(!data?.guests.length){await InAppBrowser.openWebView(options);return}
  // A preShowScript can run again on bank redirects. Target only this window's first load.
  let target:string|undefined
  const loaded=new Set<string>()
  let done=false
  const listener=await InAppBrowser.addListener('browserPageLoaded',({id})=>{
    if(id)loaded.add(id)
    void fillOnce()
  })
  const timer=setTimeout(stop,30000)
  function stop(){
    if(done)return
    done=true
    clearTimeout(timer)
    void listener.remove()
  }
  async function fillOnce(){
    if(done||!target||!loaded.has(target))return
    stop()
    // No URL parameters, storage, or messages broadcast to other WebViews.
    const code=prefill.trim()+'('+JSON.stringify(u.href)+','+JSON.stringify(data)+','+steps.trim()+').catch(()=>{});void 0'
    await InAppBrowser.executeScript({id:target,code}).catch(()=>{})
  }
  try{
    target=(await InAppBrowser.openWebView(options)).id
    await fillOnce()
  }catch(error){stop();throw error}
}

export async function openWix(value: string) {
  const url = wixTicketsUrl(value)
  if (!url) throw new Error('Enlace de congreso inválido.')
  const { InAppBrowser, ToolBarType } = await import('@capgo/capacitor-inappbrowser')
  await InAppBrowser.openWebView({
    url,
    isPresentAfterPageLoad: true,
    preShowScript: 'await ' + picker,
    toolbarType: ToolBarType.NAVIGATION,
    title: 'Entradas',
  })
}

if (Capacitor.isNativePlatform()) {
  let opening = false
  document.addEventListener('click', async (event) => {
    if (event.defaultPrevented || !(event.target instanceof Element)) return
    const anchor = event.target.closest('a[href]') as HTMLAnchorElement | null
    const url = wixTicketsUrl(anchor?.href)
    if (!url || anchor?.hash !== '#tickets-picker' || anchor.hasAttribute('data-external')) return
    event.preventDefault()
    if (opening) return
    opening = true
    anchor.setAttribute('aria-busy', 'true')
    try {
      await openWix(url)
    } catch {
      window.open(url, '_blank', 'noopener,noreferrer')
    } finally {
      anchor.removeAttribute('aria-busy')
      opening = false
    }
  })
}
