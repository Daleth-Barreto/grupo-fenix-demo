import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { adminFetch } from '../../lib/admin-fetch'
import { formatDateDMY } from '../../utils/format'

type Ticket = {code:string; title:string; date:string; location:string; place:string}

export default function SeatTickets() {
  const [tickets,setTickets] = useState<(Ticket & {qr:string})[]>([])
  const [status,setStatus] = useState('Consultando tus boletos…')
  const [fallo,setFallo] = useState(false)
  const [intento,setIntento] = useState(0)
  useEffect(() => {
    let active = true
    setFallo(false)
    async function load() {
      const response = await adminFetch('/api/account/seat-tickets')
      if (response.status === 401) {
        location.replace('/app/login?next=/app/mis-boletos')
        return
      }
      if (!response.ok) throw Error()
      const {tickets,pending}: {tickets:Ticket[];pending:number} = await response.json()
      const cards = await Promise.all(tickets.map(async t => ({
        ...t, qr:await QRCode.toDataURL('FENIX-TEST:'+t.code,{width:480,margin:4,errorCorrectionLevel:'M'})
      })))
      if (!active) return
      setTickets(cards)
      setStatus(pending ? 'Hay pagos sin confirmar. Si ya pagaste, actualiza en unos segundos.' :
        cards.length ? '' : 'Todavía no tienes boletos con asiento. Los boletos de congresos sin lugar asignado están en Mis eventos.')
    }
    load().catch(()=>{ if (!active) return; setFallo(true); setStatus('No pudimos consultar tus boletos con asiento en este momento. Tus demás boletos siguen en Mis eventos.') })
    return () => { active = false }
  },[intento])
  return <>
    {status && <div role="status" className="flex flex-col items-center gap-2 rounded-2xl bg-surface-container-low p-5 text-center text-sm text-on-surface-variant">
      <p>{status}</p>
      {(fallo || status.startsWith('Hay pagos')) && <button type="button" className="min-h-11 px-4 text-primary font-bold" onClick={()=>{ setStatus('Consultando tus boletos…'); setIntento(n=>n+1) }}>Intentar de nuevo</button>}
    </div>}
    {tickets.map((t,i) => <article key={t.code} className="bg-surface shadow-card rounded-3xl overflow-hidden">
      <header className="bg-navy-gradient text-white p-5">
        <p className="text-xs font-bold tracking-wide text-secondary">PRUEBA · BOLETO {i+1} DE {tickets.length}</p>
        <h2 className="font-bold text-lg leading-tight my-2">{t.title}</h2>
        <p className="text-sm">{[t.date && formatDateDMY(t.date),t.location].filter(Boolean).join(' · ')}</p>
      </header>
      <p className="p-5 text-center font-bold text-primary border-b border-dashed border-outline">{t.place}</p>
      <div className="p-4 text-center">
        <img src={t.qr} width="220" height="220" className="mx-auto rounded-xl" alt={'QR de prueba para '+t.place}/>
        <p className="font-mono text-xs my-2">TEST-{t.code.slice(0,8).toUpperCase()}</p>
        <p className="text-sm text-on-surface-variant">Sin validez para ingresar al evento</p>
      </div>
    </article>)}
  </>
}
