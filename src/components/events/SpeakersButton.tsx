import { useEffect, useRef, useState } from 'react'
import type { Speaker } from '../../lib/catalog'

/** Botón "Ponentes": abre la lista con foto y descripción de quienes estarán en el evento. */
export default function SpeakersButton({ speakers }: { speakers: Speaker[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  if (speakers.length === 0) return null
  return (
    <>
      <button type="button" id="ver-ponentes" onClick={() => setOpen(true)} className="w-full flex items-center justify-between bg-navy-gradient text-white rounded-2xl px-4 py-4 shadow-card active:scale-[0.98] transition-transform">
        <span className="flex items-center gap-3">
          <span className="flex -space-x-3">
            {speakers.slice(0, 3).map((s) => (
              <span key={s.id} className="w-9 h-9 rounded-full border-2 border-white/80 bg-primary-soft overflow-hidden flex items-center justify-center text-xs font-bold">
                {s.photo_url ? <img src={s.photo_url} alt="" className="w-full h-full object-cover" /> : s.name.slice(0, 1)}
              </span>
            ))}
          </span>
          <span className="text-sm font-semibold">Ponentes ({speakers.length})</span>
        </span>
        <span className="material-symbols-outlined">chevron_right</span>
      </button>

      <dialog ref={dialog} onClose={() => setOpen(false)} aria-label="Ponentes"
        className="w-[min(560px,calc(100vw-24px))] max-h-[85vh] rounded-3xl p-0 bg-surface text-on-surface backdrop:bg-black/50">
        <div className="sticky top-0 bg-surface border-b border-surface-variant px-5 py-4 flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-primary">Ponentes</h2>
          <button type="button" onClick={() => setOpen(false)} aria-label="Cerrar" className="p-2 rounded-full hover:bg-surface-container min-w-[44px] min-h-[44px] flex items-center justify-center">
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>
        <ul className="p-5 flex flex-col gap-4">
          {speakers.map((s) => (
            <li key={s.id} className="speaker flex gap-4 items-start">
              <span className="w-20 h-20 rounded-2xl bg-surface-container overflow-hidden flex-shrink-0 flex items-center justify-center">
                {s.photo_url ? <img src={s.photo_url} alt={s.name} loading="lazy" className="w-full h-full object-cover" /> : <span className="material-symbols-outlined text-outline text-[36px]">person</span>}
              </span>
              <span className="flex flex-col gap-1 min-w-0">
                <span className="text-[15px] font-semibold text-primary">{s.name}</span>
                {s.title && <span className="text-xs font-semibold text-secondary-deep">{s.title}</span>}
                {s.bio && <span className="text-sm text-on-surface-variant leading-relaxed whitespace-pre-line">{s.bio}</span>}
              </span>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  )
}
