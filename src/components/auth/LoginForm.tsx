import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { adminFetch } from '../../lib/admin-fetch'
import { mensajeAuth } from '../../lib/mensaje-auth'

export default function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [showPw, setShowPw] = useState(false)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    // Validación propia: la del navegador sale en el idioma del teléfono (en inglés en muchos equipos).
    const correo = email.trim()
    if (!correo) return setError('Ingresa tu correo electrónico.')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) return setError('Ese correo no es válido.')
    if (!password) return setError('Ingresa tu contraseña.')
    setLoading(true)
    const { error: err } = await supabase.auth.signInWithPassword({ email: correo, password })
    if (err) {
      setLoading(false)
      setError(mensajeAuth(err.message))
      return
    }
    // Solo rutas internas: un enlace ?next= no debe poder sacar al usuario del sitio.
    const next = new URLSearchParams(window.location.search).get('next') ?? ''
    const ticketReturn = /^\/app\/boletera\/[\da-f-]{36}\?(?:modo=admin|session=cs_test_[a-z0-9]+(?:&cancel=1)?)$/i
    if (/^\/app\/[\w/-]*$/.test(next) || ticketReturn.test(next)) {
      window.location.href = next
      return
    }
    // El staff entra directo a su panel; los alumnos, a la app. Desde el panel, "Ver la app" regresa.
    // El rol lo confirma el servidor. Si la consulta falla, entra a la app como siempre.
    // El botón sigue en "cargando" mientras se consulta, para que no se pueda enviar dos veces.
    let destino = '/app/inicio'
    try {
      const res = await adminFetch('/api/admin/me')
      if (res.ok) {
        const { role } = (await res.json()) as { role?: string }
        if (role === 'admin' || role === 'instructor') destino = '/admin'
      }
    } catch {
      // Sin red o sin servidor: se queda en la app.
    }
    window.location.href = destino
  }

  return (
    <>
      <div className="mb-6">
        <h2 className="text-[22px] font-bold text-primary">Acceso a tu cuenta</h2>
        <p className="text-sm text-on-surface-variant mt-1">Ingresa para continuar tu formación.</p>
      </div>

      <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className="text-[13px] font-semibold text-primary ml-1">Correo electrónico</label>
          <div className="relative">
            <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline text-[22px] pointer-events-none">mail</span>
            <input id="email" type="email" inputMode="email" autoComplete="email" required placeholder="tucorreo@ejemplo.com" value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full bg-surface-soft rounded-2xl py-4 text-base text-primary placeholder:text-outline outline-none pl-12 pr-4 border border-transparent focus:border-secondary focus:ring-4 focus:ring-secondary/10 transition-all min-h-[52px]" />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="password" className="text-[13px] font-semibold text-primary ml-1">Contraseña</label>
          <div className="relative">
            <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 text-outline text-[22px] pointer-events-none">lock</span>
            <input id="password" type={showPw ? 'text' : 'password'} autoComplete="current-password" required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-surface-soft rounded-2xl py-4 text-base text-primary placeholder:text-outline outline-none pl-12 pr-12 border border-transparent focus:border-secondary focus:ring-4 focus:ring-secondary/10 transition-all min-h-[52px]" />
            <button type="button" onClick={() => setShowPw((v) => !v)} className="absolute right-2 top-1/2 -translate-y-1/2 text-outline hover:text-primary transition-colors min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full active:scale-95" aria-label={showPw ? 'Ocultar' : 'Mostrar'}>
              <span className="material-symbols-outlined text-[22px]">{showPw ? 'visibility_off' : 'visibility'}</span>
            </button>
          </div>
        </div>

        <div className="flex justify-end -mt-1">
          <a href="/app/recuperar" className="inline-flex min-h-11 items-center text-sm font-semibold text-secondary-deep hover:underline">¿Olvidaste tu contraseña?</a>
        </div>

        {error && (
          <div className="bg-error-container text-on-error-container text-sm rounded-2xl px-4 py-3 flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>{error}
          </div>
        )}

        <button type="submit" disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 font-semibold rounded-2xl transition-all duration-200 active:scale-[0.98] disabled:opacity-60 bg-secondary text-on-secondary hover:bg-secondary-deep shadow-card hover:shadow-elevated text-[15px] py-4 px-6 min-h-[52px]">
          {loading ? <span className="w-5 h-5 border-2 border-current/30 border-t-current rounded-full animate-spin" /> : 'Iniciar sesión'}
        </button>
      </form>

      <p className="text-center text-sm text-on-surface-variant mt-6">
        ¿No tienes cuenta?{' '}<a href="/app/registro" className="inline-flex min-h-11 items-center font-semibold text-secondary-deep hover:underline">Regístrate</a>
      </p>
    </>
  )
}
