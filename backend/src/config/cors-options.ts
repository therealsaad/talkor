import { isIP } from 'node:net'

/**
 * CORS settings for the browser app. The app and the API live on different origins and every lesson request
 * carries an Authorization header, so the browser first sends a permission check (an OPTIONS "preflight").
 * Without Access-Control-Max-Age a browser remembers that answer for only a few seconds, so nearly every
 * request paid an extra network round trip, which is what hurts most on a slow connection. Letting the browser
 * remember it for a day (browsers cap this at their own limit) removes that trip from repeat requests.
 */
export const PREFLIGHT_MAX_AGE_SECONDS = 86400

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/, '')
  if (normalized === 'localhost' || normalized.endsWith('.localhost') || normalized === 'localhost.localdomain') {
    return true
  }

  const address = normalized.startsWith('[') && normalized.endsWith(']')
    ? normalized.slice(1, -1)
    : normalized
  if (isIP(address) === 4) {
    return address === '0.0.0.0' || address.split('.')[0] === '127'
  }
  if (isIP(address) === 6) {
    const ipv6 = address.toLowerCase()
    if (ipv6 === '::' || ipv6 === '::1') return true

    const mappedDotted = ipv6.match(/^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/)
    if (mappedDotted) return mappedDotted[1].split('.')[0] === '127'

    const mappedHex = ipv6.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
    if (mappedHex) return (Number.parseInt(mappedHex[1], 16) >> 8) === 127
  }
  return false
}

function parseOrigin(value: string, isProd: boolean, variableName: string): string {
  let url: URL
  try {
    if (!/^https?:\/\//i.test(value)) throw new Error()
    url = new URL(value)
  } catch {
    throw new Error(`Invalid ${variableName}: expected an HTTP(S) origin`)
  }

  const pathMatch = value.match(/^https?:\/\/[^/?#]*(\/[^?#]*)?/i)
  const configuredPath = pathMatch?.[1] ?? ''
  const authorityEnd = value.indexOf('://') + 3
  if (
    url.hostname.includes('*')
    || url.username
    || url.password
    || (configuredPath !== '' && configuredPath !== '/')
    || (url.pathname !== '/' && url.pathname !== '')
    || url.search
    || url.hash
    || /[?#]/.test(value.slice(authorityEnd))
    || url.origin === 'null'
  ) {
    throw new Error(`Invalid ${variableName}: configure an origin without credentials, path, query, or fragment`)
  }

  if (isProd && url.protocol !== 'https:') {
    throw new Error(`Invalid ${variableName}: production origins must use HTTPS`)
  }
  if (isProd && isLoopbackHostname(url.hostname)) {
    throw new Error(`Invalid ${variableName}: production origins cannot use localhost or loopback hosts`)
  }

  return url.origin
}

export function buildCorsOptions(input: { clientUrl: string; extraClientUrls?: string; isProd: boolean }) {
  const configuredExtras = input.extraClientUrls?.trim()
    ? input.extraClientUrls.split(',')
    : []
  if (configuredExtras.some((url) => !url.trim())) {
    throw new Error('Invalid CLIENT_URLS: empty origin entries are not allowed')
  }

  const extra = configuredExtras.map((url) => parseOrigin(url.trim(), input.isProd, 'CLIENT_URLS'))
  const clientUrl = parseOrigin(input.clientUrl.trim(), input.isProd, 'CLIENT_URL')
  const origins = [clientUrl, ...extra, ...(input.isProd ? [] : ['http://localhost:3000', 'http://localhost:3001'])]
  return {
    origin: Array.from(new Set(origins)),
    credentials: true,
    // Final Class 1 audio must expose its signed receipt so the browser can
    // acknowledge playback and unlock the next scene across API origins.
    exposedHeaders: ['X-KG-Feedback-Receipt', 'X-Class1-Feedback-Receipt', 'X-Lesson-Audio-Receipt', 'X-Request-Id', 'X-Voice-Provider'],
    maxAge: PREFLIGHT_MAX_AGE_SECONDS,
  }
}
