import { Capacitor } from '@capacitor/core'
import { wixEventUrl } from './wix-event'
import capture from './wix-capture.js?raw'
import picker from './wix-picker.js?raw'

import { adminFetch } from './admin-fetch'
export async function importWix(value: string) {
  const url = wixEventUrl(value)?.replace(/\/$/,'')
  if (!url) throw Error('Pega una ficha pública de eventosgrupofenix.com/event-details/.')
  if (!Capacitor.isNativePlatform()) {
    const res = await adminFetch('/api/admin/import-wix',{method:'POST',body:JSON.stringify({url})})
    const result = await res.json().catch(()=>null) as {plan?:unknown;error?:string} | null
    if (!res.ok || !result?.plan) throw Error(result?.error || 'No se pudo leer Wix. Inténtalo de nuevo.')
    return result
  }
  const { InAppBrowser } = await import('@capgo/capacitor-inappbrowser')
  return new Promise((resolve,reject) => {
    const listeners: {remove:()=>Promise<void>}[] = []
    let done = false
    const finish = (plan?: unknown) => {
      if (done) return
      done = true
      clearTimeout(timer)
      for (const listener of listeners) void listener.remove()
      if (plan) {
        void InAppBrowser.close()
        resolve({plan})
      } else reject(Error('No se recibió el plano. Importa el archivo JSON de Wix.'))
    }
    const timer = setTimeout(()=>finish(),45000)
    async function listen(url: string) {
      listeners.push(await InAppBrowser.addListener('messageFromWebview', ({detail})=>{
        if (detail?.url === url && Array.isArray(detail.plan?.sections)) finish(detail.plan)
      }))
      listeners.push(await InAppBrowser.addListener('closeEvent',()=>finish()))
      await InAppBrowser.openWebView({
        url, javascriptBridgeOrigins:[new URL(url).origin], isPresentAfterPageLoad:true,
        preShowScript:capture + '\n;' + picker, title:'Importar plano',
      })
    }
    listen(url).catch(()=>finish())
  })
}
