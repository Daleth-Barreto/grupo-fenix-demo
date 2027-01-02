import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Event } from '../types'
import { isEventPast } from '../utils/format'
import { getEnv } from './server-env'
import { wixEventUrl } from './wix-event'

/** Catálogo de eventos: se lee de Supabase en cada petición, para que los cambios del admin se vean de inmediato. */

const CATEGORY: Record<string, Event['category']> = {
  congreso: 'Congreso',
  capacitacion: 'Capacitación',
  curso: 'Curso',
  taller: 'Taller',
  diplomado: 'Diplomado',
  seminario: 'Seminario',
}

const MODALITY: Record<string, Event['modality']> = {
  presencial: 'Presencial',
  en_linea: 'En línea',
  hibrido: 'Híbrido',
}

interface EventRow {
  id: string
  title: string
  description: string | null
  category: string | null
  modality: string | null
  start_date: string | null
  end_date: string | null
  location: string | null
  price: number | null
  hours: number | null
  featured: boolean | null
  cover_image: string | null
  includes?: string[] | null
  venue_name?: string | null
  venue_description?: string | null
  venue_image?: string | null
  seatjs_enabled?: boolean
  wix_tarifas?: Event['wix_tarifas']
  wix_event_url?: string | null
}

function toEvent(row: EventRow): Event {
  const start = row.start_date ?? ''
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    category: CATEGORY[row.category ?? ''] ?? 'Congreso',
    modality: MODALITY[row.modality ?? ''] ?? 'Presencial',
    date_start: start,
    date_end: row.end_date ?? start,
    location: row.location ?? '',
    price: Number(row.price ?? 0),
    image_url: row.cover_image ?? undefined,
    has_certification: (row.hours ?? 0) > 0,
    curricular_hours: row.hours ?? undefined,
    is_featured: Boolean(row.featured),
    includes: row.includes ?? [],
    venue_name: row.venue_name ?? undefined,
    venue_description: row.venue_description ?? undefined,
    venue_image: row.venue_image ?? undefined,
    seatjs_enabled: row.seatjs_enabled,
    wix_tarifas: row.wix_tarifas ?? [],
    wix_event_url: wixEventUrl(row.wix_event_url),
  }
}

function publicClient(): SupabaseClient | null {
  const url = getEnv('PUBLIC_SUPABASE_URL')
  const key = getEnv('PUBLIC_SUPABASE_ANON_KEY')
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export interface EventList {
  events: Event[]
  failed: boolean
}

export async function listEvents(): Promise<EventList> {
  const db = publicClient()
  if (!db) return { events: [], failed: true }
  const { data, error } = await db.from('events').select('*').order('start_date', { ascending: true })
  if (error) {
    console.error('[catalogo] No se pudieron leer los eventos', error.message)
    return { events: [], failed: true }
  }
  return { events: ((data ?? []) as EventRow[]).filter((row) => row.start_date).map(toEvent), failed: false }
}

/** `client` permite que el panel lea borradores con la sesión del admin; sin él, solo lo público. */
export async function getEvent(id: string, client?: SupabaseClient): Promise<Event | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const db = client ?? publicClient()
  if (!db) return null
  const { data, error } = await db.from('events').select('*').eq('id', id).maybeSingle()
  if (error || !data || !(data as EventRow).start_date) return null
  return toEvent(data as EventRow)
}

export type CourseKind = 'Curso' | 'Taller' | 'Diplomado' | 'Seminario'

export interface PublicCourse {
  id: string
  title: string
  description: string
  instructor: string
  price: number | null
  image_url?: string
  kind: CourseKind
}

interface CourseRow {
  id: string
  title: string
  description: string | null
  instructor: string | null
  price: number | null
  cover_image: string | null
  category?: string | null
}

const COURSE_COLUMNS = 'id, title, description, instructor, price, cover_image'
// La columna category llega con docs/sql/pedidos_cliente.sql; antes de correrlo todo es "Curso".
const COURSE_COLUMNS_WITH_KIND = `${COURSE_COLUMNS}, category`

function toCourse(row: CourseRow): PublicCourse {
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    instructor: row.instructor ?? '',
    price: row.price == null ? null : Number(row.price),
    image_url: row.cover_image ?? undefined,
    kind: (CATEGORY[row.category ?? 'curso'] as CourseKind | undefined) ?? 'Curso',
  }
}

/** Solo datos públicos: el contenido de las lecciones sigue reservado a los inscritos. */
export async function listCourses(): Promise<{ courses: PublicCourse[]; failed: boolean }> {
  const db = publicClient()
  if (!db) return { courses: [], failed: true }
  let { data, error }: { data: unknown[] | null; error: { message: string } | null } = await db.from('courses').select(COURSE_COLUMNS_WITH_KIND).eq('published', true).order('created_at', { ascending: false })
  if (error && /category/.test(error.message)) {
    ({ data, error } = await db.from('courses').select(COURSE_COLUMNS).eq('published', true).order('created_at', { ascending: false }))
  }
  if (error) {
    console.error('[catalogo] No se pudieron leer los cursos', error.message)
    return { courses: [], failed: true }
  }
  return { courses: ((data ?? []) as CourseRow[]).map(toCourse), failed: false }
}

export async function getCourse(id: string): Promise<PublicCourse | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const db = publicClient()
  if (!db) return null
  let { data, error }: { data: unknown; error: { message: string } | null } = await db.from('courses').select(COURSE_COLUMNS_WITH_KIND).eq('id', id).eq('published', true).maybeSingle()
  if (error && /category/.test(error.message)) {
    ({ data, error } = await db.from('courses').select(COURSE_COLUMNS).eq('id', id).eq('published', true).maybeSingle())
  }
  if (error || !data) return null
  return toCourse(data as CourseRow)
}

export interface EventTicket {
  id: string
  name: string
  kind: 'reservacion' | 'admision' | 'hospedaje'
  description: string | null
  includes: string[]
  price: number
  sold_out: boolean
}

// Si la tabla aún no existe, el evento sigue vendiéndose con su precio general.
export async function listTickets(eventId: string, requireInventory = false, client?: SupabaseClient): Promise<EventTicket[]> {
  const db = client ?? publicClient()
  if (!db || !/^[0-9a-f-]{36}$/i.test(eventId)) {
    if (requireInventory) throw new Error('No se pudo consultar el inventario.')
    return []
  }
  const { data, error } = await db
    .from('event_tickets')
    .select('id, name, kind, description, includes, price, sold_out')
    .eq('event_id', eventId)
    .order('position', { ascending: true })
  if (error) {
    if (requireInventory) throw error
    console.error('[entradas]', error.message)
    return []
  }
  return ((data ?? []) as EventTicket[]).map((ticket) => ({ ...ticket, price: Number(ticket.price), includes: ticket.includes ?? [] }))
}

export interface Speaker {
  id: string
  name: string
  title: string | null
  bio: string | null
  photo_url: string | null
}

// Si la tabla aún no existe, el evento simplemente no muestra ponentes.
export async function listSpeakers(eventId: string): Promise<Speaker[]> {
  const db = publicClient()
  if (!db || !/^[0-9a-f-]{36}$/i.test(eventId)) return []
  const { data, error } = await db
    .from('event_speakers')
    .select('id, name, title, bio, photo_url')
    .eq('event_id', eventId)
    .order('position', { ascending: true })
  if (error) return []
  return (data ?? []) as Speaker[]
}

export interface PublicSession {
  id: string
  title: string
  description: string | null
  speaker_name: string | null
  speaker_bio: string | null
  room: string | null
  starts_at: string
  ends_at: string | null
}

export async function listSessions(eventId: string): Promise<PublicSession[]> {
  const db = publicClient()
  if (!db || !/^[0-9a-f-]{36}$/i.test(eventId)) return []
  const { data, error } = await db
    .from('event_sessions')
    .select('id, title, description, speaker_name, speaker_bio, room, starts_at, ends_at')
    .eq('event_id', eventId)
    .order('starts_at', { ascending: true })
  if (error) {
    console.error('[agenda]', error.message)
    return []
  }
  return (data ?? []) as PublicSession[]
}

export interface VerifiedCertificate {
  valid: boolean
  folio?: string
  name?: string | null
  title?: string | null
  hours?: number | null
  issued_at?: string | null
}

export async function verifyCertificate(folio: string): Promise<VerifiedCertificate | null> {
  const db = publicClient()
  if (!db) return null
  const { data, error } = await db.rpc('verify_certificate', { p_folio: folio.trim().toUpperCase() })
  if (error) {
    console.error('[verificar]', error.message)
    return null
  }
  return data as VerifiedCertificate
}

export const upcomingEvents = (events: Event[]): Event[] => events.filter((e) => !isEventPast(e.date_end))

/** El evento marcado como destacado o, si no hay, el siguiente disponible. */
export function featuredEvent(events: Event[]): Event | undefined {
  const upcoming = upcomingEvents(events)
  return upcoming.find((e) => e.is_featured) ?? upcoming[0]
}
