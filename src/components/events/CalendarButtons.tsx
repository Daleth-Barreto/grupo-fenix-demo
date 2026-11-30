interface Props {
  event: { id: string; title: string; start_date: string | null; end_date: string | null; location?: string | null }
  compact?: boolean
}

const day = (date: string) => date.slice(0, 10).replace(/-/g, '')
function dayAfter(date: string): string {
  const next = new Date(`${date.slice(0, 10)}T00:00:00Z`)
  next.setUTCDate(next.getUTCDate() + 1)
  return next.toISOString().slice(0, 10)
}

/** Agregar el evento al calendario del celular. Solo se muestra a quien ya pagó. */
export default function CalendarButtons({ event, compact = false }: Props) {
  if (!event.start_date) return null
  const end = event.end_date ?? event.start_date
  const google = new URL('https://calendar.google.com/calendar/render')
  google.searchParams.set('action', 'TEMPLATE')
  google.searchParams.set('text', event.title)
  google.searchParams.set('dates', `${day(event.start_date)}/${day(dayAfter(end))}`)
  if (event.location) google.searchParams.set('location', event.location)
  google.searchParams.set('details', `Tu inscripción a ${event.title} con Grupo Fénix.`)

  const button = `inline-flex items-center gap-2 rounded-2xl border border-surface-variant text-primary font-semibold ${compact ? 'px-3 py-2.5 text-xs min-h-[40px]' : 'px-4 py-3 text-sm min-h-[44px]'}`
  return (
    <div className="calendar-buttons flex flex-wrap gap-2">
      <a href={google.toString()} target="_blank" rel="noopener noreferrer" className={button} data-calendar="google">
        <span className="material-symbols-outlined text-[18px]">event</span>
        Google Calendar
      </a>
      <a href={`/api/events/${event.id}/calendar.ics`} className={button} data-calendar="ics">
        <span className="material-symbols-outlined text-[18px]">calendar_add_on</span>
        iPhone / Outlook
      </a>
    </div>
  )
}
