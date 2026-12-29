import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import SeatMap, { loadEventSeats, seatLabel, type Seat } from './SeatMap'

type Props = { eventId: string; courseId?: undefined; ticketId?: string; isReservation?: boolean } | { courseId: string; eventId?: undefined; ticketId?: undefined; isReservation?: undefined }

// La tarjeta se captura en la página de Stripe: la app nunca recibe esos datos.
export default function CheckoutForm({ eventId, courseId, ticketId, isReservation, test }: Props & {test:boolean}) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [seats, setSeats] = useState<Seat[] | null>(null)
  const [seatError, setSeatError] = useState('')
  const [selectedId, setSelectedId] = useState<string>()
  const hasTicket = Boolean(!test && eventId && ticketId)
  const selected = seats?.find((seat) => seat.id === selectedId && ['disponible', 'propio'].includes(seat.status))
  // Candado inmediato contra el doble clic: el estado de React tarda un render en desactivar el botón.
  const enviando = useRef(false)

  // Si la persona regresa desde Stripe con el botón "atrás", el navegador restaura la página
  // tal como quedó ("Conectando con Stripe…"). Se reactiva el botón para que pueda intentar de nuevo.
  useEffect(() => {
    const reactivar = (e: PageTransitionEvent) => {
      if (!e.persisted) return
      enviando.current = false
      setLoading(false)
    }
    window.addEventListener('pageshow', reactivar)
    return () => window.removeEventListener('pageshow', reactivar)
  }, [])

  useEffect(() => {
    if (test || !eventId || !ticketId) return
    let active = true
    async function refresh() {
      try {
        const current = await loadEventSeats(eventId!, ticketId)
        if (!active) return
        setSeatError('')
        setSeats(current)
        setSelectedId((id) => id ?? current.find((seat) => seat.status === 'propio')?.id)
      } catch {
        if (active) setSeatError('No se pudo consultar el mapa. Vuelve a intentarlo.')
      }
    }
    void refresh()
    const interval = window.setInterval(() => { void refresh() }, 8000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [eventId, ticketId, test])

  const needsSeat = Boolean(seats?.length)
  const cannotPay = loading || (hasTicket && (!seats || Boolean(seatError))) || (needsSeat && !selected)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (enviando.current || cannotPay) return
    enviando.current = true
    setLoading(true)
    setError(null)
    try {
      const res = await adminFetch('/api/checkout/session', {
        method: 'POST',
        body: JSON.stringify(eventId ? { event_id: eventId, ticket_id: ticketId, seat_id: selected?.id } : { course_id: courseId }),
      })
      if (res.status === 401) {
        window.location.href = `/app/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`
        return
      }
      if (res.status === 429) throw new Error('Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.')
      const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string }
      if (!res.ok || !body.url) throw new Error(body.error || 'No se pudo iniciar el pago.')
      window.location.href = body.url
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar el pago.')
      enviando.current = false
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {hasTicket && !seats && !seatError && <p role="status" className="text-sm text-on-surface-variant">Consultando asientos…</p>}
      {hasTicket && seatError && <p role="alert" className="text-sm text-error">{seatError}</p>}
      {needsSeat && seats && (
        <section className="min-w-0 space-y-3 rounded-2xl border border-surface-variant bg-surface p-4">
          <h2 className="font-bold text-primary">Elige tu asiento</h2>
          <SeatMap seats={seats} selected={selected?.id} onSelect={(seat) => setSelectedId(seat.id)} disabled={loading} />
          {selected && <p role="status" className="text-sm font-semibold text-primary">{seatLabel(selected)}</p>}
          {!seats.some((seat) => ['disponible', 'propio'].includes(seat.status))
            && <p role="status" className="text-sm text-on-surface-variant">No quedan asientos disponibles en este tipo de entrada.</p>}
        </section>
      )}
      <div className="bg-surface rounded-3xl p-5 shadow-sm border border-surface-variant/70 flex gap-3">
        <span className="material-symbols-outlined text-secondary text-[22px]">lock</span>
        <p className="text-sm text-on-surface-variant leading-relaxed">
          {test ? 'Stripe en modo de prueba. Usa una tarjeta de prueba. No habrá cargos, reservas ni accesos reales.' : isReservation ? 'Este es tu primer pago: después te contactamos para completar tu inscripción.' : 'Tu inscripción se confirma cuando el pago se acredita.'}
        </p>
      </div>

      {error && <p role="alert" className="text-sm text-error text-center">{error}</p>}

      <button type="submit" disabled={cannotPay}
        className="w-full bg-secondary hover:bg-secondary-deep text-on-secondary font-semibold text-[15px] py-4 rounded-2xl min-h-[52px] shadow-card transition-all active:scale-[0.98] disabled:opacity-60">
        {loading ? 'Conectando con Stripe…' : test ? 'Probar pago en Stripe' : 'Continuar al pago'}
      </button>
    </form>
  )
}
