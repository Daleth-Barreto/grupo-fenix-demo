import { consultarWix } from './wix-disponibilidad.ts'
import { wixEventUrl } from './wix-event.ts'
import { WixProblem } from './wix-reservas.ts'
import type { WixConfig } from './wix-orders.ts'
import type { Plano } from './plano.ts'
import type { Ocupacion } from './plano-wix.ts'

type MapSource = { plano: Plano; wix?: Ocupacion }
export const importado = (d:MapSource) => !!d.wix || d.plano.zonas.some(z=>z.clave.startsWith('wix-'))

// Stripe no bloquea el inventario de Wix. Una pausa, un evento agotado o una
// captura antigua nunca habilitan la venta. El canal debe permanecer cerrado.
export async function inventarioStripe(
  event:string, design:MapSource, previous:MapSource|null, config:WixConfig|null,
  read=consultarWix, request=fetch
):Promise<Ocupacion|undefined> {
  const mapped=config && Object.values(config.events).includes(event)
  if(!mapped && !importado(design) && !(previous && importado(previous)))return
  const id=design.wix?.eventId
  const url=wixEventUrl(design.wix?.sourceUrl)
  if(!id || !url || !config || config.events[id]!==event ||
    (previous?.wix?.eventId && previous.wix.eventId!==id)) {
    throw new WixProblem('No se puede verificar el origen de este plano. Importa el enlace de Wix vinculado al congreso.')
  }
  const cerrado=async()=>{
    const res=await request('https://www.wixapis.com/events/v3/events/'+id+'?fields=REGISTRATION',{
      headers:{Authorization:config.apiKey,'wix-site-id':config.siteId},
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)
    })
    if(!res.ok)throw Error()
    const {event:info}=await res.json() as {event?:{id:string;slug:string;registration?:{type:string;status:string}}}
    if(!info || info.id!==id || info.registration?.type!=='TICKETING' ||
       url.replace(/\/$/,'')!=='https://www.eventosgrupofenix.com/event-details/'+info.slug) throw Error()
    if(info.registration.status!=='CLOSED_MANUALLY')
      throw new WixProblem('Stripe está pausado. Cierra manualmente la venta en Wix y mantenla cerrada mientras uses Stripe.')
  }
  try {
    await cerrado()
    read.invalidate(design)
    const {wix}=await read(design)
    if(wix.eventId!==id || wix.sourceUrl!==url || !Array.isArray(wix.occupied))throw Error()
    await cerrado()
    return wix
  } catch(error) {
    if(error instanceof WixProblem)throw error
    throw new WixProblem('No se pudo verificar el cierre y las butacas en Wix. Stripe queda pausado.',503)
  }
}
