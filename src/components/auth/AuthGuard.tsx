import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuthStore } from '../../store/auth.store'
import { registerInstallation } from '../../lib/app-installation'

interface AuthGuardProps {
  children: React.ReactNode
  redirectTo?: string
}

export default function AuthGuard({ children, redirectTo = '/app/login' }: AuthGuardProps) {
  const { user, setUser } = useAuthStore()
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession()
      
      if (session?.user) {
        setUser({
          id: session.user.id,
          email: session.user.email || '',
          full_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || '',
          role: 'student',
          avatar_url: session.user.user_metadata?.avatar_url,
          created_at: session.user.created_at,
        } as any)
      } else {
        setUser(null)
        if (typeof window !== 'undefined') {
          // replace y no href: si la página protegida queda en el historial, «atrás» vuelve a ella,
          // redirige otra vez al login y en la app de Android nunca se puede salir.
          window.location.replace(`${redirectTo}?next=${encodeURIComponent(window.location.pathname)}`)
        }
      }
      setLoading(false)
    }

    checkSession()

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (session?.user) {
        setUser({
          id: session.user.id,
          email: session.user.email || '',
          full_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || '',
          role: 'student',
          avatar_url: session.user.user_metadata?.avatar_url,
          created_at: session.user.created_at,
        } as any)
      } else {
        setUser(null)
        if (typeof window !== 'undefined' && event === 'SIGNED_OUT') {
          window.location.replace(redirectTo)
        }
      }
    })

    return () => subscription.unsubscribe()
  }, [setUser, redirectTo])

  const userId = user?.id
  useEffect(() => {
    if (!userId || loading) return
    const register = () => {
      if (document.visibilityState !== 'visible') return
      void registerInstallation(userId).catch((error) => console.warn('[instalación]', error?.code ?? 'registro no disponible'))
    }
    register()
    document.addEventListener('visibilitychange', register)
    const refresh = window.setInterval(register, 15 * 60_000)
    return () => {
      document.removeEventListener('visibilitychange', register)
      window.clearInterval(refresh)
    }
  }, [loading, userId])

  // Cuando los hijos ya están en el DOM, avisamos a los <script> de la página
  // (ver src/utils/app-ready.ts). Sin esto, sus botones no se conectan.
  useEffect(() => {
    if (!loading && user) {
      document.documentElement.dataset.appReady = 'true'
      document.dispatchEvent(new Event('app:ready'))
    }
  }, [loading, user])

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-secondary/30 border-t-secondary rounded-full animate-spin" />
      </div>
    )
  }

  if (!user) {
    return null
  }

  return <>{children}</>
}
