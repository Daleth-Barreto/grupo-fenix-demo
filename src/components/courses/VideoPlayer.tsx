import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import { adminFetch } from '../../lib/admin-fetch'
import { supabase } from '../../lib/supabase'

interface Props {
  backHref: string
  instructor: string
  courseTitle: string
  lessonTitle: string
  duration: string
  videoUrl?: string
  isVideo?: boolean
  lessonId?: string
}

const SAVE_EVERY_SECONDS = 10
// Margen para los saltos pequeños de la barra (al pausar o al regresar unos segundos).
const SKIP_TOLERANCE = 2

export interface VideoProgressDetail {
  lessonId: string
  max: number
  duration: number
}

/** Avisa al botón de "Marcar como completada" hasta dónde se ha visto el video. */
export const VIDEO_PROGRESS_EVENT = 'leccion:avance'

// Reproductor real: si la lección no tiene video lo dice, en vez de simular controles.
export default function VideoPlayer({ backHref, instructor, courseTitle, lessonTitle, duration, videoUrl, isVideo = true, lessonId }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState(false)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !videoUrl) return
    if (videoUrl.includes('.m3u8') && Hls.isSupported()) {
      const hls = new Hls()
      hls.loadSource(videoUrl)
      hls.attachMedia(video)
      hls.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) setError(true) })
      return () => hls.destroy()
    }
    video.src = videoUrl
  }, [videoUrl])

  // Continuar donde se quedó (como YouTube), contar el tiempo que de verdad vio y no dejar adelantar.
  useEffect(() => {
    const video = videoRef.current
    if (!video || !videoUrl || !lessonId) return
    const url = `/api/lessons/${encodeURIComponent(lessonId)}/position`
    let token = ''
    let resume = 0
    let max = 0
    let watched = 0
    let lastTime = 0
    let lastSaved = -1
    let loaded = false

    supabase.auth.getSession().then(({ data }) => { token = data.session?.access_token ?? '' })

    const payload = () => JSON.stringify({
      seconds: Math.floor(video.currentTime),
      watched_seconds: Math.floor(watched),
      max_seconds: Math.floor(max),
      duration_seconds: Math.floor(video.duration || 0),
    })
    const announce = () => window.dispatchEvent(new CustomEvent<VideoProgressDetail>(VIDEO_PROGRESS_EVENT, {
      detail: { lessonId, max: Math.floor(max), duration: Math.floor(video.duration || 0) },
    }))
    const save = () => {
      if (!loaded) return
      lastSaved = video.currentTime
      adminFetch(url, { method: 'PUT', body: payload() }).catch(() => {})
    }
    // Al salir o cerrar la app: keepalive hace que el guardado no se corte a la mitad.
    const saveOnExit = () => {
      if (!loaded || !token) return
      fetch(url, { method: 'PUT', keepalive: true, body: payload(), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }).catch(() => {})
    }

    const onTime = () => {
      const now = video.currentTime
      const delta = now - lastTime
      // Solo cuenta lo que se reprodujo de corrido, no los saltos.
      if (!video.paused && delta > 0 && delta < 1.5) watched += delta
      if (now > max && now <= max + SKIP_TOLERANCE) max = now
      lastTime = now
      if (Math.abs(now - lastSaved) >= SAVE_EVERY_SECONDS) save()
      announce()
    }
    const onSeeking = () => {
      // No deja adelantar más allá de lo que ya vio.
      if (video.currentTime > max + SKIP_TOLERANCE) {
        video.currentTime = max
        setBlocked(true)
        window.setTimeout(() => setBlocked(false), 2500)
      }
      lastTime = video.currentTime
    }
    const onEnded = () => {
      max = video.duration || max
      save()
      announce()
    }
    const seek = () => {
      // Si casi lo terminó, vuelve a empezar en lugar de saltar al final.
      if (resume > 0 && (!video.duration || resume < video.duration - 10)) video.currentTime = resume
      lastTime = video.currentTime
      announce()
    }
    const onHidden = () => { if (document.visibilityState === 'hidden') saveOnExit() }

    adminFetch(url)
      .then(async (res) => {
        if (res.ok) {
          const saved = (await res.json()) as { seconds: number; watched_seconds?: number; max_seconds?: number }
          resume = saved.seconds ?? 0
          watched = saved.watched_seconds ?? 0
          // Avances guardados antes de este cambio: cuenta como visto hasta donde se quedó.
          max = Math.max(saved.max_seconds ?? 0, resume)
        }
        loaded = true
        lastSaved = resume
        if (video.readyState >= 1) seek()
      })
      .catch(() => { loaded = true })

    video.addEventListener('loadedmetadata', seek)
    video.addEventListener('timeupdate', onTime)
    video.addEventListener('seeking', onSeeking)
    video.addEventListener('pause', save)
    video.addEventListener('ended', onEnded)
    window.addEventListener('pagehide', saveOnExit)
    document.addEventListener('visibilitychange', onHidden)
    return () => {
      saveOnExit()
      video.removeEventListener('loadedmetadata', seek)
      video.removeEventListener('timeupdate', onTime)
      video.removeEventListener('seeking', onSeeking)
      video.removeEventListener('pause', save)
      video.removeEventListener('ended', onEnded)
      window.removeEventListener('pagehide', saveOnExit)
      document.removeEventListener('visibilitychange', onHidden)
    }
  }, [videoUrl, lessonId])

  return (
    <div className="flex-1 flex flex-col bg-background">
      <div className="bg-black w-full relative" style={isVideo || videoUrl ? { aspectRatio: '16/9' } : { height: '4.5rem' }}>
        <a href={backHref} aria-label="Volver al curso" className="absolute top-3 left-3 z-20 text-white bg-black/60 backdrop-blur-sm rounded-full p-2.5 hover:bg-black/80 transition-colors active:scale-95 min-w-[44px] min-h-[44px] flex items-center justify-center">
          <span className="material-symbols-outlined">arrow_back</span>
        </a>
        {blocked && (
          <p role="status" className="absolute top-3 left-1/2 -translate-x-1/2 z-20 bg-black/75 text-white text-xs font-semibold px-3 py-2 rounded-full whitespace-nowrap">
            Primero termina de ver esta parte
          </p>
        )}
        {videoUrl && !error ? (
          <video ref={videoRef} className="w-full h-full" controls playsInline controlsList="nodownload noplaybackrate" disablePictureInPicture onError={() => setError(true)} />
        ) : !isVideo ? null : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-white text-center px-6">
            <span className="material-symbols-outlined text-[48px] mb-2">videocam_off</span>
            <p className="text-sm">{error ? 'No se pudo cargar el video.' : 'El video de esta lección todavía no está disponible.'}</p>
          </div>
        )}
      </div>

      <div className="px-4 sm:px-5 py-4 bg-surface flex-1">
        <h1 className="text-[17px] sm:text-[18px] font-bold text-primary leading-snug">{lessonTitle}</h1>
        <p className="text-xs text-on-surface-variant mt-2">{instructor ? `${instructor} · ` : ''}{courseTitle}</p>
        {duration && <p className="text-xs text-outline mt-1">Duración: {duration}</p>}
      </div>
    </div>
  )
}
