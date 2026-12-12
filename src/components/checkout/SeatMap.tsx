import { useState } from 'react'
import { supabase } from '../../lib/supabase'

export type Seat = {
  id: string
  ticket_id: string
  zone: string
  row_number: number
  seat_number: number
  status: 'disponible' | 'propio' | 'reservado' | 'vendido' | 'bloqueado'
}

export async function loadEventSeats(eventId: string, ticketId?: string): Promise<Seat[]> {
  const seats: Seat[] = []
  const pageSize = 500
  for (let offset = 0; ; offset += pageSize) {
    const query = supabase.rpc('list_event_seats', { p_event: eventId })
    const { data, error } = await (ticketId ? query.eq('ticket_id', ticketId) : query)
      .order('zone').order('row_number').order('seat_number').range(offset, offset + pageSize - 1)
    if (error) throw new Error('No se pudo consultar el mapa de asientos.')
    const page = (data ?? []) as Seat[]
    seats.push(...page)
    if (page.length < pageSize) return seats
  }
}

export function seatLabel(seat: Seat) {
  return `${seat.zone} · Fila ${seat.row_number} · Asiento ${seat.seat_number}`
}

function groupSeats<Key>(seats: Seat[], keyFor: (seat: Seat) => Key) {
  const groups = new Map<Key, Seat[]>()
  for (const seat of seats) {
    const key = keyFor(seat)
    const group = groups.get(key)
    if (group) group.push(seat)
    else groups.set(key, [seat])
  }
  return groups
}

export default function SeatMap({ seats, selected, onSelect, editable = false, disabled = false }: {
  seats: Seat[]
  selected?: string
  onSelect: (seat: Seat) => void
  editable?: boolean
  disabled?: boolean
}) {
  const zones = groupSeats(seats, (seat) => seat.zone)
  const [view, setView] = useState({ zone: '', row: '' })
  const selectedSeat = seats.find((seat) => seat.id === selected)
  const activeZone = zones.has(view.zone) ? view.zone : selectedSeat?.zone ?? seats[0]?.zone ?? ''
  const zoneRows = groupSeats(zones.get(activeZone) ?? [], (seat) => seat.row_number)
  const requestedRow = Number(view.row) || selectedSeat?.row_number || 0
  const activeRow = zoneRows.has(requestedRow) ? requestedRow : zoneRows.keys().next().value ?? 0
  const compact = seats.length > 144
  const visibleZones = compact ? [[activeZone, zoneRows.get(activeRow) ?? []] as const] : [...zones]
  return (
    <div className="min-w-0 space-y-4">
      <div className="rounded-lg bg-surface-container py-2 text-center text-xs font-semibold text-on-surface-variant">Escenario</div>
      {compact && <div className="grid grid-cols-2 gap-2">
        <label className="text-xs font-semibold text-primary">Zona<select value={activeZone} onChange={(event) => setView({ zone: event.target.value, row: '' })} className="min-h-11 w-full rounded-lg border border-surface-variant bg-surface px-2 text-base">
          {[...zones.keys()].map((zone) => <option key={zone}>{zone}</option>)}
        </select></label>
        <label className="text-xs font-semibold text-primary">Fila<select value={activeRow} onChange={(event) => setView({ zone: activeZone, row: event.target.value })} className="min-h-11 w-full rounded-lg border border-surface-variant bg-surface px-2 text-base">
          {[...zoneRows.keys()].map((row) => <option key={row} value={row}>{row}</option>)}
        </select></label>
      </div>}
      <p className="text-xs text-on-surface-variant">Desliza cada fila para ver todos sus asientos.</p>
      {visibleZones.map(([zone, zoneSeats]) => (
        <section key={zone} className="space-y-2">
          <h3 className="text-sm font-bold text-primary">{zone}</h3>
          {Array.from(groupSeats(zoneSeats, (seat) => seat.row_number), ([row, rowSeats]) => (
            <div key={row} className="flex min-w-0 items-center gap-2">
              <span className="w-10 shrink-0 text-xs font-semibold text-on-surface-variant">Fila {row}</span>
              <div className="flex min-w-0 gap-1.5 overflow-x-auto px-1 py-1" aria-label={`${zone}, fila ${row}`}>
                {rowSeats.map((seat) => {
                  const available = seat.status === 'disponible' || (!editable && seat.status === 'propio')
                  const selectable = available || (editable && seat.status === 'bloqueado')
                  const active = selected === seat.id
                  return (
                    <button key={seat.id} type="button" disabled={disabled || !selectable}
                      aria-label={`${seatLabel(seat)}, ${seat.status === 'propio' ? 'tu reserva' : seat.status}`}
                      aria-pressed={active} onClick={() => onSelect(seat)}
                      className={`min-h-11 min-w-11 shrink-0 rounded-xl border text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 ${active
                        ? 'border-secondary bg-secondary text-on-secondary'
                        : available ? 'border-secondary/50 bg-surface text-primary'
                        : 'border-surface-variant bg-surface-container text-on-surface-variant line-through'}`}>
                      {seat.seat_number}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}
