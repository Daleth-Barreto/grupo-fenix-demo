import { useEffect, useState } from 'react'
import { adminFetch } from '../../lib/admin-fetch'

/** Muestra cómo le llega a la gente el correo con su boleto y QR. */
export default function TicketEmailPreview() {
  const [html, setHtml] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id') ?? ''
    adminFetch(`/api/admin/ticket-email/preview?event_id=${encodeURIComponent(id)}`)
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as { html?: string; error?: string }
        if (!res.ok || !body.html) throw new Error(body.error || 'No se pudo armar la vista previa.')
        setHtml(body.html)
      })
      .catch((err: Error) => setError(err.message))
  }, [])

  if (error) return <p role="alert" className="text-sm text-error">{error}</p>
  if (!html) return <p role="status" className="text-sm text-on-surface-variant">Armando la vista previa…</p>
  return <iframe title="Vista previa del correo" srcDoc={html} className="w-full h-[1100px] rounded-2xl border border-surface-variant bg-white" />
}
