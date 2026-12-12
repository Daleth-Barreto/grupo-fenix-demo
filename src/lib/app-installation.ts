import { version } from '../../package.json'
import { supabase } from './supabase'

export type AppPlatform = 'web' | 'ios' | 'android'

export const platformLabels: Record<AppPlatform, string> = {
  web: 'Navegador o app web',
  ios: 'App de iPhone o iPad',
  android: 'App de Android',
}

type NativeBridge = { isNativePlatform?: () => boolean; getPlatform?: () => string }

function getPlatform(): AppPlatform {
  const bridge = (window as Window & { Capacitor?: NativeBridge }).Capacitor
  const platform = bridge?.isNativePlatform?.() ? bridge.getPlatform?.() : undefined
  return platform === 'ios' || platform === 'android' ? platform : 'web'
}

function storageKey(userId: string) {
  return `fenix:installation:${userId}`
}

export function readInstallationId(userId: string): string | null {
  try {
    const value = localStorage.getItem(storageKey(userId))
    return value && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value) ? value : null
  } catch {
    return null
  }
}

const recent = new Map<string, Promise<string | null>>()

export async function registerInstallation(userId: string): Promise<string | null> {
  let id = readInstallationId(userId)
  if (!id) {
    try {
      id = crypto.randomUUID()
      localStorage.setItem(storageKey(userId), id)
    } catch {
      // Sin almacenamiento persistente, omitir el registro en vez de crear un ID por visita.
      return null
    }
  }

  const platform = getPlatform()
  const key = `${userId}:${id}:${platform}:${version}`
  const pending = recent.get(key)
  if (pending) return pending
  const heartbeatKey = `${storageKey(userId)}:seen:${id}:${platform}:${version}`
  try {
    const elapsed = Date.now() - Number(sessionStorage.getItem(heartbeatKey))
    if (elapsed >= 0 && elapsed < 15 * 60_000) return id
  } catch {
    // La base también limita las escrituras si el navegador bloquea sessionStorage.
  }

  const installationId = id
  const request = (async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (session?.user.id !== userId) return null
    const { error } = await supabase.rpc('register_app_installation', {
      p_user_id: userId,
      p_installation_id: installationId,
      p_platform: platform,
      p_app_version: version,
    })
    if (error) throw error
    try {
      sessionStorage.setItem(heartbeatKey, String(Date.now()))
    } catch {
      // La instalación ya quedó registrada.
    }
    return installationId
  })().finally(() => recent.delete(key))
  recent.set(key, request)
  return request
}
