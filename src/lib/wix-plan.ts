import { chromium } from 'playwright-core'
import { wixEventUrl } from './wix-event.ts'

export async function readWixPlan(value: string) {
  const url = wixEventUrl(value)
  if (!url) throw Error('URL inválida')
  const runtime = process.platform === 'linux' ? (await import('@sparticuz/chromium')).default : null
  const browser = await chromium.launch(runtime ? {
    args: runtime.args,
    executablePath: await runtime.executablePath(),
    headless: true,
  } : { channel: process.env.WIX_NAVEGADOR || (process.platform === 'win32' ? 'msedge' : 'chrome'), headless:true })
  try {
    const page = await browser.newPage({ serviceWorkers:'block', acceptDownloads:false })
    await page.route('**/*', route => {
      const request = route.request()
      const target = new URL(request.url())
      const permitted = target.protocol === 'https:' && !target.port &&
        /(^|\.)(eventosgrupofenix\.com|wixstatic\.com|wix\.com|parastorage\.com|wixsite\.com|wixapps\.net|wixmp\.com)$/.test(target.hostname)
      if (!permitted || ['image','media','font'].includes(request.resourceType())) return route.abort()
      if (request.isNavigationRequest() && request.frame() === page.mainFrame() && !wixEventUrl(target.href)) return route.abort()
      return route.continue()
    })
    const tickets = page.waitForResponse(response => {
      const target = new URL(response.url())
      return response.ok() && target.origin === 'https://www.eventosgrupofenix.com' &&
        target.pathname.endsWith('/available-formatted-tickets')
    },{timeout:42000}).then(r=>r.json()).catch(()=>null)
    const summary = page.waitForResponse(response => {
      const target = new URL(response.url())
      return response.ok() && target.origin === 'https://www.eventosgrupofenix.com' &&
        target.pathname.startsWith('/_api/seating-reservations/v1/reservations/seating-reservation-summary/')
    }, {timeout:42000}).then(r=>r.json()).catch(()=>null)
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:19000})
    const button = page.locator('#tickets-picker button[data-hook="reserve-tickets-button"]')
    // El botón se ve antes de que Wix termine de registrar sus eventos.
    for (let i=0;i<7;i++) {
      const result = await Promise.race([summary,page.waitForTimeout(i ? 3900 : 3400)])
      if (result === null) break
      if (result?.plan?.sections?.length && Array.isArray(result.plan.categories)) {
        const definitions = await Promise.race([tickets,page.waitForTimeout(4500)])
        if (!Array.isArray(definitions) || !Array.isArray(result.places)) throw Error('Faltan precios u ocupación')
        const prices: Record<string,number|null> = {}
        for (const category of result.plan.categories) {
          const ticket = definitions.find(t =>
            'wix.events.v1.event:' + t.eventId === result.plan.externalId &&
            'wix.events.v1.ticket_definition:' + t.id === category.externalId)
          const price = ticket?.pricing?.fixedPrice
          const amount = Number(price?.amount)
          prices['wix-' + category.id] = price?.currency === 'MXN' && Number.isFinite(amount) && amount >= 10 ? amount : null
        }
        return {sourceUrl:url,plan:result.plan, places:result.places, prices, importedAt:new Date().toISOString()}
      }
      if (await button.isVisible() && !await page.locator('[role="dialog"]').count() &&
        /^seleccionar entradas$/i.test((await button.innerText()).trim())) {
        await button.click({timeout:1300}).catch(()=>{})
      }
    }
    throw Error('Sin plano')
  } finally {
    await browser.close()
  }
}
