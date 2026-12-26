import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { adminFetch } from '../../lib/admin-fetch'
import { formatDateDMY } from '../../utils/format'

type Entry = {
  code:string; title:string; date?:string; location?:string; place:string
  checkInUrl:string; pdf?:string; used:boolean
}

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
          ...t,image:t.used?'':await QRCode.toDataURL(t.checkInUrl,{width:520,margin:4,errorCorrectionLevel:'M'}),
        })))
        if (!active || generation!==current) return
        setItems(cards)
        setMessage(cards.length?'':'No encontramos entradas pagadas en Wix con tu correo verificado.')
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
    {items.map(t=><article key={t.checkInUrl} className="overflow-hidden rounded-3xl shadow-card bg-surface">
      <header className="bg-navy-gradient text-white p-5">
        <p className="text-xs font-bold tracking-wide text-secondary">{t.used?'ACCESO REGISTRADO':'COMPRA CONFIRMADA'}</p>
        <h3 className="font-bold text-lg my-2">{t.title}</h3>
        <p className="text-sm">{[t.date && formatDateDMY(t.date),t.location].filter(Boolean).join(' · ')}</p>
      </header>
      <div className="text-center p-5">
        <p className="font-bold text-primary">{t.place}</p>
        {t.image && <img className="mx-auto my-3 rounded-xl" src={t.image} width="240" height="240" alt={'Código de acceso de Wix para '+t.place}/>}
        <p className="font-mono text-sm">{t.code}</p>
        {t.pdf && <a className="inline-flex items-center min-h-11 underline text-primary font-semibold" href={t.pdf} target="_blank" rel="noreferrer">Ver boleto original en PDF</a>}
      </div>
    </article>)}
  </section>
}
