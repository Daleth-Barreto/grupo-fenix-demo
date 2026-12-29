import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { ownedTickets, setSeats } from '../src/lib/wix-orders.ts'

const endpoint = 'https://grupo-fenix-demo.vercel.app/api/wix/compra'
const base = 'automations-service/v2/automations'
const name = 'Grupo Fénix · Aviso de compra en Mis boletos'
const guid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i

export function client(env, request=fetch) {
  if (!env.WIX_API_KEY?.trim()) throw Error('Falta WIX_API_KEY en .env.local')
  if (!guid.test(env.WIX_SITE_ID)) throw Error('Falta WIX_SITE_ID válido')
  return async (path, body) => {
    const response = await request('https://www.wixapis.com/'+path, {
      method:body ? 'POST':'GET', redirect:'error', cache:'no-store',
      signal:AbortSignal.timeout(15000),
      headers:{Authorization:env.WIX_API_KEY.trim(),'wix-site-id':env.WIX_SITE_ID,'Content-Type':'application/json'},
      body:body && JSON.stringify(body)
    })
    if (!response.ok) throw Error('Wix '+response.status+' en '+path.split('?')[0].replace(/\/[a-f0-9-]{36}$/i,''))
    return response.json()
  }
}

async function catalog(call, type) {
  const rows=[]
  for (let page=0;page<30;page++) {
    const result=await call('v1/'+type+'/resolve',{query:{paging:{limit:100,offset:rows.length}}})
    const items=type==='triggers'?result.results:result.actions
    if (!Array.isArray(items)) throw Error('Respuesta de catálogo desconocida')
    rows.push(...items)
    const meta=result.pagingMetadata
    if (!items.length || (meta?.total!=null ? rows.length>=meta.total : items.length<100)) return rows
  }
  throw Error('Catálogo incompleto')
}

export async function discover(call) {
  const triggers=await catalog(call,'triggers')
  const actions=await catalog(call,'actions')
  return {
    triggers:triggers.filter(t=>/ticket|entrada|boleto|events?[-_.]|order.paid/i.test(t.triggerKey+' '+t.displayName))
      .map(({appId,triggerKey,payloadDataSchema,filters})=>({appId,triggerKey,payloadDataSchema,filters:filters?.map(f=>f.staticFieldKey)})),
    actions:actions.filter(a=>/webhook|http/i.test(a.actionKey+' '+a.displayName))
      .map(({appId,actionKey,inputSchema})=>({appId,actionKey,inputSchema}))
  }
}

// Inspect one paid purchase in memory. Never print buyer, QR, PDF, or reservation identifiers.
export async function probe(call, events) {
  const eventId=Object.keys(events)[0]
  if (!guid.test(eventId)) throw Error('Falta el evento en WIX_EVENT_MAP')
  const read=path=>call('events/v1/'+path)
  const params=new URLSearchParams({eventId,status:'PAID',sort:'created:desc',limit:'1'})
  for (const f of ['DETAILS','TICKETS','FORM']) params.append('fieldset',f)
  const {orders}=await read('orders?'+params)
  await read('tickets?eventId='+eventId+'&limit=1&fieldset=TICKET_DETAILS')
  const order=orders?.[0]
  if (!order) return {pedidos:true,boletos:true,muestra:false}
  const cards=ownedTickets([order],order.email??'',events)
  const result={pedidos:true,boletos:true,muestra:true,qr:cards.length>0,pdf:cards.some(c=>c.pdf),reserva:!!order.reservationId}
  if (cards.length && order.reservationId) {
    await setSeats(order,read)
    result.asiento=order.tickets.some(t=>!!(t.ticketDetails?.seatLabel || t.seat?.seatLabel))
  }
  return result
}

// The site's provider determines the field names. Never guess them or send the full payload.
export function draft(catalog, spec, secret) {
  const trigger=catalog.triggers.find(t=>t.appId===spec.triggerAppId && t.triggerKey===spec.triggerKey)
  const action=catalog.actions.find(a=>a.appId===spec.actionAppId && a.actionKey===spec.actionKey)
  if (!trigger || !action || !secret || secret.length<32) throw Error('Revisa el catálogo y el secreto de automatización')
  if (!/^[\w.]+$/.test(spec.orderPath??'')) throw Error('Falta la ruta del número de pedido')
  let field=trigger.payloadDataSchema
  for (const part of spec.orderPath.split('.')) field=field?.properties?.[part]
  if (!field || !/order_?number$/i.test(spec.orderPath)) throw Error('Número de pedido ausente del esquema')
  const template=JSON.stringify(spec.inputMapping??{})
  if (['$URL','$SECRET','$ORDER'].some(key=>template.split('"'+key+'"').length!==2) ||
      /https?:|\{\{|\$payload/i.test(template)) throw Error('Mapeo HTTP inválido')
  const values=new Map([['$URL',endpoint],['$SECRET',secret],['$ORDER',"{{ var('"+spec.orderPath+"') }}"]])
  const inputMapping=JSON.parse(template,(_,value)=>values.get(value)??value)
  const id=randomUUID()
  const filters=[]
  if (spec.eventId) {
    if (!guid.test(spec.eventId) || !trigger.filters?.includes('eventId')) throw Error('Revisa el filtro de evento')
    filters.push({id:randomUUID(),fieldKey:'eventId',filterExpression:"{{ contains(['"+spec.eventId+"'] ; var('eventId')) }}"})
  }
  return {origin:'USER',name,configuration:{
    status:'ACTIVE',trigger:{appId:trigger.appId,triggerKey:trigger.triggerKey,filters},
    rootActionIds:[id],actions:{[id]:{id,type:'APP_DEFINED',appDefinedInfo:{
      appId:action.appId,actionKey:action.actionKey,inputMapping
    }}}
  }}
}

export async function saveDraft(call,automation,save=false) {
  const validation=await call(base+'/validate',{automation})
  if (validation.status!=='VALID') throw Error('Wix no validó la automatización sin advertencias')
  if (!save) return 'Validada, sin guardar'
  const result=await call(base+'/drafts',{automation})
  if (!guid.test(result.automation?.id)) throw Error('Revisa el borrador en Wix antes de reintentar')
  return 'Borrador sin publicar '+result.automation.id
}

async function main() {
  const env=process.env
  const call=client(env)
  const mode=process.argv[2]??'check'
  if (mode==='check') {
    for (const [label,run] of [
      ['Eventos',()=>probe(call,JSON.parse(env.WIX_EVENT_MAP))],
      ['Automatizaciones',()=>discover(call)]
    ]) {
      try { console.log(label,JSON.stringify(await run(),null,2)) }
      catch (error) {
        console.error(label,/^Wix \d+ en /.test(error.message)?error.message:'No se pudo comprobar')
        process.exitCode=1
      }
    }
    return
  }
  if (!['validate','draft'].includes(mode)) throw Error('Modo inválido')
  const spec=JSON.parse(await readFile('sandbox/wix-fenix.json','utf8'))
  const secret=env.WIX_AUTOMATION_SECRET || (await readFile('.vercel/wix-automation-secret.txt','utf8')).trim()
  const automation=draft(await discover(call),spec,secret)
  console.log(await saveDraft(call,automation,mode==='draft'))
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  main().catch(error=>{
    console.error(/^(Falta |Wix |Revisa |Número |Mapeo )/.test(error.message)?error.message:'Revisa la conexión y configuración local.')
    process.exitCode=1
  })
}
