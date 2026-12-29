import { formatDateDMY } from '../../utils/format'

export type Entry = {
  code:string; title:string; date?:string; location?:string; place:string
  checkInUrl:string; pdf?:string; used:boolean; complimentary:boolean
}

export default function WixTicketCard({ticket:t}:{ticket:Entry & {image:string}}) {
  return <article key={t.checkInUrl} className="overflow-hidden rounded-3xl shadow-card bg-surface">
      <header className="bg-navy-gradient text-white p-5">
        <p className="text-xs font-bold tracking-wide text-secondary">{t.used?'ACCESO REGISTRADO':t.complimentary?'CORTESÍA CONFIRMADA':'COMPRA CONFIRMADA'}</p>
        <h3 className="font-bold text-lg my-2">{t.title}</h3>
        <p className="text-sm">{[t.date && formatDateDMY(t.date),t.location].filter(Boolean).join(' · ')}</p>
      </header>
      <div className="text-center p-5">
        <p className="font-bold text-primary">{t.place}</p>
        {t.image && <img className="mx-auto my-3 rounded-xl" src={t.image} width="240" height="240" alt={'Código de acceso para '+t.place}/>}
        {!t.used && !t.image && <p role="status">No se pudo mostrar el QR. Abre el boleto original en PDF o revisa el correo de compra.</p>}
        <p className="font-mono text-sm">{t.code}</p>
        {t.pdf && <a className="inline-flex items-center min-h-11 underline text-primary font-semibold" href={t.pdf} target="_blank" rel="noreferrer">Ver boleto original en PDF</a>}
      </div>
    </article>
}
