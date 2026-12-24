import { Designer } from '@seatjs/designer'
import { SeatMap, expandChart, validateChart } from '@seatjs/core'
import { designer, buyer } from './spanish.js'
import { fromWix, wixSnapshot } from './wix.mjs'

const params = new URLSearchParams(location.search)
const cloud = window.fenixSeatJS
const event = cloud?.id || params.get('event') || 'nuevo'
const key = 'fenix:seatjs:' + event
const get = id => document.getElementById(id)
const notice = message => { get('notice').textContent = message }
const data = cloud ? {prices:{}, blocked:[]} : JSON.parse(localStorage.getItem(key) || '{"prices":{},"blocked":[]}')
let revision = 0
let dirty = false
const mount = get('map')
let widget
let version = 0
let paying = false

function updatePreview() {
  if (!cloud?.admin) return
  get('sell').hidden = get('office').hidden = dirty || !revision || !data.chart?.objects?.length
}

function save() {
  if (cloud) {
    dirty = true
    updatePreview()
    get('cloud').textContent = 'Guardar cambios'
    return
  }
  try {
    localStorage.setItem(key, JSON.stringify(data))
  } catch {
    notice('Se agotó el espacio del navegador. Descarga tu diseño antes de salir.')
  }
}

function prices() {
  const bar = get('prices')
  bar.replaceChildren()
  if (data.wix) {
    const message = document.createElement('p')
    const date = data.wix.importedAt ? new Date(data.wix.importedAt).toLocaleString('es-MX') : 'archivo'
    message.textContent = 'No disponibles en Wix · ' + data.wix.occupied.length + ' · ' + date +
      '. Es una captura. Vuelve a importar para actualizar. Las zonas sin precio quedan fuera de venta.'
    bar.append(message)
  }
  const categories = new Map([['general', 'Precio base']])
  for (const category of data.chart?.categories ?? []) categories.set(category.key, category.label)
  for (const [id, label] of categories) {
    const field = document.createElement('label')
    field.textContent = label + ' · MXN'
    const input = document.createElement('input')
    input.type = 'number'
    input.min = '10'
    input.max = '100000'
    input.step = '0.01'
    if (data.prices[id] === undefined) data.prices[id] = 750
    input.placeholder = 'Sin precio'
    input.value = data.prices[id] ?? ''
    input.onchange = () => {
      if (!input.value || !input.reportValidity()) {
        input.value = data.prices[id] ?? ''
        return
      }
      data.prices[id] = input.valueAsNumber
      save()
    }
    field.append(input)
    bar.append(field)
  }
}

async function request(body) {
  if (cloud) return cloud.api({ ...body, revision })
  const response = await fetch('/checkout', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, inventory: data.inventory, ...body }),
  })
  const result = await response.json()
  if (!response.ok || result.error) throw Error(result.error || 'No se pudo comprobar el pago.')
  return result
}

function change(mode) {
  version++
  get('tools').hidden = mode !== 'edit'
  widget?.destroy()
  mount.replaceChildren()
  get('prices').replaceChildren()
  for (const id of ['edit', 'sell', 'office']) get(id).setAttribute('aria-pressed', String(mode === id))
}

function edit() {
  change('edit')
  notice(data.chart?.name ? data.chart.name + ' · Revisa los precios de prueba en MXN.' : cloud ? 'Pega el enlace de Wix o diseña el auditorio desde cero.' : 'Diseña el recinto y ajusta los precios. Guardado automático en este navegador.')
  prices()
  widget = new Designer(mount, {
    chart: data.chart, strings: designer, colorScheme: 'light',
    onChange(chart) {
      data.chart = chart
      get('export').disabled = false
      prices()
      save()
    },
  })
  get('export').disabled = !data.chart
  if (!data.chart?.objects.length) {
    // El diseñador abre su galería al montar un recinto vacío.
    const blank = [...mount.querySelectorAll('.sjd-template')].find(tile =>
      tile.querySelector('strong')?.textContent === designer.blank)
    blank?.click()
  }
}

async function pay({ selected, areas = {} }, simulate) {
  if (paying) return
  if (cloud && dirty) return notice('Guarda los cambios antes de probar el pago.')
  if (cloud && simulate) return notice('El pago de prueba no está configurado.')
  paying = true
  notice(simulate ? 'Simulando compra…' : 'Abriendo pago de prueba…')
  try {
    const seats = selected.map(seat => seat.id)
    const result = await request(cloud ? { seats, areas } : { chart: data.chart, prices: data.prices, seats, areas, simulate })
    location.assign(result.url)
  } catch (error) {
    notice(error.message)
    paying = false
  }
}

async function show(mode) {
  const office = mode === 'office'
  if (!data.chart) return notice('Elige una plantilla o dibuja el recinto primero.')
  const errors = validateChart(data.chart)
  if (errors.length) return notice('Corrige el diseño antes de continuar. ' + errors[0].message)
  const { seats, areas } = expandChart(data.chart)
  if (!seats.length && !areas.length) return notice('Agrega asientos o una zona general.')
  change(mode)
  const current = version
  notice('Consultando lugares…')
  const result = await request({ session: params.get('session'), cancel: params.has('cancel') })
  if (cloud && revision !== result.revision) throw Error('El plano cambió. Recarga para ver los nuevos lugares.')
  if (version !== current) return
  const { status, receipt } = result
  const pricing = Object.create(null)
  const unavailable = new Set(data.wix?.occupied ?? [])
  for (const item of [...seats, ...areas]) {
    const id = item.id ?? item.label
    const price = data.prices[item.category ?? 'general']
    if (price === null) unavailable.add(id)
    if (unavailable.has(id)) {
      if (item.capacity) status[id] = 0
      else status[id] ??= 'notForSale'
      continue
    }
    pricing[id] = { price }
    if (item.capacity) status[id] = Math.max(0, item.capacity - (status[id] || 0))
  }
  for (const id of data.blocked) status[id] ??= 'notForSale'
  widget = new SeatMap(mount, {
    chart: data.chart, status, pricing, maxSelected: 8, mode: office ? 'admin' : 'buyer',
    currency: 'MXN', locale: 'es-MX', strings: buyer, legend: true, minimap: true,
    colorScheme: 'light', cart: !office && { submitLabel: result.enabled || cloud ? 'Pagar · Prueba' : 'Simular compra' },
  })
  if (office) {
    notice('Toca un asiento para bloquearlo o liberarlo en esta prueba.')
    widget.on('click', ({ seat }) => {
      if (unavailable.has(seat.id)) return notice('Lugar no disponible en Wix o zona sin precio.')
      if (['held', 'booked'].includes(status[seat.id])) return
      const blocked = new Set(data.blocked)
      if (!blocked.delete(seat.id)) blocked.add(seat.id)
      data.blocked = [...blocked]
      save()
      openMap('office')
    })
    return
  }
  widget.on('submit', selection => pay(selection, !result.enabled))
  notice(result.enabled ? 'Elige hasta 8 lugares. Pago de prueba en MXN.' : cloud ? 'El pago de prueba no está configurado.' : 'Simulación local · Elige hasta 8 lugares.')
  if (cloud && !cloud.admin && !receipt) {
    const pendingKey = 'fenix:pending:' + event
    try {
      const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null')
      sessionStorage.removeItem(pendingKey)
      if (pending && pending.revision === revision && Date.now() - pending.at < 600000) {
        widget.select(pending.seats.filter(id => !status[id]))
        for (const [label, qty] of Object.entries(pending.areas || {})) widget.selectArea(label, qty)
        notice('Revisa los lugares disponibles en tu carrito antes de pagar.')
      } else if (pending) notice('La selección venció o cambió el plano. Vuelve a elegir tus lugares.')
    } catch { /* Permitir seleccionar manualmente si el navegador restringe el almacenamiento. */ }
  }
  if (receipt) {
    const labels = [...receipt.seats, ...Object.entries(receipt.areas).map(([name, qty]) => name + ' × ' + qty)]
    const state = { paid: 'Pago de prueba confirmado', expired: 'Reserva liberada', open: 'Pago pendiente' }
    const message = receipt.id.startsWith('local-') ? 'Compra simulada' : state[receipt.state]
    notice(message + ' · ' + labels.join(', ') + ' · $' + (receipt.total / 100).toFixed(2) + ' MXN')
    if (cloud && receipt.state === 'paid') {
      const link = document.createElement('a')
      link.href = '/app/mis-boletos'
      link.textContent = 'Ver mis boletos y QR →'
      link.style.cssText = 'display:block;padding:12px;background:#ffad45;color:#142345;border-radius:12px;font-weight:bold;margin:8px;text-align:center'
      get('notice').after(link)
    }
    history.replaceState(null, '', cloud ? location.pathname : '/?event=' + encodeURIComponent(event))
    params.delete('session')
    params.delete('cancel')
  }
}

function openMap(mode) {
  show(mode).catch(error => notice(error.message))
}
get('edit').onclick = edit
get('sell').onclick = () => openMap('sell')
get('office').onclick = () => openMap('office')
get('export').onclick = () => {
  if (!data.chart) return notice('Primero crea un diseño.')
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }))
  link.download = 'fenix-' + event + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}
function replaceDesign(input) {
  const chart = input.plan ? fromWix(input) : input.chart ?? input
  if (chart && validateChart(chart).length) throw Error('El plano es incompatible con el diseñador.')
  const wix = input.plan && input.places ? wixSnapshot(input.places,expandChart(chart).seats,input.importedAt) : input.wix
  if (data.chart && !confirm('¿Reemplazar el diseño actual y sus precios? Descarga una copia antes de continuar si quieres conservarlo.')) return
  data.chart = chart
  data.wix = wix
  data.inventory = crypto.randomUUID()
  data.prices = input.prices ?? {}
  data.blocked = Array.isArray(input.blocked) ? input.blocked : []
  edit()
  save()
  return true
}
get('blank').onclick = () => replaceDesign({ chart: { version: 1, objects: [] } })
if (!cloud) get('puebla').onclick = async () => {
  try {
    const response = await fetch('/puebla.json')
    replaceDesign(await response.json())
  } catch {
    notice('No se pudo abrir el plano de Puebla.')
  }
}
get('import').onchange = async e => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  try {
    replaceDesign(JSON.parse(await file.text()))
  } catch (error) {
    notice(error.constructor === Error ? error.message : 'Revisa el archivo JSON del plano.')
  }
}
async function initCloud() {
  get('tools').hidden = true
  notice('Cargando plano…')
  const initial = await request({})
  revision = initial.revision
  Object.assign(data, initial.design)
  if (!cloud.admin) {
    if (!data.chart) return notice('El administrador aún no ha guardado el plano.')
    return openMap('sell')
  }
  const input = document.createElement('input')
  input.type = 'url'
  input.id = 'source'
  input.placeholder = 'Enlace público de Wix'
  input.setAttribute('aria-label', input.placeholder)
  const load = document.createElement('button')
  load.textContent = 'Importar plano de Wix'
  const download = document.createElement('button')
  download.hidden = true
  download.textContent = 'Descargar JSON de Wix'
  input.oninput = () => { download.hidden = true }
  load.onclick = async () => {
    input.disabled = load.disabled = true
    download.hidden = true
    load.textContent = 'Leyendo Wix…'
    notice('Abriendo el evento y buscando el mapa de asientos…')
    try {
      const result = await cloud.importWix(input.value)
      download.onclick = () => {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(new Blob([JSON.stringify(result)], {type:'application/json'}))
        link.download = 'plano-wix-' + event + '.json'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),30000)
      }
      download.hidden = false
      if (!replaceDesign(result)) return notice('Conservaste el diseño anterior. Puedes descargar el JSON de Wix.')
      const missing = data.chart.categories.filter(c=>data.prices[c.key] == null).map(c=>c.label)
      notice(result.plan.title + ' · ' + expandChart(data.chart).seats.length + ' asientos. ' +
        (missing.length ? 'Sin precio en Wix · ' + missing.join(', ') + '. ' : '') + 'Revisa las tarifas y guarda el plano.')
    } catch (error) {
      notice(error.message)
    } finally {
      input.disabled = load.disabled = false
      load.textContent = 'Importar plano de Wix'
    }
  }
  get('tools').prepend(input,load,download)
  get('puebla').hidden = true
  get('cloud').onclick = async () => {
    if (!data.chart) return notice('Agrega un plano primero.')
    const snapshot = JSON.stringify(data)
    get('cloud').disabled = true
    try {
      const result = await request({action:'save', design:data})
      revision = result.revision
      dirty = JSON.stringify(data) !== snapshot
      updatePreview()
      get('cloud').textContent = dirty ? 'Guardar cambios' : 'Guardado'
      notice(dirty ? 'Quedan cambios por guardar.' : 'Plano guardado.')
    } catch (error) {
      notice(error.message)
    } finally { get('cloud').disabled = false }
  }
  window.addEventListener('beforeunload', event => {
    if (dirty) { event.preventDefault(); event.returnValue = true }
  })
  edit()
  updatePreview()
  const source = new URLSearchParams(location.hash.slice(1)).get('importar')
  if (source) {
    history.replaceState(null,'',location.pathname + location.search)
    input.value = source
    load.click()
  }
}
if (cloud) initCloud().catch(error=>notice(error.message))
else if (data.chart && (params.has('session') || params.get('view') === 'buyer')) openMap('sell')
else edit()
