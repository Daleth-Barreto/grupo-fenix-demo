// Capgo ejecuta este código en la página de Wix antes de mostrar la ventana.
(async () => {
  if (location.origin !== 'https://www.eventosgrupofenix.com' ||
      !/^\/event-details\/[a-z0-9-]+\/?$/i.test(location.pathname)) return

  const start = location.href
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
  for (let attempt = 0; attempt < 18 && location.href === start; attempt++) {
    await pause(200)
    if (location.href !== start || document.querySelector('[role="dialog"]')) return
    const button = document.querySelector('#tickets-picker button[data-hook="reserve-tickets-button"]')
    if (!button || button.disabled || !button.getClientRects().length) continue
    button.scrollIntoView({ block: 'center', inline: 'center' })
    if (/^seleccionar entradas$/i.test(button.textContent.trim())) button.click()
    return
  }
})()
