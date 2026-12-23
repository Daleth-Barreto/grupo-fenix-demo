export function wixTicketsUrl(value: unknown): string | undefined {
  const eventUrl = wixEventUrl(value)
  return eventUrl ? eventUrl + '#tickets-picker' : undefined
}

export function wixEventUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 2048) return undefined
  try {
    const url = new URL(value.trim())
    if (url.origin !== 'https://www.eventosgrupofenix.com' && url.origin !== 'https://eventosgrupofenix.com') return undefined
    if (url.username || url.password || !/^\/event-details\/[a-z0-9-]+\/?$/i.test(url.pathname)) return undefined
    url.hostname = 'www.eventosgrupofenix.com'
    url.search = ''
    url.hash = ''
    return url.href
  } catch {
    return undefined
  }
}
