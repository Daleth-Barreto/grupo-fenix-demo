import { randomUUID } from 'node:crypto'

export function createCheckout({ expandChart, validateChart }, stripe, origin) {
  // Inventario efímero por congreso. Un reinicio crea una nueva prueba.
  const orders = new Map()
  const busy = new Set()
  return async function checkout(input) {
    const inventory = input.event + ':' + (input.inventory ?? 'original')
    if (busy.has(inventory)) return { error: 'Inventario ocupado. Vuelve a intentarlo.' }
    busy.add(inventory)
    try {
      return await processOrder(input, inventory)
    } finally {
      busy.delete(inventory)
    }
  }
  async function processOrder({ event, chart, prices, seats, areas, session, cancel, simulate }, inventory) {
    if (!/^[a-zA-Z0-9-]{1,64}$/.test(event)) throw Error()
    const list = orders.get(inventory) ?? []
    orders.set(inventory, list)
    const status = Object.create(null)
    let receipt
    for (const order of list) {
      if (order.state === 'open') {
        let payment = await stripe.checkout.sessions.retrieve(order.id)
        if (cancel && order.id === session && payment.status === 'open') {
          payment = await stripe.checkout.sessions.expire(order.id)
        }
        if (payment.status === 'expired') order.state = 'expired'
        if (!payment.livemode && payment.payment_status === 'paid' && payment.amount_total === order.total) order.state = 'paid'
      }
      if (order.id === session) receipt = order
      if (order.state === 'expired') continue
      for (const id of order.seats) status[id] = order.state === 'paid' ? 'booked' : 'held'
      for (const [label, count] of Object.entries(order.areas)) status[label] = (status[label] ?? 0) + count
    }
    if (!seats) return { status, receipt, enabled: Boolean(stripe) }
    if (!stripe && !simulate) return { error: 'Configura STRIPE_TEST_SECRET_KEY en .env para habilitar el pago de prueba.' }
    if (validateChart(chart).length || new Set(seats).size !== seats.length) throw Error()
    const expanded = expandChart(chart)
    const lines = []
    let total = 0
    function add(item, label, quantity) {
      const amount = Math.round(Number(prices[item.category ?? 'general']) * 100)
      if (!Number.isSafeInteger(amount) || amount < 1000 || amount > 10000000) throw Error()
      total += quantity * amount
      lines.push({ quantity, price_data: { currency: 'mxn', unit_amount: amount,
        product_data: { name: 'Prueba Fénix · ' + label } } })
    }
    for (const id of seats) {
      const seat = expanded.byId.get(id)
      if (!seat || status[id]) throw Error()
      add(seat, id, 1)
    }
    let count = seats.length
    for (const [label, qty] of Object.entries(areas)) {
      const area = expanded.areas.find(item => item.label === label)
      if (!area || !Number.isInteger(qty) || qty < 1 || qty + (status[label] ?? 0) > area.capacity) throw Error()
      count += qty
      add(area, label, qty)
    }
    if (!count || count > 8) throw Error()
    const back = origin + '/?event=' + event + '&session={CHECKOUT_SESSION_ID}'
    if (!stripe) {
      const id = 'local-' + randomUUID()
      list.push({ id, seats, areas, total, state: 'paid' })
      return { url: back.replace('{CHECKOUT_SESSION_ID}', id) }
    }
    const payment = await stripe.checkout.sessions.create({
        mode: 'payment', locale: 'es-419', payment_method_types: ['card'],
        metadata: { sandbox: 'seatjs', event },
        line_items: lines, expires_at: Math.floor(Date.now() / 1000) + 1860,
        success_url: back, cancel_url: back + '&cancel=1',
    }, { idempotencyKey: randomUUID() })
    list.push({ id: payment.id, seats, areas, total, state: 'open' })
    return { url: payment.url }
  }
}
