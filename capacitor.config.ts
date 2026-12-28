import type { CapacitorConfig } from '@capacitor/cli'

// Astro necesita SSR. Para pruebas se usa un servidor propio con HTTPS.
const origin = process.env.FENIX_MOBILE_URL ? new URL(process.env.FENIX_MOBILE_URL) : null
if (origin && (origin.protocol !== 'https:' || origin.username || origin.password)) {
  throw new Error('FENIX_MOBILE_URL requiere un origen HTTPS de confianza.')
}

const config: CapacitorConfig = {
  appId: 'com.eventosgrupofenix.app',
  appName: 'Grupo Fénix',
  webDir: 'mobile/dist',
  server: origin ? { url: origin.origin, cleartext: false } : undefined,
}
export default config
