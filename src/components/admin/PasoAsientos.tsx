import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import { wixTicketsUrl } from '../../lib/wix-event'

type Evento = { title?: string; wix_event_url?: string | null; seatjs_enabled?: boolean }

// Paso 3 del evento: solo lleva al plano de asientos propio (la boletera de cuadrícula anterior ya no se usa).
export default function PasoAsientos({ eventId }: { eventId: string }) {
  const id = encodeURIComponent(eventId)
  const [evento, setEvento] = useState<Evento | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void adminFetch(`/api/admin/events/${id}`, { signal: controller.signal }).then(async (response) => {
      const body = await response.json() as { data?: Evento }
      if (!response.ok || !body.data) throw new Error()
      setEvento(body.data)
    }).catch(() => {
      if (!controller.signal.aborted) setError('No se pudo cargar el evento. Recarga la página.')
    })
    return () => controller.abort()
  }, [id])

  const caja = 'flex flex-col gap-3 rounded-2xl border border-surface-variant bg-surface p-5'
  const boton = 'inline-flex min-h-12 items-center justify-center rounded-xl bg-navy px-5 text-sm font-semibold text-on-primary'
  const liga = 'inline-flex min-h-11 items-center text-sm font-semibold text-primary underline'

  if (error) return <p role="alert" className="text-sm text-error">{error}</p>
  if (!evento) return <p className="text-sm text-on-surface-variant">Cargando…</p>

  if (evento.seatjs_enabled) return (
    <section className={caja}>
      <h2 className="font-bold text-primary">Plano de asientos</h2>
      <p className="text-sm text-on-surface-variant">Aquí importas el auditorio desde Wix, pones el precio de cada zona y bloqueas los lugares que no se venden (cortesías, cámaras). Los cambios se ven en la app en cuanto guardas.</p>
      <div className="flex flex-wrap items-center gap-3">
        <a href={`/app/boletera/${id}?modo=admin`} className={boton}>Abrir plano de asientos</a>
        <a href={`/app/boletera/${id}`} target="_blank" rel="noopener noreferrer" className={liga}>Ver como cliente</a>
      </div>
    </section>
  )

  if (evento.wix_event_url) return (
    <section className={caja}>
      <h2 className="font-bold text-primary">Se vende en Wix</h2>
      <p className="text-sm text-on-surface-variant">Este evento usa el mapa de asientos de Wix, así que aquí no hay nada que configurar.</p>
      <div className="flex flex-wrap items-center gap-3">
        <a href={wixTicketsUrl(evento.wix_event_url) ?? evento.wix_event_url} target="_blank" rel="noopener noreferrer" className={boton}>Probar venta en Wix</a>
        <a href={`/admin/eventos/entradas?id=${id}`} className={liga}>Cambiar forma de venta</a>
      </div>
    </section>
  )

  return (
    <section className={caja}>
      <h2 className="font-bold text-primary">Sin lugares numerados</h2>
      <p className="text-sm text-on-surface-variant">Este evento se vende con entradas simples: cada quien entra sin un asiento asignado. Si quieres que elijan su lugar en un mapa, cambia la forma de venta a «Plano de asientos» en el paso 2.</p>
      <div className="flex flex-wrap items-center gap-3">
        <a href="/admin/eventos" className={boton}>Terminar</a>
        <a href={`/admin/eventos/entradas?id=${id}`} className={liga}>Cambiar forma de venta</a>
      </div>
    </section>
  )
}
