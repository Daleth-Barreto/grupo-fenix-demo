import { eventoDesdeWix, type EventoWix } from './wix-eventos-datos.ts'
import { wixEventUrl } from './wix-event.ts'
import { planoDesdeWix, type ImportacionWix } from './plano-wix.ts'
import { validarPlano } from './plano.ts'

import type { TarifaWix as Tarifa } from '../types/index.ts'
type Cred = {siteId:string; apiKey:string}
type Money = {value?:string;currency?:string}
type Congreso = EventoWix & { tarifas?:Tarifa[]; design?:ReturnType<typeof convertirMapa>; aviso?:string }
type Definition = {
  eventId:string; id:string; name:string; hidden?:boolean; saleStatus:string; feeType:string
  pricingMethod?:{free?:boolean; fixedPrice?:Money;pricingOptions?:{optionDetails?:{optionId?:string;name:string;price?:Money}[]}}
}

export function tarifasVisibles(items:Definition[], event:string):Tarifa[] {
  return items.filter(t=>t.eventId===event && !t.hidden && t.id && t.name?.trim()).map(t=>{
    const mxn=(p?:Money)=>p?.currency==='MXN' && Number.isFinite(Number(p.value)) && Number(p.value)>0 ? Number(p.value) : null
    const options=(t.pricingMethod?.pricingOptions?.optionDetails??[]).map(o=>({name:o.name.slice(0,120),price:mxn(o.price)}))
    const amounts=options.flatMap(o=>o.price==null?[]:[o.price])
    return {id:t.id,name:t.name.trim().slice(0,150),options,
      deposit:/reservaci[oó]n|anticipo|apartado/i.test(t.name),
      price:t.pricingMethod?.free ? 0 : amounts.length ? Math.min(...amounts) : mxn(t.pricingMethod?.fixedPrice),
      status:t.saleStatus||'UNKNOWN',fee:t.feeType==='FEE_ADDED_AT_CHECKOUT'}
  })
}

function convertirMapa(data:ImportacionWix,id:string,url:string,tarifas:Tarifa[]) {
  const {plano,precios,wix}=planoDesdeWix(data)
  if (!wix || wix.eventId!==id || wix.sourceUrl!==url || validarPlano(plano).length) throw Error('Plano inconsistente')
  for(const category of data.plan.categories??[]){
    const t=tarifas.find(t=>'wix.events.v1.ticket_definition:'+t.id===category.externalId)
    if(!t || t.status!=='SALE_STARTED') precios['wix-'+category.id]=null
  }
  return {plano,prices:precios,blocked:[],wix}
}

export async function leerCatalogo(cred:Cred,request:typeof fetch,readPlan:(url:string)=>Promise<ImportacionWix>) {
  async function query(path:string, key:string, filter:object, extra:object={}) {
    const result=[]
    for(let offset=0;offset<=200;offset+=100){
      const res=await request('https://www.wixapis.com/'+path+'/query',{
        method:'POST',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000),
        headers:{Authorization:cred.apiKey,'wix-site-id':cred.siteId,'Content-Type':'application/json'},
        body:JSON.stringify({...extra,query:{filter,paging:{limit:100,offset}}})
      })
      if(!res.ok)throw Error('Error '+res.status+' al consultar '+key+' en Wix.')
      const page=(await res.json() as Record<string,unknown>)[key]
      if(!Array.isArray(page))throw Error('Respuesta incompleta de Wix.')
      result.push(...page)
      if(result.length>200) throw Error('Más de 200 resultados en '+key+'. Divide la sincronización.')
      if(page.length<100)break
    }
    return result
  }
  const rows=await query('events/v3/events','events',{status:{$in:['UPCOMING','STARTED','CANCELED']}},
    {fields:['DETAILS','URLS','REGISTRATION'],includeDrafts:false})
  const items:Congreso[]=[]
  for(const row of rows){
    const event:Congreso|null=eventoDesdeWix(row)
    if(!event)continue
    items.push(event)
    const url=wixEventUrl(event.wix_event_url)
    event.wix_event_url=url??''
    if(event.canceled || row.registration?.type!=='TICKETING')continue
    try {
      const definitions=await query('events-ticket-definitions/v3/ticket-definitions','ticketDefinitions',{eventId:{$eq:event.wix_event_id}})
      event.tarifas=tarifasVisibles(definitions,event.wix_event_id)
    } catch {
      event.aviso='No se pudieron leer las tarifas'
      continue
    }
    if(row.registration.tickets?.stockManagerAppId){
      try {
        if(!url)throw Error()
        event.design=convertirMapa(await readPlan(url),event.wix_event_id,url,event.tarifas)
      } catch { event.aviso='Plano pendiente de importar' }
    }
  }
  return items
}
