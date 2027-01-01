import type { APIRoute } from 'astro'
import { requireRole, json } from '../../../lib/admin-auth'
import { getStripe, getTestStripe, checkoutTest } from '../../../lib/stripe-server'
import { getCourse, getEvent, listTickets, type EventTicket } from '../../../lib/catalog'
import { isEventPast } from '../../../utils/format'

export const prerender = false

// Límite de intentos por persona: frena scripts que crearían cientos de sesiones y órdenes.
const MAX_INTENTOS = 5
const VENTANA_MIN = 10
// Las sesiones de Stripe Checkout duran 24 h; se buscan abiertas dentro de ese plazo, con margen.
const REUSO_HORAS = 23

// Crea la sesión de Stripe Checkout. El precio siempre sale del servidor, nunca del navegador.
// Los métodos de pago (tarjeta, OXXO, meses sin intereses) se activan en el panel de Stripe.
export const POST: APIRoute = async ({ request, locals, url }) => {
  const auth = await requireRole(request, locals, ['student', 'instructor', 'admin'])
  if (!auth.ok) return auth.response

  const body = (await request.json().catch(() => null)) as { event_id?: unknown; course_id?: unknown; ticket_id?: unknown; seat_id?: unknown } | null
  const seatId = typeof body?.seat_id === 'string' ? body.seat_id.toLowerCase() : undefined
  if (body?.seat_id !== undefined && (!seatId || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(seatId))) {
    return json({ error: 'Selecciona un asiento válido.' }, 400)
  }
  const event = typeof body?.event_id === 'string' ? await getEvent(body.event_id) : null
  const course = !event && typeof body?.course_id === 'string' ? await getCourse(body.course_id) : null
  const item = event ?? course
  if (!item) return json({ error: 'No encontramos lo que quieres comprar.' }, 404)
  if (event && isEventPast(event.date_end)) return json({ error: 'Este evento ya finalizó.' }, 409)
  if (event?.seatjs_enabled) return json({ error: 'Selecciona tus lugares en el plano del evento.' }, 409)
  if (event?.wix_event_url) return json({ error: 'Compra la entrada desde la ficha del evento en Wix.' }, 409)
  if (course && course.price == null) return json({ error: 'El precio del curso está por confirmar.' }, 409)
  const test = checkoutTest()
  const stripe = test ? getTestStripe() : getStripe()
  if (!stripe) return json({ error: 'El pago en línea todavía no está disponible.' }, 503)

  // El precio sale de la entrada elegida, siempre leída en el servidor.
  let tickets: EventTicket[]
  try {
    tickets = event ? await listTickets(event.id, true) : []
  } catch {
    return json({ error: 'No se pudo consultar la disponibilidad de entradas.' }, 503)
  }
  const ticket = tickets.find((option) => option.id === body?.ticket_id)
  if (seatId && !ticket) return json({ error: 'Selecciona una entrada para ese asiento.' }, 400)
  if (tickets.length > 0 && !ticket) return json({ error: 'Elige un tipo de entrada.' }, 409)
  if (ticket?.sold_out) return json({ error: 'Esta entrada está agotada.' }, 409)
  const price = ticket?.price ?? item.price
  if (price == null || !(price > 0)) return json({ error: 'Esta inscripción no se paga en línea. Escríbenos para inscribirte.' }, 409)

  const column = event ? 'event_id' : 'course_id'
  const { data: enrolled, error: enrolledError } = await auth.db
    .from('enrollments')
    .select('id')
    .eq('user_id', auth.userId)
    .eq(column, item.id)
    .in('status', ['activo', 'completado'])
    .limit(1)
  if (enrolledError) return json({ error: 'No se pudo verificar tu inscripción.' }, 500)
  if (enrolled && enrolled.length > 0) return json({ error: 'Ya estás inscrito.' }, 409)

  // Sandbox aislado: ni órdenes, ni apartados de cupo, ni inscripciones en la base real.
  if (test) {
    if (seatId) return json({error:'Para probar butacas numeradas usa Plano de asientos.'},409)
    const amount=Math.round(price*100)
    if (!Number.isSafeInteger(amount) || amount<1000) return json({error:'El precio mínimo de prueba es $10 MXN.'},400)
    const itemRef=ticket?.id ?? item.id
    try {
      const session=await stripe.checkout.sessions.create({
        mode:'payment',locale:'es-419',allowed_payment_method_types:['card'],
        client_reference_id:auth.userId,
        metadata:{sandbox:'fenix', [column]:item.id, ticket_id:ticket?.id ?? '', event_title:item.title.slice(0,450)},
        line_items:[{quantity:1,price_data:{currency:'mxn',unit_amount:amount,
          product_data:{name:('Prueba · '+[item.title,ticket?.name].filter(Boolean).join(' · ')).slice(0,200)}}}],
        success_url:url.origin+'/app/checkout/exito?session_id={CHECKOUT_SESSION_ID}',
        cancel_url:url.origin+(event?'/app/checkout/'+item.id+(ticket?'?entrada='+ticket.id:''):'/app/checkout/curso/'+item.id)
      },{idempotencyKey:['demo',auth.userId,column,itemRef,amount,Math.floor(Date.now()/60000)].join(':')})
      if (!session.url || session.livemode || !session.id.startsWith('cs_test_')) throw Error('Modo incorrecto')
      return json({url:session.url,test:true})
    } catch {
      return json({error:'No se pudo abrir Stripe de prueba. Revisa la clave de prueba y la conexión.'},502)
    }
  }

  // Doble clic, dos pestañas o volver atrás: si ya hay un pago abierto de lo mismo, se reusa
  // en lugar de abrir otro. Así no puede pagar dos veces lo mismo por accidente.
  const reusoDesde = new Date(Date.now() - REUSO_HORAS * 3600_000).toISOString()
  const { data: abiertas } = await auth.db
    .from('orders')
    .select('stripe_session_id, amount, metadata')
    .eq('user_id', auth.userId)
    .eq('status', 'pendiente')
    .contains('metadata', { [column]: item.id })
    .gte('created_at', reusoDesde)
    .order('created_at', { ascending: false })
    .limit(5)
  for (const orden of (abiertas ?? []) as { stripe_session_id: string | null; amount: number; metadata: Record<string, unknown> | null }[]) {
    const mismaEntrada = (orden.metadata?.ticket_id ?? null) === (ticket?.id ?? null)
    if (!orden.stripe_session_id || !mismaEntrada || (orden.metadata?.seat_id ?? undefined) !== seatId || Number(orden.amount) !== price) continue
    try {
      const abierta = await stripe.checkout.sessions.retrieve(orden.stripe_session_id)
      if (abierta.status === 'open' && abierta.url) return json({ url: abierta.url })
    } catch {
      // Si Stripe no la encuentra, se sigue y se crea una nueva.
    }
  }

  const limiteDesde = new Date(Date.now() - VENTANA_MIN * 60_000).toISOString()
  const { count: recientes, error: countError } = await auth.db
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.userId)
    .gte('created_at', limiteDesde)
  if (countError) return json({ error: 'No se pudo iniciar el pago. Intenta de nuevo.' }, 500)
  if ((recientes ?? 0) >= MAX_INTENTOS) {
    return json({ error: 'Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a intentarlo.' }, 429)
  }

  // event_title se conserva porque los comprobantes ya lo leen, también en compras de cursos.
  const metadata = { [column]: item.id, event_title: item.title, user_id: auth.userId, ...(ticket ? { ticket_id: ticket.id, ticket_name: ticket.name, ticket_kind: ticket.kind } : {}), ...(seatId ? { seat_id: seatId } : {}) }
  const back = event ? `/app/checkout/${item.id}${ticket ? `?entrada=${ticket.id}` : ''}` : `/app/checkout/curso/${item.id}`

  let reservedOrderId: string | undefined
  let seatLabel: string | undefined
  if (event && ticket) {
    if (!auth.hasServiceRole) return json({ error: 'La venta de entradas todavía no está disponible.' }, 503)
    const { data, error } = await auth.db.rpc('reserve_event_ticket', {
      p_event: event.id,
      p_ticket: ticket.id,
      p_user: auth.userId,
      p_price: price,
      p_metadata: metadata,
    })
    if (error) {
      console.error('[checkout] No se pudo verificar el cupo', error.code)
      return json({ error: 'No se pudo verificar el cupo de esta entrada.' }, 503)
    }
    if (data?.status === 'agotada') return json({ error: 'Esta entrada está agotada.' }, 409)
    if (data?.status === 'elige_asiento') return json({ error: 'Elige un asiento para continuar.' }, 409)
    if (data?.status === 'asiento_ocupado') return json({ error: 'Ese asiento ya no está disponible. Elige otro.' }, 409)
    if (data?.status === 'cambio') return json({ error: 'La entrada cambió. Actualiza la página e intenta de nuevo.' }, 409)
    if (data?.status === 'pendiente') return json({ error: 'Ya tienes un pago pendiente para este congreso.' }, 409)
    if (data?.status === 'reservada' && typeof data.order_id === 'string') {
      reservedOrderId = data.order_id
      if (typeof data.seat_label === 'string') seatLabel = data.seat_label
    }
    else if (data?.status !== 'sin_cupo') return json({ error: 'No se pudo verificar el cupo de esta entrada.' }, 503)
  }

  const cancelReservation = () => auth.db.from('orders').update({ status: 'cancelado' })
    .eq('id', reservedOrderId).eq('status', 'pendiente').is('stripe_session_id', null)

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      locale: 'es-419',
      allow_promotion_codes: true,
      ...(reservedOrderId ? {
        payment_method_types: ['card'],
        expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      } : {}),
      client_reference_id: auth.userId,
      customer_email: auth.email || undefined,
      metadata: reservedOrderId ? { ...metadata, capacity_order_id: reservedOrderId, ...(seatLabel ? { seat_label: seatLabel } : {}) } : metadata,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: 'mxn',
          unit_amount: Math.round(price * 100),
          product_data: { name: [item.title, ticket?.name, seatLabel].filter(Boolean).join(' · ') },
        },
      }],
      success_url: `${url.origin}/app/checkout/exito?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${url.origin}/app/checkout/error?volver=${encodeURIComponent(back)}`,
    }, {
      // Llave de idempotencia: dos peticiones iguales en el mismo minuto reciben la misma sesión
      // de Stripe en lugar de crear dos (cubre el doble clic que llegue al mismo tiempo).
      idempotencyKey: reservedOrderId ?? ['checkout', auth.userId, column, item.id, ticket?.id ?? 'sin-entrada', Math.round(price * 100), Math.floor(Date.now() / 60_000)].join(':'),
    })

    if (reservedOrderId) {
      const { data, error } = await auth.db.from('orders').update({ stripe_session_id: session.id })
        .eq('id', reservedOrderId).eq('status', 'pendiente').is('stripe_session_id', null)
        .select('id').maybeSingle()
      if (error || !data || !session.url) {
        await stripe.checkout.sessions.expire(session.id).catch(() => {})
        await cancelReservation()
        return json({ error: 'No se pudo abrir el pago de esta entrada.' }, 500)
      }
      return json({ url: session.url })
    }

    const { error } = await auth.db.from('orders').insert({
      user_id: auth.userId,
      amount: price,
      currency: 'mxn',
      status: 'pendiente',
      stripe_session_id: session.id,
      metadata,
    })
    // 23505 = la orden de esta sesión ya existe: la creó la otra mitad del doble clic. Es la misma sesión.
    if (error?.code === '23505') return json({ url: session.url })
    if (error) {
      // Sin orden no se debe cobrar: el pago quedaría sin registro.
      await stripe.checkout.sessions.expire(session.id).catch(() => {})
      return json({ error: 'No se pudo registrar tu orden. No se realizó ningún cargo.' }, 500)
    }

    return json({ url: session.url })
  } catch (err) {
    if (reservedOrderId) await cancelReservation()
    console.error('[checkout] Error de Stripe', err)
    return json({ error: 'No se pudo iniciar el pago. Intenta de nuevo.' }, 502)
  }
}
