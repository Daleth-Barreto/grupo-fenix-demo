import type { APIRoute } from 'astro'
import { requireRole } from '../../../lib/admin-auth'
import { wixConfig } from '../../../lib/wix-config'
import { getEvent } from '../../../lib/catalog'
import { fetchWixTickets } from '../../../lib/wix-orders'

export const prerender = false
const reply = (data:unknown,status=200) => Response.json(data,{status,headers:{
  'Cache-Control':'private, no-store',Vary:'Authorization',
}})

export const GET:APIRoute = async ({request,locals}) => {
  const config=(await wixConfig())
  if (!config) return reply({enabled:false})
  const auth = await requireRole(request,locals,['student','admin','instructor'])
  if (!auth.ok) return auth.response
  if (!auth.emailVerified || !auth.email) return reply({error:'Verifica tu correo para consultar los boletos de Wix.'},403)
  try {
    const tickets = await fetchWixTickets(config,auth.email)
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
