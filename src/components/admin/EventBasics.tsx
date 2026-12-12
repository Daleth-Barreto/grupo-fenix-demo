import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'
import AdminForm from './AdminForm'
import { SECTIONS, type Row } from './crud-config'

const section = SECTIONS.events

export default function EventBasics({ eventId }: { eventId?: string | null }) {
  const [saved, setSaved] = useState<Row>()
  const [error, setError] = useState('')
  const endpoint = eventId ? `${section.endpoint}/${encodeURIComponent(eventId)}` : section.endpoint

  useEffect(() => {
    if (!eventId) return
    const controller = new AbortController()
    void adminFetch(endpoint, { signal: controller.signal }).then(async (response) => {
      const body = await response.json() as { data?: Row } | null
      if (!response.ok || !body?.data) throw new Error('No se pudo cargar el evento.')
      setSaved(body.data)
    }).catch(() => {
      if (!controller.signal.aborted) setError('No se pudo cargar el evento.')
    })
    return () => controller.abort()
  }, [endpoint, eventId])

  if (error) return <p role="alert" className="text-sm text-error">{error}</p>
  if (eventId && !saved) return <p role="status" className="text-sm text-on-surface-variant">Cargando evento…</p>
  return (
    <AdminForm title="Datos del evento" fields={section.fields} initial={saved ?? { ...section.defaults(), price: 0 }}
      validate={section.validate} submitLabel="Guardar y continuar a entradas"
      onCancel={() => { window.location.href = '/admin/eventos' }}
      onSubmit={async (values) => {
        const response = await adminFetch(endpoint, {
          method: eventId ? 'PUT' : 'POST',
          body: JSON.stringify(eventId ? values : { ...values, published: false }),
        })
        const body = await response.json().catch(() => null) as { data?: { id?: string }; error?: string } | null
        if (!response.ok || !body?.data?.id) throw new Error(body?.error || 'No se pudo guardar el evento.')
        window.location.href = `/admin/eventos/entradas?id=${encodeURIComponent(body.data.id)}`
      }}
    />
  )
}
