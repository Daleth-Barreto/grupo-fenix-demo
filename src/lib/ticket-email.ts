import { escapeHtml } from '../utils/escape-html'

/**
 * Plantilla del correo con el boleto. Es la misma para todos los congresos: solo cambian los datos.
 * Usa tablas y estilos en línea porque Gmail, Outlook y Apple Mail ignoran el CSS moderno.
 */
export interface TicketEmailData {
  siteUrl: string
  attendee: string
  eventTitle: string
  dateText: string
  location: string
  venue?: string | null
  ticketName?: string | null
  ticketCode: string
  coverImage?: string | null
}

const NAVY = '#0f2a44'
const ORANGE = '#fe9511'
const MUTED = '#4c5d70'

export function ticketEmailHtml(d: TicketEmailData): string {
  const e = escapeHtml
  const site = d.siteUrl.replace(/\/$/, '')
  const qr = `${site}/api/qr.png?c=${encodeURIComponent(d.ticketCode)}`
  const logo = `${site}/brand/phoenix/phoenix_5_white.png`
  const folio = d.ticketCode.slice(0, 8).toUpperCase()
  const row = (label: string, value: string) => value
    ? `<tr><td style="padding:6px 0;color:${MUTED};font-size:13px;width:110px;vertical-align:top">${e(label)}</td><td style="padding:6px 0;color:${NAVY};font-size:14px;font-weight:600">${e(value)}</td></tr>`
    : ''

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(d.eventTitle)}</title></head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;padding:24px 12px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:18px;overflow:hidden">
  <tr><td style="background:${NAVY};padding:22px 24px" align="center">
    <img src="${logo}" width="64" alt="Grupo Fénix" style="display:block;margin:0 auto 8px">
    <div style="color:#ffffff;font-size:18px;font-weight:bold;letter-spacing:.5px">GRUPO <span style="color:${ORANGE}">FÉNIX</span></div>
  </td></tr>
  <tr><td style="height:4px;background:${ORANGE}"></td></tr>
  ${d.coverImage ? `<tr><td><img src="${e(d.coverImage)}" width="560" alt="" style="display:block;width:100%;max-height:220px;object-fit:cover"></td></tr>` : ''}
  <tr><td style="padding:26px 28px 8px">
    <div style="color:${ORANGE};font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:1px">Tu boleto de acceso</div>
    <h1 style="margin:6px 0 4px;color:${NAVY};font-size:22px;line-height:1.3">${e(d.eventTitle)}</h1>
    <p style="margin:0;color:${MUTED};font-size:14px">¡Hola, ${e(d.attendee)}! Tu pago está confirmado. Presenta este código QR en la entrada.</p>
  </td></tr>
  <tr><td align="center" style="padding:18px 28px">
    <table role="presentation" cellpadding="0" cellspacing="0" style="border:2px dashed #c9d6ea;border-radius:16px"><tr><td align="center" style="padding:18px">
      <img src="${qr}" width="240" height="240" alt="Código QR de tu boleto" style="display:block">
      <div style="margin-top:8px;color:${NAVY};font-size:13px;font-weight:bold;letter-spacing:2px">FOLIO ${e(folio)}</div>
    </td></tr></table>
  </td></tr>
  <tr><td style="padding:0 28px 8px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e3e8f0;border-bottom:1px solid #e3e8f0;padding:8px 0">
      ${row('Asistente', d.attendee)}
      ${row('Entrada', d.ticketName ?? '')}
      ${row('Fecha', d.dateText)}
      ${row('Lugar', [d.venue, d.location].filter(Boolean).join(' · '))}
    </table>
  </td></tr>
  <tr><td style="padding:16px 28px 4px;color:${MUTED};font-size:13px;line-height:1.6">
    <b style="color:${NAVY}">Antes de llegar:</b><br>
    • Sube el brillo de tu pantalla o imprime este correo.<br>
    • El código es personal: si lo compartes, otra persona podría registrar tu entrada.<br>
    • También lo encuentras en la app, en <b>Mis eventos → Ver boleto</b>.
  </td></tr>
  <tr><td align="center" style="padding:18px 28px 26px">
    <a href="${site}/app/mis-eventos" style="display:inline-block;background:${ORANGE};color:${NAVY};padding:13px 26px;border-radius:12px;font-weight:bold;font-size:14px;text-decoration:none">Abrir mi boleto en la app</a>
  </td></tr>
  <tr><td style="background:#f5f7fb;padding:16px 28px;color:${MUTED};font-size:11px;text-align:center">
    Grupo Fénix · Congresos, cursos y capacitación con valor curricular<br>
    Recibiste este correo porque te inscribiste a ${e(d.eventTitle)}.
  </td></tr>
</table>
</td></tr></table>
</body></html>`
}
