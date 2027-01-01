import { createClient } from '@supabase/supabase-js'
import { getEnv } from './server-env'
import type { WixConfig } from './wix-orders'

export async function wixConfig(): Promise<WixConfig | null> {
  const siteId=getEnv('WIX_SITE_ID').trim()
  const apiKey=getEnv('WIX_API_KEY').trim()
  const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
  if (!apiKey || !uuid.test(siteId)) return null
  try {
    const events: Record<string,string> = {}
    const manual=Object.entries(JSON.parse(getEnv('WIX_EVENT_MAP')||'{}') as Record<string,string>)
    for(const [key,value] of manual) {
      if(!uuid.test(key)||!uuid.test(value))return null
      events[key]=value
    }
    const db=createClient(getEnv('PUBLIC_SUPABASE_URL'),getEnv('PUBLIC_SUPABASE_ANON_KEY'),{auth:{persistSession:false}})
    const {data,error}=await db.from('events').select('id,wix_event_id').eq('published',true).not('wix_event_id','is',null)
    if(error && error.code!=='42703') throw Error('No se pudo verificar la vinculación Wix.')
    for(const {id,wix_event_id:key} of data??[]){
      if(!uuid.test(key)||!uuid.test(id))continue
      if(events[key] || Object.values(events).includes(id))continue
      events[key]=id
    }
    if(!Object.keys(events).length)return null
    return {siteId,apiKey,events}
  } catch { return null }
}
