import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import { supabase } from '../../lib/supabase'
import SeatMap, { loadEventSeats, seatLabel, type Seat } from '../checkout/SeatMap'

const input = 'w-full min-h-11 rounded-xl border border-surface-variant bg-surface px-3 py-2 text-base'

export default function SeatEditor({ eventId }: { eventId: string }) {
  const [tickets, setTickets] = useState<{ id: string; name: string }[]>([])
  const [seats, setSeats] = useState<Seat[]>([])
  const [events, setEvents] = useState<{ id: string; title: string }[]>([])
  const [published, setPublished] = useState<boolean | null>(null)
  const [seatjs, setSeatjs] = useState(false)
  const [usesWix, setUsesWix] = useState(false)
  const [templates, setTemplates] = useState<{ zone: string; rows: number; seats: number }[]>([])
  const [shape, setShape] = useState({ rows: 4, seats: 8 })
  const [removeZone, setRemoveZone] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    setSeats(await loadEventSeats(eventId))
  }, [eventId])

  useEffect(() => {
    void refresh().catch((error: Error) => setError(error.message))
    adminFetch(`/api/admin/event-tickets?event_id=${encodeURIComponent(eventId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error('No se pudieron consultar los tipos de entrada.')
        const { data } = await response.json() as { data: { id: string; name: string; kind: string; price: number }[] }
        setTickets(data.filter((ticket) => ticket.kind === 'admision' && Number(ticket.price) > 0))
      }).catch((error: Error) => setError(error.message))
    adminFetch('/api/admin/events').then(async (response) => {
      if (!response.ok) return
      const { data } = await response.json() as { data: { id: string; title: string; published?: boolean; seatjs_enabled?: boolean; wix_event_url?: string | null }[] }
      const current = data.find((item) => item.id === eventId)
      if (current) setPublished(current.published !== false)
      setSeatjs(Boolean(current?.seatjs_enabled))
      setUsesWix(Boolean(current?.wix_event_url || current?.seatjs_enabled))
      setEvents(data.filter((item) => item.id !== eventId))
    }).catch(() => setEvents([]))
  }, [eventId, refresh])

  async function loadTemplates(source: string) {
    setTemplates([])
    if (!source) return
    let data: Seat[]
    try {
      data = await loadEventSeats(source)
    } catch {
      setError('No se pudieron consultar las zonas del congreso.')
      return
    }
    const zones = new Map<string, { zone: string; rows: number; seats: number }>()
    for (const seat of data) {
      const current = zones.get(seat.zone)
      zones.set(seat.zone, {
        zone: seat.zone,
        rows: Math.max(current?.rows ?? 0, seat.row_number),
        seats: Math.max(current?.seats ?? 0, seat.seat_number),
      })
    }
    setTemplates([...zones.values()])
    if (zones.size === 0) setMessage('Ese congreso todavía no tiene zonas.')
  }

  async function addZone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { error } = await supabase.rpc('add_event_seat_zone', {
        p_event: eventId, p_ticket: fields.get('ticket'), p_zone: fields.get('zone'),
        p_rows: Number(fields.get('rows')), p_seats: Number(fields.get('seats')),
      })
      if (error) throw new Error(error.message)
      await refresh()
      form.reset()
      setShape({ rows: 4, seats: 8 })
      setTemplates([])
      setMessage('Zona agregada.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'No se pudo guardar la zona.')
    } finally {
      setBusy(false)
    }
  }

  async function toggleSeat(seat: Seat) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const blocked = seat.status !== 'bloqueado'
      const { error } = await supabase.rpc('set_event_seat_block', { p_event: eventId, p_seat: seat.id, p_blocked: blocked })
      if (error) throw new Error(error.message)
      await refresh()
      setMessage(`${seatLabel(seat)}: ${blocked ? 'bloqueado' : 'disponible'}.`)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'No se pudo modificar el asiento.')
    } finally {
      setBusy(false)
    }
  }

  async function confirmRemove() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { error } = await supabase.rpc('remove_event_seat_zone', { p_event: eventId, p_zone: removeZone })
      if (error) throw new Error(error.message)
      await refresh()
      setRemoveZone('')
      setMessage('Zona eliminada.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'No se pudo eliminar la zona.')
    } finally {
      setBusy(false)
    }
  }

  async function publishEvent() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const response = await adminFetch(`/api/admin/events/${encodeURIComponent(eventId)}`, {
        method: 'PUT', body: JSON.stringify({ published: true }),
      })
      const body = await response.json().catch(() => null) as { data?: { published?: boolean }; error?: string } | null
      if (!response.ok || body?.data?.published !== true) throw new Error(body?.error || 'No se pudo publicar el evento.')
      setPublished(true)
      setMessage('Evento publicado.')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'No se pudo publicar el evento.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="min-w-0 space-y-5">
      {seatjs ? <a className="underline" href={`/app/boletera/${eventId}?modo=admin`}>Editar plano y precios de SeatJS</a> : usesWix ? <p className="text-sm text-on-surface-variant">Los asientos y precios de este evento se administran en Wix Events.</p> : tickets.length > 0 ? (
        <form onSubmit={addZone} className="space-y-3 rounded-2xl border border-surface-variant bg-surface p-4">
          <h2 className="font-bold text-primary">Agregar zona</h2>
          {events.length > 0 && <details className="space-y-2">
            <summary className="cursor-pointer py-2 text-sm font-semibold text-primary">Usar las medidas de otro congreso</summary>
            <label className="block text-sm">Congreso de origen<select className={input} defaultValue="" onChange={(event) => void loadTemplates(event.target.value)}>
              <option value="">Selecciona un congreso</option>
              {events.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
            </select></label>
            {templates.length > 0 && <label className="block text-sm">Zona de origen<select className={input} defaultValue="" onChange={(event) => {
              const template = templates.find((item) => item.zone === event.target.value)
              if (template) setShape({ rows: template.rows, seats: template.seats })
            }}>
              <option value="">Selecciona una zona</option>
              {templates.map((item) => <option key={item.zone} value={item.zone}>{item.zone}</option>)}
            </select></label>}
          </details>}
          <label className="block text-sm">Nombre de zona<input name="zone" className={input} required maxLength={40} placeholder="Ej. Preferente" /></label>
          <label className="block text-sm">Tipo de entrada<select name="ticket" className={input} required>
            {tickets.map((ticket) => <option key={ticket.id} value={ticket.id}>{ticket.name}</option>)}
          </select></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm">Filas<input name="rows" className={input} type="number" min={1} max={50} step={1} value={shape.rows || ''} onChange={(event) => setShape({ ...shape, rows: Number(event.target.value) })} required /></label>
            <label className="text-sm">Asientos por fila<input name="seats" className={input} type="number" min={1} max={60} step={1} value={shape.seats || ''} onChange={(event) => setShape({ ...shape, seats: Number(event.target.value) })} required /></label>
          </div>
          <button className="min-h-11 w-full rounded-xl bg-secondary px-4 text-sm font-semibold text-on-secondary disabled:opacity-50" disabled={busy}>Generar asientos</button>
        </form>
      ) : <a className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
        href={`/admin/eventos/entradas?id=${encodeURIComponent(eventId)}&nuevo=1`}>Agregar una entrada de admisión con precio</a>}
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      {message && <p role="status" className="text-sm text-primary">{message}</p>}
      {!usesWix && seats.length > 0 && (
        <section className="min-w-0 space-y-3 rounded-2xl border border-surface-variant bg-surface p-4">
          <h2 className="font-bold text-primary">Mapa del congreso</h2>
          <p className="text-sm text-on-surface-variant">Toca un asiento disponible para bloquearlo. Toca uno bloqueado para liberarlo.</p>
          <SeatMap seats={seats} onSelect={toggleSeat} editable disabled={busy} />
          <label className="block text-sm">Eliminar una zona sin reservas ni ventas<select className={input} value={removeZone} onChange={(event) => setRemoveZone(event.target.value)}>
            <option value="">Selecciona una zona</option>
            {[...new Set(seats.map((seat) => seat.zone))].map((zone) => <option key={zone} value={zone}>{zone}</option>)}
          </select></label>
          {removeZone && <button type="button" disabled={busy} onClick={() => void confirmRemove()} className="min-h-11 rounded-xl border border-error px-4 text-sm font-semibold text-error">
            Confirmar eliminación de {removeZone}
          </button>}
        </section>
      )}
      {published !== null && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-surface-variant bg-surface p-4">
          {published ? (
            <a className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary"
              href={`/boletos/${encodeURIComponent(eventId)}`}>Abrir boletera</a>
          ) : (
            <button type="button" className="min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-on-primary disabled:opacity-50"
              disabled={busy} onClick={() => void publishEvent()}>
              {usesWix || seats.length ? 'Publicar evento' : 'Publicar sin asientos numerados'}
            </button>
          )}
          <a className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline"
            href="/admin/eventos">{published ? 'Volver a eventos' : 'Salir y conservar borrador'}</a>
        </div>
      )}
    </div>
  )
}
