import { wixEventUrl } from './wix-event'
import { adminFetch } from './admin-fetch'
import type { Plano } from './plano'

export type PlanoImportado = { plano: Plano; precios: Record<string, number | null>; wix?: { occupied: string[]; importedAt?: string } }

export async function importWix(value: string): Promise<PlanoImportado> {
  const url = wixEventUrl(value)?.replace(/\/$/,'')
  if (!url) throw Error('Pega una ficha pública de eventosgrupofenix.com/event-details/.')
  const res = await adminFetch('/api/admin/import-wix',{method:'POST',body:JSON.stringify({url})})
  const result = await res.json().catch(()=>null) as (Partial<PlanoImportado> & {error?:string}) | null
  if (!res.ok || !result?.plano) throw Error(result?.error || 'No se pudo leer Wix. Inténtalo de nuevo.')
  return result as PlanoImportado
}
