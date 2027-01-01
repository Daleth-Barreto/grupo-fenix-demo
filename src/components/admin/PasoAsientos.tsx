import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import { wixTicketsUrl } from '../../lib/wix-event'

import type { TarifaWix } from '../../types'
import { formatPrice } from '../../utils/format'

type Evento = { wix_tarifas?: TarifaWix[]; title?: string; wix_event_url?: string | null; seatjs_enabled?: boolean; published?: boolean }

const caja = 'flex flex-col gap-3 rounded-2xl border border-surface-variant bg-surface p-5'
const boton = 'inline-flex min-h-12 items-center justify-center rounded-xl bg-navy px-5 text-sm font-semibold text-on-primary'
const liga = 'inline-flex min-h-11 items-center text-sm font-semibold text-primary underline'

// Paso 3 del evento: muestra cómo se vende y, si sigue en borrador, permite publicarlo.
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

  if (error) return <p role="alert" className="text-sm text-error">{error}</p>
  if (!evento) return <p className="text-sm text-on-surface-variant">Cargando…</p>

  return (
    <div className="flex flex-col gap-4">
      <FormaDeVenta id={id} evento={evento} />
      {!!evento.wix_tarifas?.length && (evento.wix_event_url || evento.seatjs_enabled) && (
        <section className={caja}>
          <h2 className="font-bold text-primary">Tarifas importadas de Wix</h2>
          {evento.wix_tarifas.flatMap(t=>t.options?.length ? t.options.map((o,i)=>({...t,id:t.id+'-'+i,name:o.name===t.name?t.name:t.name+' · '+o.name,price:o.price})) : [t]).map(t=><div key={t.id} className="flex justify-between gap-3 text-sm">
            <span>{t.name}{t.status!=='SALE_STARTED' && ' (venta inactiva)'}</span>
            <strong className="shrink-0">{t.price==null?'Consultar':formatPrice(t.price)}</strong>
          </div>)}
          <p className="text-xs">Importes base en MXN. Edita las tarifas en Wix y vuelve a sincronizar.</p>
        </section>
      )}
      <Publicar id={id} publicado={evento.published === true} onPublicado={() => setEvento({ ...evento, published: true })} />
    </div>
  )
}

function FormaDeVenta({ id, evento }: { id: string; evento: Evento }) {
  // Un borrador no lo ve ningún cliente: el enlace solo regresaba a la lista de congresos.
  const borrador = evento.published !== true
  if (evento.seatjs_enabled) return (
    <section className={caja}>
      <h2 className="font-bold text-primary">Plano de asientos</h2>
      <p className="text-sm text-on-surface-variant">Crea filas a mano, sube una foto del plano o importa desde Wix. Revisa precios, numeración y bloqueos. Tras la primera venta solo podrás cambiar precios y bloqueos.</p>
      <div className="flex flex-wrap items-center gap-3">
        <a href={`/app/boletera/${id}?modo=admin`} className={boton}>Abrir plano de asientos</a>
        {borrador
          ? <span className="text-sm text-on-surface-variant">La vista de cliente se activa al publicar el evento.</span>
          : <a href={`/app/boletera/${id}`} target="_blank" rel="noopener noreferrer" className={liga}>Ver como cliente</a>}
      </div>
    </section>
  )

  if (evento.wix_event_url) return (
    <section className={caja}>
      <h2 className="font-bold text-primary">Se vende en Wix</h2>
      <p className="text-sm text-on-surface-variant">Wix gestiona la disponibilidad y el pago de las entradas.</p>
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

// Publicar avisa a todos los usuarios (trigger notify_new_event), por eso pide una confirmación explícita.
function Publicar({ id, publicado, onPublicado }: { id: string; publicado: boolean; onPublicado: () => void }) {
  const [confirmado, setConfirmado] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')

  async function publicar() {
    if (!confirmado) return setAviso('Marca la casilla para confirmar que quieres publicarlo.')
    setOcupado(true)
    setAviso('')
    try {
      const response = await adminFetch(`/api/admin/events/${id}`, { method: 'PUT', body: JSON.stringify({ published: true }) })
      const body = await response.json().catch(() => null) as { data?: Evento; error?: string } | null
      if (!response.ok || body?.data?.published !== true) throw new Error(body?.error || 'No se pudo publicar el evento.')
      onPublicado()
      setAviso('Evento publicado. Ya aparece en la app.')
    } catch (err) {
      setAviso(err instanceof Error ? err.message : 'No se pudo publicar el evento.')
    } finally {
      setOcupado(false)
    }
  }

  if (publicado) return (
    <section className={caja}>
      <h2 className="font-bold text-primary">Evento publicado</h2>
      <p className="text-sm text-on-surface-variant">Ya está visible en la app.</p>
      {aviso && <p role="status" className="text-sm text-on-surface-variant">{aviso}</p>}
    </section>
  )

  return (
    <section className={caja}>
      <h2 className="font-bold text-primary">Publicar evento</h2>
      <p className="text-sm text-on-surface-variant">Sigue en borrador: nadie lo ve en la app. Al publicarlo aparece en Congresos y <strong>se envía un aviso a todos los usuarios</strong>, así que revisa antes fechas, precios y forma de venta.</p>
      <label className="flex min-h-11 items-center gap-2 text-sm text-on-surface">
        <input type="checkbox" className="h-5 w-5" checked={confirmado} onChange={(e) => { setConfirmado(e.currentTarget.checked); setAviso('') }} />
        Revisé el evento y quiero avisar a todos
      </label>
      <div>
        <button type="button" disabled={ocupado} onClick={() => void publicar()} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-secondary px-5 text-sm font-semibold text-on-secondary disabled:opacity-60">
          {ocupado ? 'Publicando…' : 'Publicar evento'}
        </button>
      </div>
      {aviso && <p role="status" className="text-sm text-on-surface-variant">{aviso}</p>}
    </section>
  )
}
