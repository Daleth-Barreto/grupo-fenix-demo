// Traduce los errores de Supabase Auth, que llegan en inglés, a mensajes para el usuario.
const MENSAJES: [RegExp, string][] = [
  [/invalid login credentials/i, 'Correo o contraseña incorrectos.'],
  [/email not confirmed/i, 'Confirma tu correo antes de entrar. Revisa tu bandeja de entrada.'],
  [/user already registered|already been registered/i, 'Ya existe una cuenta con ese correo. Inicia sesión.'],
  [/password should be at least|weak password/i, 'La contraseña es muy débil. Usa al menos 6 caracteres.'],
  [/new password should be different/i, 'La nueva contraseña debe ser distinta a la anterior.'],
  [/rate limit|too many requests|security purposes/i, 'Demasiados intentos. Espera un momento e inténtalo de nuevo.'],
  [/unable to validate email|invalid email|email address .* is invalid/i, 'Ese correo no es válido.'],
  [/failed to fetch|network/i, 'Sin conexión. Revisa tu internet.'],
  [/expired|invalid.*(token|link)/i, 'El enlace venció. Pide uno nuevo.'],
]

export function mensajeAuth(mensaje: string): string {
  return MENSAJES.find(([r]) => r.test(mensaje))?.[1] ?? 'No se pudo completar. Inténtalo de nuevo.'
}
