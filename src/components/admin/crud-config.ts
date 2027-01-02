/** Qué se puede crear y editar en cada sección del panel. Un solo lugar para agregar campos. */
import { formatDateDMY } from '../../utils/format'

export type FieldType = 'text' | 'textarea' | 'lines' | 'number' | 'date' | 'datetime' | 'url' | 'select' | 'checkbox' | 'image' | 'file' | 'chips'

export interface FieldOption {
  value: string
  label: string
}

export interface Field {
  name: string
  label: string
  type?: FieldType
  required?: boolean
  options?: FieldOption[]
  /** Carga las opciones de otra sección, por ejemplo la lista de usuarios. */
  source?: 'users' | 'events' | 'courses' | 'templates'
  /** Para 'chips': botones ya hechos que se agregan con un clic. */
  presets?: string[]
  help?: string
}

export type Row = Record<string, any>
export type Lookups = Partial<Record<'users' | 'events' | 'courses' | 'templates', Map<string, string>>>

export interface Column {
  label: string
  value: (row: Row, lookups: Lookups) => string
}

export interface RowAction {
  label: string
  patch: (row: Row) => Row
  visible?: (row: Row) => boolean
}

export interface Section {
  singular: string
  endpoint: string
  empty: string
  fields: Field[]
  columns: Column[]
  canCreate?: boolean
  canDelete?: boolean
  canEdit?: boolean
  /** Convierte entre la fila de la base y lo que se ve en el formulario. */
  toForm?: (row: Row) => Row
  fromForm?: (values: Row) => Row
  defaults?: () => Row
  validate?: (values: Row) => string | null
  actions?: RowAction[]
  link?: (row: Row) => { href: string; label: string }
  /** Más botones por fila, por ejemplo Entradas y Ponentes. */
  links?: (row: Row) => Array<{ href: string; label: string }>
}

const CATEGORIES: FieldOption[] = [
  { value: 'congreso', label: 'Congreso' },
  { value: 'capacitacion', label: 'Capacitación' },
  { value: 'curso', label: 'Curso' },
  { value: 'taller', label: 'Taller' },
  { value: 'diplomado', label: 'Diplomado' },
  { value: 'seminario', label: 'Seminario' },
]
const COURSE_TYPES: FieldOption[] = [
  { value: 'curso', label: 'Curso' },
  { value: 'taller', label: 'Taller' },
  { value: 'diplomado', label: 'Diplomado' },
  { value: 'seminario', label: 'Seminario' },
]
/** Botones ya hechos para "Qué incluye". El ícono de cada uno está en src/utils/includes.ts. */
export const INCLUDE_PRESETS = [
  'Acceso a todas las conferencias',
  'Constancia con valor curricular',
  'Kit de bienvenida',
  'Material de trabajo',
  'Coffee break',
  'Comida',
  'Hospedaje',
  'Transporte',
  'Grabaciones de las conferencias',
  'Talleres prácticos',
  'Acceso a la app',
  'Estacionamiento',
]
const MODALITIES: FieldOption[] = [
  { value: 'presencial', label: 'Presencial' },
  { value: 'en_linea', label: 'En línea' },
  { value: 'hibrido', label: 'Híbrido' },
]
const LIVE_STATUS: FieldOption[] = [
  { value: 'programado', label: 'Programado' },
  { value: 'en_vivo', label: 'En vivo' },
  { value: 'finalizado', label: 'Finalizado' },
  { value: 'cancelado', label: 'Cancelado' },
]
const ENROLLMENT_STATUS: FieldOption[] = [
  { value: 'activo', label: 'Activo' },
  { value: 'completado', label: 'Completado' },
  { value: 'expirado', label: 'Expirado' },
]
const ROLES: FieldOption[] = [
  { value: 'student', label: 'Estudiante' },
  { value: 'instructor', label: 'Instructor' },
  { value: 'admin', label: 'Administrador' },
]

const labelOf = (options: FieldOption[], value: unknown) => options.find((o) => o.value === value)?.label ?? String(value ?? '—')
const money = (value: unknown) => `$${Number(value ?? 0).toLocaleString('es-MX')} MXN`
const day = (value: unknown) => value ? formatDateDMY(String(value)) : '—'
const person = (row: Row, lookups: Lookups) => lookups.users?.get(row.user_id) ?? 'Usuario sin nombre'
const target = (row: Row) => row.courses?.title ?? row.events?.title ?? '—'
const needsTarget = (values: Row) => (values.course_id || values.event_id ? null : 'Elige un curso o un evento.')

export const SECTIONS = {
  events: {
    singular: 'evento',
    endpoint: '/api/admin/events',
    empty: 'Todavía no hay eventos. Crea un borrador y publícalo cuando esté listo.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({ category: 'congreso', modality: 'presencial' }),
    validate: (v) => (v.end_date < v.start_date ? 'La fecha de fin no puede ser anterior a la de inicio.' : null),
    links: (r) => [
      ...(r.published === false ? [{ href: `/admin/eventos/nuevo?id=${encodeURIComponent(r.id)}`, label: 'Continuar configuración' }] : []),
      { href: `/admin/eventos/entradas?id=${encodeURIComponent(r.id)}`, label: 'Entradas' },
      { href: `/admin/eventos/asientos?id=${encodeURIComponent(r.id)}`, label: 'Mapa de asientos' },
      { href: `/admin/eventos/ponentes?id=${encodeURIComponent(r.id)}`, label: 'Ponentes' },
      { href: `/admin/eventos/correo?id=${encodeURIComponent(r.id)}`, label: 'Correo del boleto' },
    ],
    fields: [
      { name: 'title', label: 'Título', required: true },
      { name: 'description', label: 'Descripción', type: 'textarea', required: true },
      { name: 'category', label: 'Categoría', type: 'select', options: CATEGORIES, required: true },
      { name: 'modality', label: 'Modalidad', type: 'select', options: MODALITIES, required: true },
      { name: 'start_date', label: 'Fecha de inicio', type: 'date', required: true },
      { name: 'end_date', label: 'Fecha de fin', type: 'date', required: true },
      { name: 'location', label: 'Lugar o plataforma' },
      { name: 'price', label: 'Precio (MXN)', type: 'number', required: true },
      { name: 'hours', label: 'Horas curriculares', type: 'number', help: 'Si tiene horas, la app muestra que da constancia.' },
      { name: 'cover_image', label: 'Imagen de portada', type: 'image' },
      { name: 'includes', label: 'Qué incluye', type: 'chips', presets: INCLUDE_PRESETS, help: 'Toca los botones para agregarlos. También puedes escribir otro y presionar Agregar.' },
      { name: 'venue_name', label: 'Nombre del lugar', help: 'Por ejemplo: Hotel Fiesta Americana, salón Morelos.' },
      { name: 'venue_description', label: 'Descripción del lugar', type: 'textarea' },
      { name: 'venue_image', label: 'Foto del lugar', type: 'image' },
      { name: 'wix_event_url', label: 'Enlace de venta en Wix', type: 'url', help: 'Pega la ficha pública del congreso en eventosgrupofenix.com. Si lo dejas vacío, se usan entradas simples.' },
      { name: 'featured', label: 'Destacar en Inicio', type: 'checkbox' },
    ],
    columns: [
      { label: 'Evento', value: (r) => r.title },
      { label: 'Fechas', value: (r) => `${day(r.start_date)} a ${day(r.end_date)}` },
      { label: 'Tipo', value: (r) => `${labelOf(CATEGORIES, r.category)} · ${labelOf(MODALITIES, r.modality)}` },
      { label: 'Precio', value: (r) => money(r.price) },
      { label: 'Publicación', value: (r) => r.published === false ? 'Borrador' : 'Publicado' },
    ],
  },
  lives: {
    singular: 'transmisión',
    endpoint: '/api/admin/lives',
    empty: 'Todavía no hay transmisiones.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({ status: 'programado' }),
    fields: [
      { name: 'title', label: 'Título', required: true },
      { name: 'speaker', label: 'Ponente' },
      { name: 'description', label: 'Descripción', type: 'textarea' },
      { name: 'status', label: 'Estado', type: 'select', options: LIVE_STATUS, required: true },
      { name: 'scheduled_at', label: 'Fecha y hora', type: 'datetime' },
      { name: 'hls_url', label: 'URL del video (.m3u8)', type: 'url' },
      { name: 'cover_image', label: 'Plantilla de imagen', type: 'select', source: 'templates', help: 'Las plantillas se agregan en En vivo → Plantillas. Por ejemplo, una imagen para los temas de sexualidad.' },
      { name: 'event_id', label: 'Evento', type: 'select', source: 'events', help: 'Solo los inscritos a este evento podrán verla. Sin evento ni curso, la ve cualquier usuario con sesión.' },
      { name: 'course_id', label: 'Curso', type: 'select', source: 'courses' },
    ],
    columns: [
      { label: 'Transmisión', value: (r) => r.title },
      { label: 'Ponente', value: (r) => r.speaker || '—' },
      { label: 'Estado', value: (r) => labelOf(LIVE_STATUS, r.status) },
      { label: 'Acceso', value: (r, l) => l.events?.get(r.event_id) ?? l.courses?.get(r.course_id) ?? 'Cualquier usuario con sesión' },
    ],
    actions: [
      { label: 'Poner en vivo', visible: (r) => r.status !== 'en_vivo', patch: () => ({ status: 'en_vivo', started_at: new Date().toISOString() }) },
      { label: 'Finalizar', visible: (r) => r.status === 'en_vivo', patch: () => ({ status: 'finalizado', ended_at: new Date().toISOString() }) },
    ],
  },
  courses: {
    singular: 'curso',
    endpoint: '/api/admin/courses',
    empty: 'Todavía no hay cursos. Crea el primero y luego agrégale módulos y lecciones.',
    canCreate: true,
    canDelete: true,
    // Nace en borrador: publicar avisa a todos los usuarios (trigger notify_new_course).
    defaults: () => ({ published: false, requires_enrollment: true, category: 'curso' }),
    links: (r) => [
      { href: `/admin/cursos/contenido?id=${encodeURIComponent(r.id)}`, label: 'Contenido' },
      { href: `/admin/cursos/avance?id=${encodeURIComponent(r.id)}`, label: 'Avance de alumnos' },
    ],
    fields: [
      { name: 'title', label: 'Título', required: true },
      { name: 'description', label: 'Descripción', type: 'textarea' },
      { name: 'category', label: 'Tipo', type: 'select', options: COURSE_TYPES, required: true },
      { name: 'instructor', label: 'Instructor' },
      { name: 'price', label: 'Precio (MXN)', type: 'number' },
      { name: 'cover_image', label: 'Imagen de portada', type: 'image' },
      { name: 'published', label: 'Publicado', type: 'checkbox' },
      { name: 'featured', label: 'Destacado', type: 'checkbox' },
    ],
    columns: [
      { label: 'Curso', value: (r) => r.wix_course_url ? r.title + ' · Wix' : r.title },
      { label: 'Tipo', value: (r) => labelOf(COURSE_TYPES, r.category ?? 'curso') },
      { label: 'Instructor', value: (r) => r.instructor || '—' },
      { label: 'Precio', value: (r) => r.price == null ? 'Por confirmar' : money(r.price) },
      { label: 'Estado', value: (r) => (r.published ? 'Publicado' : r.wix_course_url ? 'Borrador Wix' : 'Borrador') },
    ],
  },
  enrollments: {
    singular: 'inscripción',
    endpoint: '/api/admin/enrollments',
    empty: 'Todavía no hay inscripciones.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({ status: 'activo' }),
    validate: (v) => (v.course_id && v.event_id ? 'Elige solo un curso o un evento.' : needsTarget(v)),
    fields: [
      { name: 'user_id', label: 'Usuario', type: 'select', source: 'users', required: true },
      { name: 'course_id', label: 'Curso', type: 'select', source: 'courses' },
      { name: 'event_id', label: 'Evento', type: 'select', source: 'events' },
      { name: 'status', label: 'Estado', type: 'select', options: ENROLLMENT_STATUS, required: true },
    ],
    columns: [
      { label: 'Usuario', value: person },
      { label: 'Inscrito en', value: target },
      { label: 'Estado', value: (r) => labelOf(ENROLLMENT_STATUS, r.status) },
    ],
  },
  certificates: {
    singular: 'constancia',
    endpoint: '/api/admin/certificates',
    empty: 'Todavía no hay constancias.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({
      issued_at: new Date().toISOString().slice(0, 10),
      certificate_number: `GF-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    }),
    validate: needsTarget,
    fields: [
      { name: 'user_id', label: 'Usuario', type: 'select', source: 'users', required: true },
      { name: 'event_id', label: 'Evento', type: 'select', source: 'events' },
      { name: 'course_id', label: 'Curso', type: 'select', source: 'courses' },
      { name: 'certificate_number', label: 'Folio', required: true },
      { name: 'issued_at', label: 'Fecha de emisión', type: 'date', required: true },
    ],
    columns: [
      { label: 'Usuario', value: person },
      { label: 'Constancia de', value: target },
      { label: 'Folio', value: (r) => r.certificate_number || '—' },
      { label: 'Emitida', value: (r) => day(r.issued_at) },
      { label: 'Enviada', value: (r) => (r.sent_at ? day(r.sent_at) : 'No') },
    ],
    actions: [
      { label: 'Marcar enviada', visible: (r) => !r.sent_at, patch: () => ({ sent_at: new Date().toISOString() }) },
    ],
  },
  tickets: {
    singular: 'entrada',
    endpoint: '/api/admin/event-tickets',
    empty: 'Este evento se vende con su precio general. Agrega entradas para ofrecer varias opciones.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({ kind: 'admision' }),
    fromForm: (v) => ({ ...v, position: v.position ?? 0 }),
    fields: [
      { name: 'name', label: 'Nombre', required: true },
      { name: 'kind', label: 'Tipo', type: 'select', required: true, help: 'La reservación es un primer pago: no inscribe a la persona hasta que la registres.', options: [{ value: 'admision', label: 'Admisión' }, { value: 'hospedaje', label: 'Con hospedaje' }, { value: 'reservacion', label: 'Reservación' }] },
      { name: 'price', label: 'Precio (MXN)', type: 'number', required: true },
      { name: 'description', label: 'Descripción', type: 'textarea' },
      { name: 'includes', label: 'Qué incluye (una cosa por línea)', type: 'lines' },
      { name: 'position', label: 'Orden', type: 'number' },
      { name: 'sold_out', label: 'Agotada', type: 'checkbox' },
      { name: 'capacity', label: 'Cupo total (vacío para venta sin límite)', type: 'number' },
    ],
    columns: [
      { label: 'Entrada', value: (r) => r.name },
      { label: 'Precio', value: (r) => money(r.price) },
      { label: 'Estado', value: (r) => (r.sold_out ? 'Agotada' : 'Disponible') },
    ],
  },
  sessions: {
    singular: 'sesión',
    endpoint: '/api/admin/sessions',
    empty: 'Este programa todavía no tiene sesiones.',
    canCreate: true,
    canDelete: true,
    validate: (v) => (v.ends_at && v.ends_at <= v.starts_at ? 'La hora de fin debe ser posterior a la de inicio.' : null),
    link: (r) => ({ href: `/admin/agenda/sesion?id=${encodeURIComponent(r.id)}`, label: 'Administrar' }),
    fields: [
      { name: 'event_id', label: 'Evento', type: 'select', source: 'events', required: true },
      { name: 'title', label: 'Título', required: true },
      { name: 'description', label: 'Descripción', type: 'textarea' },
      { name: 'speaker_name', label: 'Ponente' },
      { name: 'speaker_bio', label: 'Semblanza del ponente', type: 'textarea' },
      { name: 'room', label: 'Sala o lugar' },
      { name: 'starts_at', label: 'Inicio', type: 'datetime', required: true },
      { name: 'ends_at', label: 'Fin', type: 'datetime' },
    ],
    columns: [
      { label: 'Sesión', value: (r) => r.title },
      { label: 'Evento', value: (r, l) => l.events?.get(r.event_id) ?? '—' },
      { label: 'Horario', value: (r) => new Date(r.starts_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) },
      { label: 'Ponente', value: (r) => r.speaker_name || '—' },
    ],
  },
  materials: {
    singular: 'material',
    endpoint: '/api/admin/session-materials',
    empty: 'Sin materiales ni grabaciones.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({ kind: 'material' }),
    fields: [
      { name: 'title', label: 'Título', required: true },
      { name: 'kind', label: 'Tipo', type: 'select', required: true, options: [{ value: 'material', label: 'Material' }, { value: 'grabacion', label: 'Grabación' }] },
      { name: 'url', label: 'Archivo o dirección', type: 'file', required: true },
    ],
    columns: [
      { label: 'Material', value: (r) => r.title },
      { label: 'Tipo', value: (r) => (r.kind === 'grabacion' ? 'Grabación' : 'Material') },
    ],
  },
  polls: {
    singular: 'encuesta',
    endpoint: '/api/admin/session-polls',
    empty: 'Sin encuestas.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({ is_open: true }),
    validate: (v) => (v.options?.length >= 2 ? null : 'Escribe al menos 2 opciones, una por línea.'),
    fields: [
      { name: 'question', label: 'Pregunta', required: true },
      { name: 'options', label: 'Opciones (una por línea)', type: 'lines', required: true },
      { name: 'is_open', label: 'Abierta', type: 'checkbox' },
    ],
    columns: [
      { label: 'Encuesta', value: (r) => r.question },
      { label: 'Opciones', value: (r) => (r.options ?? []).join(' · ') },
      { label: 'Estado', value: (r) => (r.is_open ? 'Abierta' : 'Cerrada') },
    ],
    actions: [
      { label: 'Cerrar', visible: (r) => r.is_open, patch: () => ({ is_open: false }) },
      { label: 'Abrir', visible: (r) => !r.is_open, patch: () => ({ is_open: true }) },
    ],
  },
  questions: {
    singular: 'pregunta',
    endpoint: '/api/admin/session-questions',
    empty: 'Todavía no hay preguntas.',
    canDelete: true,
    canEdit: false,
    fields: [],
    columns: [
      { label: 'Pregunta', value: (r) => r.body },
      { label: 'Estado', value: (r) => (r.answered ? 'Respondida' : 'Sin responder') },
    ],
    actions: [
      { label: 'Marcar respondida', visible: (r) => !r.answered, patch: () => ({ answered: true }) },
    ],
  },
  quiz: {
    singular: 'pregunta',
    endpoint: '/api/admin/quiz-questions',
    empty: 'Este cuestionario todavía no tiene preguntas.',
    canCreate: true,
    canDelete: true,
    defaults: () => ({ position: 1, correct_index: 1 }),
    toForm: (r) => ({ ...r, correct_index: Number(r.correct_index) + 1 }),
    fromForm: (v) => ({ ...v, correct_index: Number(v.correct_index) - 1, position: v.position ?? 0 }),
    validate: (v) => {
      if (!(v.options?.length >= 2)) return 'Escribe al menos 2 opciones, una por línea.'
      const correct = Number(v.correct_index)
      return Number.isInteger(correct) && correct >= 1 && correct <= v.options.length ? null : `La respuesta correcta debe ser un número del 1 al ${v.options.length}.`
    },
    fields: [
      { name: 'prompt', label: 'Pregunta', type: 'textarea', required: true },
      { name: 'options', label: 'Opciones (una por línea)', type: 'lines', required: true },
      { name: 'correct_index', label: 'Número de la opción correcta', type: 'number', required: true, help: 'Escribe 1 si es la primera opción, 2 si es la segunda, y así.' },
      { name: 'position', label: 'Orden', type: 'number' },
    ],
    columns: [
      { label: 'Pregunta', value: (r) => r.prompt },
      { label: 'Correcta', value: (r) => (r.options ?? [])[r.correct_index] ?? '—' },
    ],
  },
  speakers: {
    singular: 'ponente',
    endpoint: '/api/admin/event-speakers',
    empty: 'Este evento todavía no tiene ponentes.',
    canCreate: true,
    canDelete: true,
    fromForm: (v) => ({ ...v, position: v.position ?? 0 }),
    fields: [
      { name: 'name', label: 'Nombre', required: true },
      { name: 'title', label: 'Especialidad o cargo', help: 'Por ejemplo: Psicóloga clínica, Mtra. en Sexología.' },
      { name: 'bio', label: 'Descripción', type: 'textarea' },
      { name: 'photo_url', label: 'Foto', type: 'image' },
      { name: 'position', label: 'Orden', type: 'number' },
    ],
    columns: [
      { label: 'Ponente', value: (r) => r.name },
      { label: 'Especialidad', value: (r) => r.title || '—' },
      { label: 'Foto', value: (r) => (r.photo_url ? 'Sí' : 'Sin foto') },
    ],
  },
  templates: {
    singular: 'plantilla',
    endpoint: '/api/admin/live-templates',
    empty: 'Todavía no hay plantillas. Agrega una imagen por tema (por ejemplo, Sexualidad) y elígela al crear un en vivo.',
    canCreate: true,
    canDelete: true,
    fields: [
      { name: 'name', label: 'Tema', required: true, help: 'Por ejemplo: Sexualidad, Duelo, Primeros auxilios.' },
      { name: 'image_url', label: 'Imagen', type: 'image', required: true },
    ],
    columns: [
      { label: 'Tema', value: (r) => r.name },
    ],
  },
  notifications: {
    singular: 'aviso',
    endpoint: '/api/admin/notifications',
    empty: 'Todavía no hay avisos. Los en vivo, cursos y eventos nuevos mandan uno solo.',
    canCreate: true,
    canDelete: true,
    canEdit: false,
    defaults: () => ({ link: '/app/inicio' }),
    fields: [
      { name: 'title', label: 'Título', required: true },
      { name: 'body', label: 'Mensaje', type: 'textarea' },
      { name: 'link', label: 'Al tocarlo, abrir', help: 'Una dirección de la app, por ejemplo /app/cursos/catalogo.' },
    ],
    columns: [
      { label: 'Aviso', value: (r) => r.title },
      { label: 'Para', value: (r) => (r.user_id ? 'Una persona' : 'Todos') },
      { label: 'Enviado', value: (r) => new Date(r.created_at).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' }) },
    ],
  },
  users: {
    singular: 'usuario',
    endpoint: '/api/admin/users',
    empty: 'Los usuarios aparecerán aquí al registrarse.',
    fields: [
      { name: 'full_name', label: 'Nombre completo', required: true },
      { name: 'phone', label: 'Teléfono' },
      { name: 'role', label: 'Rol', type: 'select', options: ROLES, required: true },
    ],
    columns: [
      { label: 'Usuario', value: (r) => r.full_name || 'Sin nombre' },
      { label: 'Teléfono', value: (r) => r.phone || '—' },
      { label: 'Rol', value: (r) => labelOf(ROLES, r.role) },
    ],
  },
} satisfies Record<string, Section>

export type SectionName = keyof typeof SECTIONS

export const LESSON_TYPES: FieldOption[] = [
  { value: 'video', label: 'Video' },
  { value: 'quiz', label: 'Cuestionario' },
  { value: 'texto', label: 'Texto' },
  { value: 'actividad', label: 'Actividad' },
  { value: 'recurso', label: 'Recurso' },
]

const FEMENINOS = new Set(['transmisión', 'inscripción', 'constancia', 'entrada', 'sesión', 'encuesta', 'pregunta', 'plantilla', 'lección', 'actividad'])

/** «Nueva sesión», «Nuevo aviso»: concuerda el adjetivo con el sustantivo. */
export function nuevo(singular: string): string {
  return `${FEMENINOS.has(singular) ? 'Nueva' : 'Nuevo'} ${singular}`
}
