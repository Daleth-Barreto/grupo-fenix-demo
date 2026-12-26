import { getEnv } from './server-env'
import type { WixConfig } from './wix-orders'

export function wixConfig(): WixConfig | null {
  const siteId=getEnv('WIX_SITE_ID').trim()
  const apiKey=getEnv('WIX_API_KEY').trim()
  const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
  if (!apiKey || !uuid.test(siteId)) return null
  try {
    const events=JSON.parse(getEnv('WIX_EVENT_MAP')) as Record<string,string>
    const pairs=Object.entries(events)
    if (!pairs.length || pairs.length>100 || !pairs.every(([a,b])=>uuid.test(a)&&uuid.test(b))) return null
    return {siteId,apiKey,events}
  } catch { return null }
}
