import { Capacitor } from '@capacitor/core'
import { wixTicketsUrl } from './wix-event'
import picker from './wix-picker.js?raw'

/** La reserva ya contiene los asientos. Nunca ejecutar el selector en el formulario de pago. */
export async function openWixPayment(value:string) {
  const u=new URL(value)
  if(u.origin!=='https://www.eventosgrupofenix.com' || u.username || u.password ||
    !/^\/event-details\/[a-z0-9-]+\/ticket-form$/i.test(u.pathname) ||
    !/^\?reservationId=[a-f\d-]{36}$/i.test(u.search) || u.hash) throw Error('Enlace de pago inválido.')
  if(!Capacitor.isNativePlatform()) return location.assign(u.href)
  const {InAppBrowser, ToolBarType}=await import('@capgo/capacitor-inappbrowser')
  await InAppBrowser.openWebView({url:u.href,toolbarType:ToolBarType.NAVIGATION,title:'Pagar en Wix'})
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
