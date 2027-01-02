// Conversión Wix Events v3 → formato de la app. Sin dependencias para poder probarlo con node --test.
import { timingSafeEqual } from 'node:crypto'

/** Lo que la función fenix_wix_events_sync recibe por cada evento de Wix. */
export type EventoWix = {
  wix_event_id: string
  title: string
  description: string
  start_date: string
  end_date: string
  location: string
  venue_name: string
  modality: 'presencial' | 'en_linea'
  cover_image: string
  wix_event_url: string
  canceled: boolean
}

export type ResultadoSync = { avisos: string[]; planos:number; tarifas:number; pendientes:number; creados: number; actualizados: number; enlazados: number; ocultados: number; leidos: number }

const UUID = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i
const texto = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** Fecha (AAAA-MM-DD) en la zona horaria del evento, no en UTC. */
export function fechaLocal(iso: unknown, zona: unknown): string {
  if (typeof iso !== 'string') return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: typeof zona === 'string' && zona ? zona : 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  } catch {
    return d.toISOString().slice(0, 10)
  }
}

/** Wix entrega la imagen como «wix:image://v1/<id>/...» o como objeto con url. */
export function imagenWix(img: unknown): string {
  if (img && typeof img === 'object') {
    const o = img as { url?: unknown; id?: unknown }
    if (typeof o.url === 'string' && o.url.startsWith('https://')) return o.url
    if (typeof o.id === 'string') return imagenWix('wix:image://v1/' + o.id + '/')
  }
  if (typeof img !== 'string') return ''
  if (img.startsWith('https://')) return img
  const m = /^wix:image:\/\/v1\/([^/#]+)/.exec(img)
  return m ? 'https://static.wixstatic.com/media/' + m[1] : ''
}

/** Convierte un evento de Wix Events v3 al formato de la app. Devuelve null si no sirve. */
export function eventoDesdeWix(e: unknown): EventoWix | null {
  if (!e || typeof e !== 'object') return null
  const w = e as Record<string, any>
  const id = texto(w.id, 36)
  const title = texto(w.title, 200)
  if (!UUID.test(id) || !title) return null
  const fechas = w.dateAndTimeSettings ?? {}
  const zona = fechas.timeZoneId
  const start = fechaLocal(fechas.startDate, zona)
  const end = fechaLocal(fechas.endDate, zona) || start
  const lugar = w.location ?? {}
  const url = w.eventPageUrl && typeof w.eventPageUrl === 'object'
    ? texto(w.eventPageUrl.base, 200).replace(/\/$/, '') + texto(w.eventPageUrl.path, 300)
    : ''
  return {
    wix_event_id: id,
    title,
    description: texto(w.shortDescription, 2000),
    start_date: start,
    end_date: end,
    // Corto, como lo usa la app: «Recinto, Ciudad». La dirección completa solo si no hay más.
    location: [texto(lugar.name, 200), texto(lugar.address?.city, 100)].filter(Boolean).join(', ') || texto(lugar.address?.formattedAddress, 300),
    venue_name: texto(lugar.name, 200),
    modality: lugar.type === 'ONLINE' ? 'en_linea' : 'presencial',
    cover_image: imagenWix(w.mainImage),
    wix_event_url: /^https:\/\/[^/]+\/event-details\//.test(url) ? url : '',
    canceled: w.status === 'CANCELED',
  }
}

/** La automatización de Wix manda {"secret": "..."} (o dentro de "data"). Solo avisa; los datos se leen de Wix. */
export function avisoValido(input: unknown, secret: string) {
  if (!input || typeof input !== 'object' || secret.length < 32) return false
  const body = ('data' in input ? (input as { data: unknown }).data : input) as { secret?: unknown } | null
  if (typeof body?.secret !== 'string') return false
  const a = Buffer.from(body.secret), b = Buffer.from(secret)
  return a.length === b.length && timingSafeEqual(a, b)
}

