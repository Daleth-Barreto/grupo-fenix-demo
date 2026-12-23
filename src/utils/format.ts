/** Formatea un precio en pesos mexicanos sin decimales. */
export function formatPrice(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 0,
  }).format(amount)
}

/**
 * Convierte una fecha a Date.
 * Las fechas solo-día ("YYYY-MM-DD") se leen como medianoche LOCAL.
 * Con new Date("YYYY-MM-DD") se leen como UTC y en México salen un día antes (auditoría A1).
 */
export function parseDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return new Date(value)
}

export function formatDateDMY(value: string): string {
  const date = parseDate(value)
  if (!Number.isFinite(date.getTime())) return '—'
  return [date.getDate(), date.getMonth() + 1, date.getFullYear()]
    .map((part, index) => String(part).padStart(index === 2 ? 4 : 2, '0')).join('/')
}

export function dateInputToISO(value: string): string | null {
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim())
  if (!parts || parts[3] === '0000') return null
  const iso = `${parts[3]}-${parts[2]}-${parts[1]}`
  const date = new Date(`${iso}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null
}

/** Muestra las fechas completas en formato dd/mm/yyyy. */
export function formatDateRange(start: string, end: string): string {
  const first = formatDateDMY(start)
  const last = formatDateDMY(end)
  if (first === '—' || first === last) return last
  return last === '—' ? first : `${first} – ${last}`
}

/** Devuelve el día y mes corto para el "date chip" de las tarjetas. */
export function getDateChip(date: string): { day: string; month: string } {
  const d = parseDate(date)
  return {
    day: String(d.getDate()).padStart(2, '0'),
    month: d.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '').toUpperCase(),
  }
}

/** Un evento ya pasó cuando terminó su último día. */
export function isEventPast(endDate: string): boolean {
  const end = parseDate(endDate)
  end.setHours(23, 59, 59, 999)
  return end.getTime() < Date.now()
}

/** Calcula los días restantes hasta una fecha (>= 0). */
export function daysUntil(date: string): number {
  const diff = parseDate(date).getTime() - Date.now()
  return Math.max(0, Math.ceil(diff / 86400000))
}
