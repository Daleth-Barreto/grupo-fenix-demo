import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { adminFetch } from '../../lib/admin-fetch'
import WixTicketCard, { type Entry } from './WixTicketCard'

export default function WixTickets() {
  const [items,setItems] = useState<(Entry & {image:string})[]>([])
  const [message,setMessage] = useState('')
  const [enabled,setEnabled] = useState(false)
  const [refresh,setRefresh] = useState(0)
  useEffect(()=>{
    let active=true
    let generation=0
    async function load() {
      const current=++generation
      setItems([])
      setMessage('Consultando boletos…')
      try {
        const response=await adminFetch('/api/account/wix-tickets')
        const result=await response.json() as {enabled?:boolean;tickets?:Entry[];error?:string}
        if (!active || generation!==current) return
        if (response.status===401 || result.enabled===false) return setEnabled(false)
        setEnabled(true)
        if (!response.ok) return setMessage(result.error || 'No se pudieron consultar los boletos.')
        const cards=await Promise.all((result.tickets ?? []).map(async t=>({
          ...t,image:t.used?'':await QRCode.toDataURL(t.checkInUrl,{width:520,margin:4,errorCorrectionLevel:'M'}).catch(()=>''),
        })))
        if (!active || generation!==current) return
        setItems(cards)
        setMessage(cards.length?'':'Usa el correo verificado con el que recibiste tu entrada o cortesía. Si acaba de llegar, pulsa Actualizar.')
      } catch {
        if (active && generation===current) {
          setEnabled(true)
          setMessage('No pudimos conectar con Wix. Revisa tu conexión y vuelve a intentar.')
        }
      }
    }
    const resume=()=>{if (document.visibilityState==='visible') void load()}
    document.addEventListener('visibilitychange',resume)
    void load()
    return ()=>{active=false;document.removeEventListener('visibilitychange',resume)}
  },[refresh])
  if (!enabled) return null
  return <section className="space-y-4">
    <div className="flex items-center justify-between">
      <h2 className="font-bold text-primary">Entradas de Wix</h2>
      <button className="text-primary font-semibold min-h-11 px-2" onClick={()=>setRefresh(n=>n+1)}>Actualizar</button>
    </div>
    {message && <p role="status" className="text-sm">{message}</p>}
    {items.map(t=><WixTicketCard key={t.checkInUrl} ticket={t}/>)}
  </section>
}
