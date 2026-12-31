import { wixEventUrl, wixTicketsUrl } from './wix-event.ts'
import { planoDesdeWix, type ImportacionWix, type Ocupacion } from './plano-wix.ts'
import type { Plano } from './plano.ts'

type Design = {plano:Plano; wix?:Ocupacion; cobro?:'stripe'}
/** El admin elige con qué se cobra: un plano importado de Wix también puede cobrarse con Stripe. */
export function esWix(d:Design) {
  if (d.cobro==='stripe') return false
  return !!d.wix || d.plano.zonas.some(z=>z.clave.startsWith('wix-'))
}

// Agrupa las lecturas simultáneas por instancia. Nunca usar el caché para autorizar una venta.
export function lectorWix(read:(url:string)=>Promise<ImportacionWix>,now=Date.now) {
  const cache=new Map<string,{until:number; result:Promise<ReturnType<typeof planoDesdeWix> & {definitions:Record<string,string>}>}>()
  let active=0
  const get=async (d:Design)=>{
    const url=wixEventUrl(d.wix?.sourceUrl)
    if(!url || !d.wix?.eventId) throw Error('Vuelve a importar el enlace de Wix y guarda el plano para activar la sincronización.')
    let entry=cache.get(url)
    if(!entry || entry.until<=now()){
      for(const [key,v] of cache) if(v.until<=now()) cache.delete(key)
      if(active>=2 || cache.size>=24) throw Error('Wix está ocupado. Vuelve a intentarlo en unos segundos.')
      active++
      const item={until:Infinity,result:read(url).then(data=>{
        const ids:Record<string,string>={}
        for(const category of data.plan.categories??[]){
          const ext=(category as {externalId?:string}).externalId
          if(ext?.startsWith('wix.events.v1.ticket_definition:')) ids['wix-'+category.id]=ext.split(':')[1]
        }
        return {...planoDesdeWix(data),definitions:ids}
      })}
      cache.set(url,item)
      item.result.then(()=>{item.until=now()+20000},()=>{item.until=now()+5000}).finally(()=>{active--})
      entry=item
    }
    const fresh=await entry.result
    const w=fresh.wix
    const positions=(p:Plano)=>p.filas.flatMap(f=>f.asientos.map(a=>JSON.stringify([a[0],a[1],f.zona,f.fila,f.seccion]))).sort()
    if(!w || w.eventId!==d.wix.eventId || w.sourceUrl!==url || d.plano.areas.length ||
       JSON.stringify(positions(d.plano))!==JSON.stringify(positions(fresh.plano))){
      throw Error('El evento o la distribución cambió en Wix. Revisa el enlace y vuelve a importar el plano.')
    }
    return {definitions:fresh.definitions,wix:w,prices:fresh.precios,link:wixTicketsUrl(url)}
  }
  return Object.assign(get,{invalidate(d:Design){
    const url=wixEventUrl(d.wix?.sourceUrl)
    if(url)cache.delete(url)
  }})
}

export const consultarWix=lectorWix(async url=>{
  const {readWixPlan}=await import('./wix-plan.ts')
  return readWixPlan(url)
})
