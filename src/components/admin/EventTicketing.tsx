import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import { wixEventUrl, wixTicketsUrl } from '../../lib/wix-event'
import CrudManager from './CrudManager'

export default function EventTicketing({ eventId }: { eventId: string }) {
  const id = encodeURIComponent(eventId)
  const endpoint = `/api/admin/events/${id}`
  const [saved, setSaved] = useState<string>()
  const [seatjs, setSeatjs] = useState(false)
  const [mode, setMode] = useState<'local' | 'wix' | 'seatjs'>('local')
  const [url, setUrl] = useState('')
  const [source, setSource] = useState('')
  const importUrl = wixEventUrl(source)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    void adminFetch(endpoint, { signal: controller.signal }).then(async (response) => {
      const body = await response.json() as { data?: { wix_event_url?: string | null; seatjs_enabled?: boolean } }
      if (!response.ok || !body.data) throw new Error()
      const link = body.data.wix_event_url ?? ''
      setSaved(link)
      setUrl(link)
      setSeatjs(Boolean(body.data.seatjs_enabled))
      setMode(body.data.seatjs_enabled ? 'seatjs' : link ? 'wix' : 'local')
    }).catch(() => {
      if (!controller.signal.aborted) setError('No se pudo cargar la forma de venta.')
    })
    return () => controller.abort()
  }, [endpoint])

  async function save() {
    if (mode==='seatjs' && saved && !confirm('Se quitará el enlace de compra de Wix en la app. Esto no cierra las ventas en Wix. Confirma que no se venderán los mismos lugares por ambos canales.')) return
    setBusy(true)
    setMessage('')
    setError('')
    try {
      const response = await adminFetch(endpoint, {
        method: 'PUT',
        body: JSON.stringify({ seatjs_enabled: testing, wix_event_url: mode === 'wix' ? url.trim() : null }),
      })
      const body = await response.json().catch(() => null) as { data?: { wix_event_url?: string | null; seatjs_enabled?: boolean }; error?: string } | null
      if (!response.ok || !body?.data) throw new Error(body?.error || 'No se pudo guardar la forma de venta.')
      const link = body.data.wix_event_url ?? ''
      setSaved(link)
      setUrl(link)
      setSeatjs(Boolean(body.data.seatjs_enabled))
      setMode(body.data.seatjs_enabled ? 'seatjs' : link ? 'wix' : 'local')
      setMessage('Forma de venta guardada.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la forma de venta.')
    } finally {
      setBusy(false)
    }
  }

  if (saved === undefined) return <p role="status">{error || 'Cargando forma de venta…'}</p>
  const testing = mode === 'seatjs'
  const dirty = testing ? !seatjs || !!saved : seatjs || (mode === 'wix' ? url.trim() : '') !== saved || (mode === 'wix') !== Boolean(saved)
  const preview = mode === 'wix' ? wixTicketsUrl(url.trim()) : undefined
  return (
    <>
      <form className="space-y-3 rounded-2xl border border-surface-variant bg-surface p-4" onSubmit={(event) => {
        event.preventDefault()
        if (dirty && !busy) void save()
      }}>
        <fieldset disabled={busy} className="space-y-3">
          <legend className="font-bold text-primary">¿Cómo quieres vender las entradas?</legend>
          <label className="flex min-h-11 items-center gap-3"><input type="radio" name="ticketing" className="h-5 w-5 shrink-0 accent-[#fe9511]" checked={mode === 'local'} onChange={() => setMode('local')} /> Entradas simples</label>
          <label className="flex min-h-11 items-center gap-3"><input type="radio" name="ticketing" className="h-5 w-5 shrink-0 accent-[#fe9511]" checked={mode === 'wix'} onChange={() => setMode('wix')} /> Wix Events</label>
          <label className="flex min-h-11 items-center gap-3"><input type="radio" name="ticketing" className="h-5 w-5 shrink-0 accent-[#fe9511]" checked={testing} onChange={() => setMode('seatjs')} /> Plano de asientos</label>
          {mode === 'wix' && <label className="block text-sm font-semibold">
            Enlace público del evento en Wix
            <input type="url" required value={url} onChange={(event) => setUrl(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-surface-variant bg-surface px-3 text-base"
              placeholder="https://www.eventosgrupofenix.com/event-details/…" />
          </label>}
          {mode === 'wix' && <p className="text-sm text-on-surface-variant">Pega el enlace público del congreso. Comprueba que «Seleccionar entradas» abra el mapa correcto en Wix.</p>}
          {preview && <a href={preview} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center text-sm font-semibold text-primary underline">Probar venta en Wix</a>}
          {testing ? <div className="space-y-3">
            <label className="block text-sm font-semibold">
              Importar auditorio desde Wix
              <input type="url" value={source} onChange={e=>setSource(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-xl border border-surface-variant bg-surface px-3 text-base"
                placeholder="Pega aquí el enlace del evento" />
            </label>
            {!seatjs && <p className="text-sm font-semibold text-primary">Primero diseña o importa el plano y guárdalo; desde el diseñador puedes activar la venta con un botón.</p>}
            <p className="text-sm">Puedes crear el plano desde cero, subir una foto o importar el mapa y los precios de Wix. Al importar por enlace, la disponibilidad se actualiza automáticamente y la compra real se completa en Wix. Los planos propios usan pago de prueba.</p>
            {source.trim() && !importUrl && <p role="alert">Usa el enlace del evento en eventosgrupofenix.com/event-details/…</p>}
            <div className="flex flex-wrap gap-3">
              {importUrl && <a href={`/app/boletera/${id}?modo=admin#importar=${encodeURIComponent(importUrl)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl bg-navy px-4 text-on-primary">Buscar e importar plano</a>}
              <a href={`/app/boletera/${id}?modo=admin`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-primary underline">Diseñar auditorio o subir foto</a>
            </div>
          </div> : null}
          <button type="submit" disabled={!dirty} className="min-h-11 rounded-xl bg-secondary px-4 text-sm font-semibold text-on-secondary disabled:opacity-60">
            {busy ? 'Guardando…' : 'Guardar forma de venta'}
          </button>
        </fieldset>
        {message && <p role="status" className="text-sm text-primary">{message}</p>}
        {error && <p role="alert" className="text-sm text-error">{error}</p>}
      </form>
      {saved === '' && mode === 'local' && <CrudManager section="tickets" scope={{ column: 'event_id', param: 'id' }} createLabel="Agregar tipo de entrada" />}
      {!dirty && <a href={`/admin/eventos/asientos?id=${id}`} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-navy px-5 text-sm font-semibold text-on-primary sm:self-end">
        Continuar a asientos
      </a>}
    </>
  )
}
