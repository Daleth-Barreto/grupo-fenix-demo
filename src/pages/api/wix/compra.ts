import type { APIRoute } from 'astro'
import { createClient } from '@supabase/supabase-js'
import { getEnv } from '../../../lib/server-env'
import { wixConfig } from '../../../lib/wix-config'
import { automationOrder, verifyWixOrder } from '../../../lib/wix-orders'

export const prerender=false
export const POST:APIRoute=async ({request})=>{
  const secret=getEnv('WIX_AUTOMATION_SECRET')
  if (secret.length<32) return new Response(null,{status:503})
  if (Number(request.headers.get('content-length'))>8192) return new Response(null,{status:413})
  const input=await request.json().catch(()=>null)
  const number=automationOrder(input,secret)
  if (number===null) return new Response(null,{status:401})
  if (!number) return new Response(null,{status:400})
  const config=wixConfig()
  if (!config) return new Response(null,{status:503})
  try {
    // La automatización solo indica qué pedido consultar. El comprador y pago se leen de Wix.
    const order=await verifyWixOrder(config,number)
    if (!order) return new Response(null,{status:202})
    const db=createClient(getEnv('PUBLIC_SUPABASE_URL'),getEnv('PUBLIC_SUPABASE_ANON_KEY'),{auth:{persistSession:false}})
    const {error}=await db.rpc('fenix_wix_notice',{
      token:getEnv('SEATJS_SERVER_KEY'),eid:order.event,buyer_email:order.email,order_ref:order.orderNumber,
    })
    if (error) throw Error()
    return new Response(null,{status:204})
  } catch { return new Response(null,{status:502}) }
}
