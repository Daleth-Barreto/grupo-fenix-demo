import Stripe from 'stripe'
import { getEnv } from './server-env'

function cliente(key: string): Stripe {
  // Solo para pruebas locales con un Stripe simulado (p. ej. http://127.0.0.1:12111).
  // En producción no se define y se usa la API real de Stripe.
  const base = getEnv('STRIPE_API_BASE')
  const local = base ? new URL(base) : null
  if (local && (!['localhost','127.0.0.1'].includes(local.hostname) || key!=='sk_test_mock')) {
    throw Error('El servidor simulado requiere una clave ficticia y localhost.')
  }
  return new Stripe(key, {
    httpClient: Stripe.createFetchHttpClient(),
    ...(local ? { host: local.hostname, port: Number(local.port), protocol: local.protocol.replace(':', '') as 'http' | 'https' } : {}),
  })
}

// Nunca activar cobros reales por el simple hecho de instalar una clave.
export function checkoutTest() {
  return getEnv('STRIPE_MODE').trim() !== 'live'
}

/** Solo el webhook de operaciones reales puede activar inscripciones. */
export function getStripe(): Stripe | null {
  const key = getEnv('STRIPE_SECRET_KEY').trim()
  return key.startsWith('sk_live_') ? cliente(key) : null
}

/** Cliente de Stripe en modo de prueba para el plano de asientos. Solo acepta llaves sk_test_. */
export function getTestStripe(): Stripe | null {
  const key = getEnv('STRIPE_TEST_SECRET_KEY').trim() || getEnv('STRIPE_SECRET_KEY').trim()
  return key.startsWith('sk_test_') ? cliente(key) : null
}
