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
  const [seatSize, setSeatSize] = useState(44)
  const selectedSeat = seats.find((seat) => seat.id === selected)
  const activeZone = zones.has(view.zone) ? view.zone : selectedSeat?.zone ?? seats[0]?.zone ?? ''
  const zoneRows = groupSeats(zones.get(activeZone) ?? [], (seat) => seat.row_number)
  const requestedRow = Number(view.row) || selectedSeat?.row_number || 0
  const activeRow = zoneRows.has(requestedRow) ? requestedRow : zoneRows.keys().next().value ?? 0
  const compact = (zones.get(activeZone)?.length ?? 0) > 144
  const rows = compact ? [[activeRow, zoneRows.get(activeRow) ?? []] as const] : [...zoneRows]

  if (!seats.length) return null
  return (
    <div className="min-w-0 space-y-4">
      {zones.size > 1 && <div className="grid grid-cols-2 gap-2" aria-label="Zonas del recinto">
        {Array.from(zones, ([zone, places]) => (
          <button key={zone} type="button" aria-pressed={activeZone === zone} onClick={() => setView({ zone, row: '' })}
            className={`min-h-14 rounded-xl border px-3 py-2 text-left ${activeZone === zone ? 'border-secondary bg-secondary/10' : 'border-surface-variant bg-surface'}`}>
            <span className="block break-words text-sm font-bold text-primary">{zone}</span>
            <span className="block text-xs text-on-surface-variant">{places.filter((seat) => seat.status === 'disponible' || seat.status === 'propio').length} disponibles</span>
          </button>
        ))}
      </div>}
      <section className="overflow-hidden rounded-2xl border border-surface-variant bg-surface-container-low" aria-label={`Mapa de la zona ${activeZone}`}>
        <div className="flex items-center justify-between gap-2 border-b border-surface-variant px-3 py-2">
          <h3 className="min-w-0 break-words text-sm font-bold text-primary">{activeZone}</h3>
          <div className="flex shrink-0 gap-1" role="group" aria-label="Tamaño de los asientos">
            <button type="button" aria-label="Reducir tamaño de los asientos" disabled={seatSize === 44} onClick={() => setSeatSize((size) => size - 8)}
              className="h-11 w-11 rounded-full border border-surface-variant bg-surface text-xl text-primary disabled:opacity-40">−</button>
            <button type="button" aria-label="Aumentar tamaño de los asientos" disabled={seatSize === 60} onClick={() => setSeatSize((size) => size + 8)}
              className="h-11 w-11 rounded-full border border-surface-variant bg-surface text-xl text-primary disabled:opacity-40">+</button>
          </div>
        </div>
        {compact && <label className="flex items-center gap-2 px-3 pt-3 text-xs font-semibold text-primary">
          Fila <select value={activeRow} onChange={(event) => setView({ zone: activeZone, row: event.target.value })}
            className="min-h-11 min-w-20 rounded-lg border border-surface-variant bg-surface px-2 text-base">
            {[...zoneRows.keys()].map((row) => <option key={row} value={row}>{row}</option>)}
          </select>
        </label>}
        <div className="mx-auto mt-3 w-3/4 rounded-t-[50%] border-t-4 border-secondary bg-surface-container px-3 py-2 text-center text-xs font-bold tracking-wider text-primary">Escenario</div>
        <div tabIndex={0} role="region" aria-label="Filas desplazables" className="max-h-[42dvh] overflow-auto overscroll-contain px-3 py-3 focus-visible:outline-2 focus-visible:outline-secondary">
          <div className="mx-auto w-max min-w-full space-y-2">
            {rows.map(([row, rowSeats]) => (
              <div key={row} className="flex items-center justify-center gap-2" aria-label={`${activeZone}, fila ${row}`}>
                <span className="w-10 shrink-0 text-right text-xs font-semibold text-on-surface-variant">Fila {row}</span>
                {rowSeats.map((seat) => {
                  const available = seat.status === 'disponible' || (!editable && seat.status === 'propio')
                  const selectable = available || (editable && seat.status === 'bloqueado')
                  const active = selected === seat.id
                  return (
                    <button key={seat.id} type="button" disabled={disabled || !selectable}
                      aria-label={`${seatLabel(seat)}, ${seat.status === 'propio' ? 'tu reserva' : seat.status}`}
                      aria-pressed={active} onClick={() => onSelect(seat)}
                      style={{ width: seatSize, height: seatSize }}
                      className={`shrink-0 rounded-t-xl rounded-b-md border border-b-[3px] text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 ${active
                        ? 'border-secondary bg-secondary text-on-secondary'
                        : available ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                        : 'border-surface-variant bg-surface-container text-on-surface-variant line-through'}`}>
                      {seat.seat_number}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-surface-variant px-3 py-3 text-xs text-on-surface-variant">
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-emerald-300 bg-emerald-50" />Disponible</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-surface-variant bg-surface-container" />No disponible</span>
          {!editable && <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-secondary" />Seleccionado</span>}
        </div>
      </section>
    </div>
  )
}
