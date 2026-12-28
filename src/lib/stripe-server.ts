import Stripe from 'stripe'
import { getEnv } from './server-env'

function cliente(key: string): Stripe {
  // Solo para pruebas locales con un Stripe simulado (p. ej. http://127.0.0.1:12111).
  // En producción no se define y se usa la API real de Stripe.
  const base = getEnv('STRIPE_API_BASE')
  const local = base ? new URL(base) : null
  return new Stripe(key, {
    httpClient: Stripe.createFetchHttpClient(),
    ...(local ? { host: local.hostname, port: Number(local.port), protocol: local.protocol.replace(':', '') as 'http' | 'https' } : {}),
  })
}

/** Cliente de Stripe para el Worker. Devuelve null si falta la clave secreta. */
export function getStripe(): Stripe | null {
  const key = getEnv('STRIPE_SECRET_KEY')
  return key ? cliente(key) : null
}

/** Cliente de Stripe en modo de prueba para el plano de asientos. Solo acepta llaves sk_test_. */
export function getTestStripe(): Stripe | null {
  const key = getEnv('STRIPE_TEST_SECRET_KEY')
  return key.startsWith('sk_test_') ? cliente(key) : null
}
