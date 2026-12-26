import type { APIRoute } from 'astro'
import { requireRole } from '../../../lib/admin-auth'
import { getEnv } from '../../../lib/server-env'
import { getEvent } from '../../../lib/catalog'
import { fetchWixTickets } from '../../../lib/wix-orders'

export const prerender = false
const reply = (data:unknown,status=200) => Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',Vary:'Authorization',
}})

export const GET:APIRoute = async ({request,locals}) => {
  const appId = getEnv('WIX_APP_ID')
  const secret = getEnv('WIX_APP_SECRET')
  const instance = getEnv('WIX_INSTANCE_ID')
  const map = getEnv('WIX_EVENT_MAP')
  if (!appId || !secret || !instance || !map) return reply({enabled:false})
  const auth = await requireRole(request,locals,['student','admin','instructor'])
  if (!auth.ok) return auth.response
  if (!auth.emailVerified || !auth.email) return reply({error:'Verifica tu correo para consultar los boletos de Wix.'},403)
  try {
    const events = JSON.parse(map) as Record<string,string>
    const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
    if (!Object.entries(events).every(([key,value])=>uuid.test(key)&&uuid.test(value))) throw Error()
    const tickets = await fetchWixTickets({appId,secret,instance,events},auth.email)
    const details = new Map(await Promise.all([...new Set(tickets.map(t=>t.event))].map(async id =>
      [id,await getEvent(id)] as const)))
    return reply({enabled:true,tickets:tickets.map(t=>{
      const event = details.get(t.event)
      return {...t,title:event?.title ?? 'Grupo Fénix',date:event?.date_start,location:event?.location}
    })})
  } catch {
    return reply({error:'Wix no respondió. Vuelve a consultar tus boletos en unos minutos.'},503)
  }
}
