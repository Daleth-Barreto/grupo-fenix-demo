import { wixEventUrl } from './wix-event'
import { adminFetch } from './admin-fetch'
export async function importWix(value: string) {
  const url = wixEventUrl(value)?.replace(/\/$/,'')
  if (!url) throw Error('Pega una ficha pública de eventosgrupofenix.com/event-details/.')
  const res = await adminFetch('/api/admin/import-wix',{method:'POST',body:JSON.stringify({url})})
  const result = await res.json().catch(()=>null) as {plan?:unknown;error?:string} | null
  if (!res.ok || !result?.plan) throw Error(result?.error || 'No se pudo leer Wix. Inténtalo de nuevo.')
  return result
}
