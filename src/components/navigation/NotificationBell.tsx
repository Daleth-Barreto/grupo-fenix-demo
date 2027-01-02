import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { supabase } from '../../lib/supabase'

interface Notice {
  id: string
  title: string
  body: string | null
  link: string | null
  icon: string
  created_at: string
}

const SEEN_KEY = 'avisos:visto-hasta'
const POLL_MS = 60_000

const readSeen = () => {
  try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' }
}
const writeSeen = (value: string) => {
  try { localStorage.setItem(SEEN_KEY, value) } catch { /* sin almacenamiento: solo no recuerda lo leído */ }
}

function ago(date: string): string {
  const minutes = Math.round((Date.now() - new Date(date).getTime()) / 60000)
  if (minutes < 1) return 'Ahora'
  if (minutes < 60) return `Hace ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `Hace ${hours} h`
  return new Date(date).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })
}

/**
 * Campana de avisos, como la de Facebook: en vivo, cursos y eventos nuevos, inscripciones y avisos del admin.
 * Con la app abierta llegan al momento; si la persona lo permite, también salen como notificación del celular.
 */
export default function NotificationBell() {
  const [signedIn, setSignedIn] = useState(false)
  const [notices, setNotices] = useState<Notice[]>([])
  const [seen, setSeen] = useState('')
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ top: number; right: number; width: number }>({ top: 64, right: 12, width: 320 })
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported')
  const shown = useRef(new Set<string>())
  const box = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('notifications')
      .select('id, title, body, link, icon, created_at')
      .order('created_at', { ascending: false })
      .limit(20)
    if (error || !data) return
    const list = data as Notice[]
    setNotices(list)
    // Avisos nuevos con la app abierta: también como notificación del sistema, si la persona la activó.
    const lastSeen = readSeen()
    if ('Notification' in window && Notification.permission === 'granted') {
      list.filter((n) => n.created_at > lastSeen && !shown.current.has(n.id) && Date.now() - new Date(n.created_at).getTime() < 10 * 60_000)
        .forEach((n) => {
          shown.current.add(n.id)
          const system = new Notification(n.title, { body: n.body ?? undefined, icon: '/brand/phoenix/phoenix_5.png', tag: n.id })
          system.onclick = () => { window.focus(); if (n.link) window.location.href = n.link }
        })
    }
    list.forEach((n) => shown.current.add(n.id))
  }, [])

  useEffect(() => {
    setSeen(readSeen())
    if ('Notification' in window) setPermission(Notification.permission)
    let timer: number | undefined
    let channel: ReturnType<typeof supabase.channel> | undefined
    supabase.auth.getSession().then(({ data }) => {
      if (!data.session) return
      setSignedIn(true)
      load()
      timer = window.setInterval(load, POLL_MS)
      // Si Supabase Realtime está activo para la tabla, el aviso llega al instante.
      channel = supabase.channel('avisos').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, () => load()).subscribe()
    })
    return () => {
      if (timer) window.clearInterval(timer)
      if (channel) supabase.removeChannel(channel)
    }
  }, [load])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => { const t = e.target as Node; if (!box.current?.contains(t) && !panel.current?.contains(t)) setOpen(false) }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [open])

  if (!signedIn) return null
  const unread = notices.filter((n) => n.created_at > seen).length

  const toggle = () => {
    const next = !open
    // Se ancla a la pantalla y no a la campana: junto a ella está el botón de salir y en celular se salía por la izquierda.
    const r = box.current?.getBoundingClientRect()
    if (r) {
      // clientWidth y no 100vw: en computadora la barra de desplazamiento ocupa espacio.
      const vw = document.documentElement.clientWidth, ancho = Math.min(340, vw - 24)
      setPos({ top: Math.round(r.bottom + 8), right: Math.max(12, Math.min(Math.round(vw - r.right), vw - ancho - 12)), width: ancho })
    }
    setOpen(next)
    if (next && notices[0]) {
      writeSeen(notices[0].created_at)
      window.setTimeout(() => setSeen(notices[0].created_at), 1500)
    }
  }
  const askPermission = async () => {
    if (!('Notification' in window)) return
    setPermission(await Notification.requestPermission())
  }

  return (
    <div ref={box} className="relative">
      <button type="button" id="campana-avisos" onClick={toggle} aria-label={unread ? `Avisos, ${unread} sin leer` : 'Avisos'} aria-expanded={open}
        className="relative text-primary hover:opacity-70 p-2.5 rounded-full transition-opacity active:scale-95 min-w-[44px] min-h-[44px] flex items-center justify-center">
        <span className="material-symbols-outlined" style={unread ? { fontVariationSettings: "'FILL' 1" } : undefined}>notifications</span>
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-error text-white text-xs font-bold flex items-center justify-center">{unread > 9 ? '9+' : unread}</span>
        )}
      </button>
      {/* En el body: el encabezado usa backdrop-blur y eso vuelve «fixed» relativo a él, no a la pantalla. */}
      {open && createPortal(
        <div ref={panel} role="dialog" aria-label="Avisos" style={{ top: pos.top, right: pos.right, width: pos.width }} className="fixed max-h-[70vh] overflow-y-auto bg-surface rounded-2xl shadow-elevated border border-surface-variant z-[60]">
          <div className="px-4 py-3 border-b border-surface-variant flex items-center justify-between">
            <p className="text-sm font-bold text-primary">Avisos</p>
            {permission === 'default' && (
              <button type="button" onClick={askPermission} className="text-xs font-semibold text-secondary-deep">Activar en mi celular</button>
            )}
          </div>
          {notices.length === 0 ? (
            <p className="text-sm text-on-surface-variant p-4 text-center">Todavía no tienes avisos.</p>
          ) : (
            <ul>
              {notices.map((n) => (
                <li key={n.id}>
                  <a href={n.link || '#'} className={`flex gap-3 px-4 py-3 border-b border-surface-variant/60 hover:bg-surface-container-low ${n.created_at > seen ? 'bg-secondary/10' : ''}`}>
                    <span className="w-9 h-9 rounded-full bg-surface-container flex items-center justify-center flex-shrink-0 text-secondary">
                      <span className="material-symbols-outlined text-[20px]">{n.icon || 'notifications'}</span>
                    </span>
                    <span className="flex flex-col min-w-0">
                      <span className="text-sm font-semibold text-primary leading-snug">{n.title}</span>
                      {n.body && <span className="text-xs text-on-surface-variant line-clamp-2">{n.body}</span>}
                      <span className="text-xs text-outline mt-0.5">{ago(n.created_at)}</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>,
        document.body,
      )}
    </div>
  )
}
