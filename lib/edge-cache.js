// Cache aan de rand van Cloudflare voor openbare leespagina's (27 dec 2026).
// Pages Functions draaien bij elk verzoek opnieuw en elke pagina doet meerdere databasequery's;
// bezoekers en zoekmachines samen verbruikten zo het gratis TiDB-quotum van een maand (site lag plat).
// - Alleen GET zonder sessiecookie (medewerkers en studenten zien altijd de nieuwste versie).
// - Een bewaarde kopie is FRESH_SECONDS vers (1 uur); daarna wordt de pagina opnieuw opgehaald.
//   Een correctie is voor bezoekers dus binnen een uur zichtbaar; ingelogde medewerkers zien hem meteen.
// - Onbekende parameters (utm_, fbclid, rommel van bots) tellen niet mee in de sleutel.
// - HEAD wordt als GET afgehandeld (zonder body), zodat een monitor dezelfde status ziet als een bezoeker.
// - Faalt dat (bijv. database onbereikbaar), dan krijgt de bezoeker de oudere kopie (tot KEEP_SECONDS oud).
import { COOKIE } from './auth.js'
import { pickLang } from './library.js'

export const FRESH_SECONDS = 3600
export const KEEP_SECONDS = 7 * 86400
const PUBLIC = /^\/(bibliotheek|boek|artikel|hadith|personen|persoon|zad|buhuth)(\/|$)|^\/api\/(books|categories|search)(\/|$)/
// Openbare JSON (json() zegt altijd no-store; voor deze adressen zonder sessie mag hij toch gedeeld worden).
const PUBLIC_API = /^\/api\/(books|categories|search)(\/|$)/
// Parameters die de openbare pagina's echt lezen; de rest valt uit de cachesleutel.
const KEEP = ['lang', 'categorie', 'q', 'boek', 'book', 'bodies', 'tekst']
const STORED = 'x-zb-stored'

export function cacheable (request) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false
  const url = new URL(request.url)
  if (!PUBLIC.test(url.pathname)) return false
  const cookie = request.headers.get('cookie') || ''
  return !new RegExp('(?:^|;\\s*)' + COOKIE + '=').test(cookie)
}

// De taal kan uit een cookie komen, dus die hoort in de sleutel.
export function cacheKey (request) {
  const url = new URL(request.url)
  const key = new URL(url.origin + url.pathname)
  for (const k of KEEP) {
    const v = url.searchParams.get(k)
    if (v != null) key.searchParams.set(k, k === 'q' ? v.trim() : v)
  }
  key.searchParams.set('__zb_lang', pickLang(request))
  key.searchParams.sort()
  return new Request(key.toString(), { method: 'GET' })
}

const forClient = (res, state, head) => {
  const out = new Response(head ? null : res.body, res)
  out.headers.delete(STORED)
  out.headers.set('cache-control', 'public, max-age=60')
  out.headers.set('x-zb-cache', state)
  return out
}

// next(): de gewone afhandeling. cache: caches.default (of een nep-cache in tests).
export async function withEdgeCache ({ request, next, cache, waitUntil, now = Date.now() }) {
  if (!cacheable(request)) return next()
  const head = request.method === 'HEAD'
  // Functions kennen alleen GET; zonder dit gaf HEAD 200 terwijl GET 500 gaf.
  const run = head ? () => next(new Request(request.url, { method: 'GET', headers: request.headers })) : () => next()
  if (!cache) {
    const res = await run()
    return head ? new Response(null, res) : res
  }
  const key = cacheKey(request)
  let hit = null
  try { hit = await cache.match(key) } catch { hit = null }
  const age = hit ? (now - Number(hit.headers.get(STORED) || 0)) / 1000 : Infinity
  if (hit && age < FRESH_SECONDS) return forClient(hit, 'HIT', head)

  let res
  try {
    res = await run()
  } catch (err) {
    if (hit) { console.error(err); return forClient(hit, 'STALE', head) }
    throw err
  }
  if (res.status >= 500 && hit) return forClient(hit, 'STALE', head)
  const shared = /^public/.test(res.headers.get('cache-control') || '') || PUBLIC_API.test(new URL(request.url).pathname)
  if (res.status !== 200 || !shared) return head ? new Response(null, res) : res

  const store = new Response(res.clone().body, res)
  store.headers.set(STORED, String(now))
  store.headers.set('cache-control', `public, max-age=${KEEP_SECONDS}`)
  store.headers.delete('set-cookie')
  store.headers.delete('vary')
  const put = cache.put(key, store).catch(() => {})
  if (waitUntil) waitUntil(put); else await put
  return forClient(res, 'MISS', head)
}
