import { Capacitor } from '@capacitor/core'
import { wixTicketsUrl } from './wix-event'
import picker from './wix-picker.js?raw'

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
