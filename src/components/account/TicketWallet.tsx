import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { adminFetch } from '../../lib/admin-fetch'
import TicketCard, { type Ticket, type WixEntry, type LocalEntry } from './TicketCard'

type Result = { tickets: Ticket[]; message?: string }
type Source = Ticket['source']

async function load(source: Source, signal: AbortSignal): Promise<Result> {
  const endpoint = source==='wix' ? '/api/account/wix-tickets' : '/api/account/seat-tickets'
  const response = await adminFetch(endpoint,{signal})
  if (response.status===401 && !signal.aborted) {
    location.replace('/app/login?next=/app/mis-boletos')
    throw Error()
  }
  if (source==='wix' && response.status===403) {
    return {tickets:[],message:'Verifica tu correo para ver tus entradas de Wix.'}
  }
  if (!response.ok) throw Error()
  const data = await response.json() as {enabled?:boolean; pending?:number; tickets?: (WixEntry | LocalEntry)[]}
  if (source==='wix' && data.enabled===false) return {tickets:[]}
  if (!Array.isArray(data.tickets)) throw Error()
  const tickets = await Promise.all(data.tickets.map(async (entry): Promise<Ticket> => {
    const image = (text:string) => QRCode.toDataURL(text,{width:520,margin:4,errorCorrectionLevel:'M'}).catch(()=>'')
    if (source==='wix') {
      if (!('checkInUrl' in entry)) throw Error()
      return {...entry,source,image:entry.used?'':await image(entry.checkInUrl)}
    }
    return {...entry,source,image:await image('FENIX-TEST:'+entry.code)}
  }))
  return {tickets,message:data.pending ? 'Hay pagos por confirmar. Actualiza en unos segundos.' : undefined}
}

export default function TicketWallet() {
  const [results,setResults] = useState<Partial<Record<Source,Result>>>({})
  const [refresh,setRefresh] = useState(0)
  useEffect(()=>{
    const controller = new AbortController()
    const timeout = window.setTimeout(()=>controller.abort(),30000)
    let active = true
    const resume = () => { if (document.visibilityState==='visible') setRefresh(n=>n+1) }
    document.addEventListener('visibilitychange',resume)
    // Un QR anulado no debe seguir disponible al regresar a la app.
    setResults({})
    for (const source of ['wix','app'] as const) {
      load(source,controller.signal).catch(()=>({
        tickets:[],message:'No se pudieron cargar las entradas de '+(source==='wix'?'Wix':'la app')+'. Vuelve a actualizar.'
      })).then(result=>{
        if (active) setResults(prev=>({...prev,[source]:result}))
      })
    }
    return ()=>{
      active=false
      window.clearTimeout(timeout)
      controller.abort()
      document.removeEventListener('visibilitychange',resume)
    }
  },[refresh])

  const busy = !results.wix || !results.app
  const messages = [results.wix?.message,results.app?.message].filter(Boolean)
  const tickets = [...(results.wix?.tickets ?? []), ...(results.app?.tickets ?? [])]
  const rank = (ticket:Ticket) => ticket.source==='app' ? 1 : ticket.used ? 2 : 0
  tickets.sort((a,b)=>rank(a)-rank(b)||(a.date||'9999').localeCompare(b.date||'9999'))
  return <>
    <div className="flex items-center justify-between gap-2">
      <h1 className="text-2xl font-bold tracking-tight text-primary">Mis boletos</h1>
      <button type="button" disabled={busy} onClick={()=>setRefresh(n=>n+1)}
        className="inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-semibold text-primary disabled:opacity-60">
        <span aria-hidden="true" className={'material-symbols-outlined text-xl '+(busy?'motion-safe:animate-spin':'')}>refresh</span>
        {busy?'Buscando…':'Actualizar'}
      </button>
    </div>
    {messages.map(m=><p key={m} role="status" className="rounded-xl bg-surface-container-low p-3 text-sm">{m}</p>)}
    {!tickets.length && !messages.length && (busy ?
      <p role="status" className="py-12 text-center text-sm">Consultando tus boletos…</p> :
      <div className="rounded-3xl border border-surface-variant bg-surface-container-low p-6 text-center">
        <span aria-hidden="true" className="material-symbols-outlined text-4xl text-primary">confirmation_number</span>
        <h2 className="mt-3 text-lg font-bold text-primary">Aún no tienes boletos</h2>
        <p className="my-3 text-sm text-on-surface-variant">Si ya compraste o recibiste una cortesía, verifica que usaste el mismo correo de tu cuenta y pulsa Actualizar.</p>
        <a href="/app/congresos" className="inline-flex min-h-12 items-center rounded-xl bg-secondary px-5 text-sm font-bold text-on-secondary">Ver congresos</a>
      </div>)}
    {tickets.map((ticket,index)=><TicketCard key={ticket.source+':'+ticket.code}
      ticket={ticket} index={index} count={tickets.length} />)}
  </>
}
