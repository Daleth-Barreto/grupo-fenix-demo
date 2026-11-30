import type { APIRoute } from 'astro'
import QRCode from 'qrcode'

export const prerender = false

// Imagen del QR del boleto para el correo: los correos no muestran imágenes incrustadas en base64.
// Solo acepta códigos de boleto (uuid) para no servir como generador de QR para cualquier cosa.
export const GET: APIRoute = async ({ url }) => {
  const code = url.searchParams.get('c') ?? ''
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(code)) {
    return new Response('Código no válido', { status: 400 })
  }
  const png = await QRCode.toBuffer(code, { width: 480, margin: 4, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } })
  return new Response(new Uint8Array(png), {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=31536000, immutable' },
  })
}
