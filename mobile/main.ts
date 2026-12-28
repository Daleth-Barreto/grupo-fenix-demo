import { openWix } from '../src/lib/mobile-wix'
import { wixTicketsUrl } from '../src/lib/wix-event'

const field = document.querySelector('textarea')!
const button = document.querySelector('button')!
const message = document.querySelector('p')!
const fallback = document.querySelector('a')!
fallback.dataset.external = 'true'

document.querySelector('form')!.onsubmit = async event => {
  event.preventDefault()
  if (button.disabled) return
  const url = wixTicketsUrl(field.value)
  fallback.hidden = !url
  if (!url) {
    message.textContent = 'Pega una ficha de eventosgrupofenix.com/event-details/.'
    return
  }
  fallback.href = url
  button.disabled = true
  message.textContent = 'Abriendo el congreso…'
  try {
    await openWix(url)
    message.textContent = 'Si aparece la ficha, toca «Seleccionar entradas».'
  } catch {
    message.textContent = 'No se pudo abrir el mapa integrado. Prueba en el navegador.'
  } finally {
    button.disabled = false
  }
}
