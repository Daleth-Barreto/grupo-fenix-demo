import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import { supabase } from '../../lib/supabase'
import CalendarButtons from './CalendarButtons'

interface Props { event: { id: string; title: string; start_date: string; end_date: string; location: string } }

/** Si la persona ya pagó este evento: su boleto y los botones para agregarlo a su calendario. */
export default function EnrolledActions({ event }: Props) {
  const [enrolled, setEnrolled] = useState(false)

  useEffect(() => {
    let cancelled = false
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return
      adminFetch('/api/account/events')
        .then(async (res) => {
          const body = (await res.json().catch(() => ({}))) as { data?: { id: string }[] }
          if (!cancelled && res.ok) setEnrolled((body.data ?? []).some((e) => e.id === event.id))
        })
        .catch(() => {})
    })
    return () => { cancelled = true }
  }, [event.id])

  if (!enrolled) return null
  return (
    <section id="inscrito" className="bg-surface rounded-3xl border border-green-200 shadow-card p-5 flex flex-col gap-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-green-700">
        <span className="material-symbols-outlined filled">check_circle</span>
        Ya estás inscrito. Lo encuentras en Mis eventos.
      </p>
      <a href={`/app/boleto/${event.id}`} className="self-start inline-flex items-center gap-2 bg-secondary text-on-secondary px-5 py-3 rounded-2xl font-semibold text-sm min-h-[44px]">
        <span className="material-symbols-outlined text-[20px]">qr_code_2</span>
        Ver mi boleto
      </a>
      <p className="text-xs text-on-surface-variant">Agrégalo a tu calendario:</p>
      <CalendarButtons event={{ id: event.id, title: event.title, start_date: event.start_date, end_date: event.end_date, location: event.location }} />
    </section>
  )
}
