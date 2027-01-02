import { useRef } from 'react'
import { formatDateDMY } from '../../utils/format'

export type LocalEntry = {code:string; title:string; date?:string; location?:string; place:string}
export type WixEntry = LocalEntry & {
  checkInUrl:string; pdf?:string; used:boolean; complimentary:boolean
}
export type Ticket = ({source:'wix'} & WixEntry | {source:'app'} & LocalEntry) & {image:string}

function Place({place}:{place:string}) {
  const fields=place.split(' · ')
  const row=fields.find(s=>s.startsWith('Fila '))
  const seat=fields.find(s=>s.startsWith('Asiento '))
  const zone=fields.filter(s=>s!==row && s!==seat).join(' · ')
  if (!zone || !row || !seat) return <p className="px-4 py-3 text-center text-sm font-bold text-primary">{place}</p>
  return <dl className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center divide-x divide-outline-variant py-3 text-primary">
    {[[ 'Zona',zone ],['Fila',row.slice(5)],['Asiento',seat.slice(8)]].map(([label,value])=>
      <div key={label} className="px-3 text-center sm:px-5">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-on-surface-variant">{label}</dt>
        <dd className="mt-0.5 break-words text-sm font-bold">{value}</dd>
      </div>)}
  </dl>
}

export default function TicketCard({ticket:t,index=0,count=1}:{ticket:Ticket;index?:number;count?:number}) {
  const dialog=useRef<HTMLDialogElement>(null)
  const test=t.source==='app'
  const used=!test && t.used
  const status=test?'Boleto de prueba':used?'Acceso registrado':t.complimentary?'Cortesía confirmada':'Compra confirmada'
  const code=test?'TEST-'+t.code.slice(0,8).toUpperCase():t.code
  const alt=(test?'QR de prueba para ':'Código de acceso para ')+t.place
  return <article className="overflow-hidden rounded-3xl border border-surface-variant bg-surface shadow-card">
    <header className="bg-navy-gradient px-4 py-3 text-white">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[#ffb451]">
          <span aria-hidden="true" className="material-symbols-outlined text-lg">{test?'science':used?'done_all':'verified'}</span>
          {status}
        </p>
        {count>1 && <span className="shrink-0 text-xs font-semibold">{index+1} de {count}</span>}
      </div>
      <h2 className="my-1.5 text-lg font-bold leading-tight">{t.title}</h2>
      {[[ 'calendar_today',t.date && formatDateDMY(t.date)],['location_on',t.location]].map(([icon,text])=>
        text && <p key={icon} className="mt-1 flex items-start gap-2 text-[13px] leading-5 text-white/90">
          <span aria-hidden="true" className="material-symbols-outlined text-base">{icon}</span>{text}
        </p>)}
    </header>
    <Place place={t.place} />
    <div className="mx-4 border-t border-dashed border-outline-variant pt-1 pb-3 text-center">
      {test && <p className="mb-2 rounded-lg bg-amber-100 p-2 text-sm font-semibold text-amber-700">Sin validez para ingresar al evento</p>}
      {used ? <p className="py-2 text-sm">Este boleto ya se utilizó.</p> : t.image ?
        <button type="button" className="mx-auto block rounded-xl" onClick={()=>dialog.current?.showModal()} aria-label={'Ampliar '+alt}>
          <img className="mx-auto w-[min(54vw,216px)] rounded-xl" width="216" height="216" src={t.image} alt={alt}/>
          <span className="flex items-center justify-center gap-1 text-xs font-semibold text-primary">
            <span aria-hidden="true" className="material-symbols-outlined text-base">fullscreen</span>Ampliar QR
          </span>
        </button> :
        <p role="status" className="text-sm">No se pudo mostrar el QR. {t.source==='wix'&&t.pdf?'Abre el boleto original en PDF.':'Intenta actualizar la página.'}</p>}
      <p className="mt-2 break-all font-mono text-sm tracking-wider text-on-surface-variant">{code}</p>
      {t.source==='wix' && t.pdf && <a className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-surface-container-low text-sm font-semibold text-primary" href={t.pdf} target="_blank" rel="noreferrer">
        <span aria-hidden="true" className="material-symbols-outlined text-xl">picture_as_pdf</span>Ver boleto original en PDF
      </a>}
    </div>
    {!used && t.image && <dialog ref={dialog} aria-label={alt}
      className="fixed inset-0 m-auto max-h-[90dvh] w-[94vw] max-w-md overflow-y-auto rounded-3xl bg-white p-4 text-center text-[#102b49] backdrop:bg-black/80">
      <button type="button" className="ml-auto flex min-h-11 items-center gap-1 px-2 text-sm font-semibold" onClick={()=>dialog.current?.close()}>Cerrar<span aria-hidden="true" className="material-symbols-outlined">close</span></button>
      <p className="font-bold">{t.title}</p>
      <p className="mt-2 text-sm">{t.place}</p>
      {test && <p className="mt-2 font-semibold">Prueba sin validez</p>}
      <img className="w-full" src={t.image} alt={alt}/>
      <p className="break-all font-mono">{code}</p>
    </dialog>}
  </article>
}
