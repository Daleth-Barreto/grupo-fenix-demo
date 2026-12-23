import { compile, core, root, vendor } from './compile.mjs'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { loadEnv } from 'vite'
import Stripe from 'stripe'
import { createCheckout } from './stripe.mjs'

const js = await compile(resolve(root, 'main.js'), false)
const serverCode = await compile(core, true)
const sdk = await import('data:text/javascript;base64,' + Buffer.from(serverCode).toString('base64'))
const origin = 'http://127.0.0.1:4317'
const key = loadEnv('development', process.cwd(), 'STRIPE_').STRIPE_TEST_SECRET_KEY
const stripe = key?.startsWith('sk_test_') ? new Stripe(key) : null
const checkout = createCheckout(sdk, stripe, origin)
const files = new Map([
  ['/', ['text/html', readFileSync(resolve(root, 'index.html'))]],
  ['/main.js', ['text/javascript', js]],
  ['/puebla.json', ['application/json', readFileSync(resolve(root, '../../public/planos/puebla.json'))]],
  ['/license', ['text/plain', readFileSync(resolve(vendor, 'LICENSE'))]],
])

createServer(async (request, response) => {
  const send = (status, body, type = 'application/json') => {
    response.writeHead(status, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' })
    response.end(body)
  }
  if (request.headers.host !== '127.0.0.1:4317') return send(403)
  const path = request.url.split('?')[0]
  const file = files.get(path)
  if (file && request.method === 'GET') return send(200, file[1], file[0])
  if (request.method !== 'POST' || path !== '/checkout' || request.headers.origin !== origin) return send(403)
  try {
    const chunks = []
    let size = 0
    for await (const chunk of request) {
      size += chunk.length
      if (size > 5000000) return send(413)
      chunks.push(chunk)
    }
    const result = await checkout(JSON.parse(Buffer.concat(chunks).toString()))
    send(200, JSON.stringify(result))
  } catch {
    send(400, JSON.stringify({ error: 'Revisa el mapa, los precios o la conexión con Stripe de prueba.' }))
  }
}).listen(4317, '127.0.0.1', () => console.log('SeatJS disponible en ' + origin))
