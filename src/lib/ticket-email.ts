import { escapeHtml } from '../utils/escape-html'
import { CONTACTO } from '../data/sitio'

/**
 * Plantilla del correo con el boleto, basada en el ejemplo del cliente (boleto del sitio oficial).
 * Es la misma para todos los congresos: solo cambian los datos del evento y del comprador.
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
  /** Precio pagado en pesos. Si no se conoce, solo se muestra el nombre de la entrada. */
  price?: number | null
  ticketCode: string
  coverImage?: string | null
  /** Fecha en que se pagó el pedido. */
  orderDate?: Date | null
  paymentStatus?: string
}

const INK = '#111111'
const MUTED = '#3d3d3d'

/** Folio corto que se ve en el boleto: los primeros 8 caracteres del código, como en la app. */
export function ticketFolio(code: string): string {
  const short = code.replace(/-/g, '').slice(0, 8).toUpperCase()
  return `${short.slice(0, 4)}-${short.slice(4)}`
}

function money(value: number): string {
  return `$${value.toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
}

function shortDate(date: Date): string {
  return date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Mexico_City' }).replace('.', '')
}

export function ticketEmailHtml(d: TicketEmailData): string {
  const e = escapeHtml
  const site = d.siteUrl.replace(/\/$/, '')
  const qr = `${site}/api/qr.png?c=${encodeURIComponent(d.ticketCode)}`
  const logo = `${site}/brand/phoenix/phoenix_5.png`
  const entry = [d.ticketName, typeof d.price === 'number' ? money(d.price) : ''].filter(Boolean).join(' – ')
  const place = [d.dateText, d.venue, d.location].filter(Boolean).join(', ')
  const cover = d.coverImage ? e(d.coverImage) : ''
  const label = (text: string) => `<div style="color:${MUTED};font-size:14px;margin:0 0 4px">${e(text)}</div>`
  const value = (text: string) => `<div style="color:${INK};font-size:15px;font-weight:bold;line-height:1.45">${e(text)}</div>`

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${e(d.eventTitle)}</title>
<style>
@media (max-width:600px){
  .gf-col{display:block!important;width:100%!important;box-sizing:border-box}
  .gf-pad{padding:0 16px 16px!important}
  .gf-title{padding:12px 16px!important}
  .gf-title div{font-size:22px!important}
}
</style></head>
<body style="margin:0;padding:0;background:#f2f2f2;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2;padding:24px 8px">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border:1px solid #e2e2e2">

  <tr><td${cover ? ` background="${cover}"` : ''} bgcolor="#dfe7f1" style="background-color:#dfe7f1;${cover ? `background-image:url('${cover}');background-size:cover;background-position:center;` : ''}">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td class="gf-col" width="50%" valign="top">
        <img src="${logo}" width="34" alt="Grupo Fénix" style="display:block;margin:20px 0 0 24px">
        <div class="gf-title" style="padding:20px 24px 24px">
          <div style="display:inline-block;background:#ffffff;background:rgba(255,255,255,0.9);border-radius:12px;padding:12px 16px;color:${INK};font-size:28px;font-weight:bold;line-height:1.25">${e(d.eventTitle)}</div>
        </div>
      </td>
      <td class="gf-col gf-pad" width="50%" valign="top" style="padding:20px 20px 20px 0">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:14px"><tr><td style="padding:20px 22px">
          <img src="${qr}" width="130" height="130" alt="Código QR de tu entrada" style="display:block;margin:0 0 16px">
          ${entry ? `${label('Entrada y precio')}${value(entry)}<div style="height:14px"></div>` : ''}
          ${label('Titular de la entrada')}${value(d.attendee)}
        </td></tr></table>
      </td>
    </tr></table>
  </td></tr>

  <tr><td style="padding:26px 24px 8px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td class="gf-col" width="52%" valign="top" style="padding:0 16px 16px 0">${label('Horario y ubicación')}${value(place)}</td>
      <td class="gf-col" width="26%" valign="top" style="padding:0 12px 16px 0">
        ${label('Estado del pago')}${value(d.paymentStatus ?? 'Pagado')}
        <div style="height:16px"></div>
        ${label('N.º de entrada')}${value(ticketFolio(d.ticketCode))}
      </td>
      <td class="gf-col" width="22%" valign="top" style="padding:0 0 16px">${d.orderDate ? `${label('Fecha del pedido')}${value(shortDate(d.orderDate))}` : ''}</td>
    </tr></table>
  </td></tr>

  <tr><td style="padding:0 24px"><div style="border-top:2px dotted #9a9a9a;height:0;line-height:0;font-size:0">&nbsp;</div></td></tr>

  <tr><td style="padding:20px 24px 8px;color:${INK};font-size:15px;line-height:1.6">
    <p style="margin:0 0 18px">Esta es tu entrada del evento. Los titulares de las entradas deben presentarlas al ingresar. Puedes imprimir tu entrada o presentar esta versión digital. También la encuentras en la app, en <a href="${site}/app/mis-eventos" style="color:${INK};font-weight:bold">Mis eventos</a>. Puedes encontrar todos los detalles sobre este evento en nuestra página web: <a href="${e(CONTACTO.web)}" style="color:${INK}">www.eventosgrupofenix.com</a></p>
    <p style="margin:0 0 18px">Si tienes alguna pregunta o problema, contacta al anfitrión del evento por WhatsApp: ${e(CONTACTO.whatsapp)}. Si no puedes asistir, por favor ponte en contacto. Por políticas de la empresa no hay reembolsos.</p>
    <p style="margin:0">¡Esperamos verte pronto en el evento!</p>
  </td></tr>

  <tr><td align="center" style="padding:32px 24px 28px">
    <img src="${logo}" width="56" alt="Grupo Fénix" style="display:block;margin:0 auto 6px">
    <div style="color:${INK};font-size:13px;font-weight:bold;letter-spacing:1px">GRUPO FÉNIX</div>
    <div style="color:${MUTED};font-size:12px;margin-top:2px">Aprender para dejar huella</div>
  </td></tr>

</table>
</td></tr></table>
</body></html>`
}
