import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withEdgeCache, cacheable, FRESH_SECONDS } from '../lib/edge-cache.js'

const fakeCache = () => {
  const m = new Map()
  return { m, match: async (k) => { const r = m.get(k.url); return r ? r.clone() : undefined }, put: async (k, r) => { m.set(k.url, r) } }
}
const okPage = (body) => async () => new Response(body, { headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=60', vary: 'Cookie' } })
const req = (path, cookie) => new Request('https://zuiverebron.nl' + path, { headers: cookie ? { cookie } : {} })

test('alleen openbare GET-pagina’s zonder sessie', () => {
  assert.equal(cacheable(req('/bibliotheek')), true)
  assert.equal(cacheable(req('/boek/x/1?lang=nl')), true)
  assert.equal(cacheable(req('/bibliotheek', 'zb_session=abc')), false)
  assert.equal(cacheable(req('/api/admin/me')), false)
  assert.equal(cacheable(req('/beheer/')), false)
  assert.equal(cacheable(new Request('https://zuiverebron.nl/api/feedback', { method: 'POST', body: '{}' })), false)
})

test('miss, hit, en oude kopie als de database faalt', async () => {
  const cache = fakeCache()
  const t0 = 1_000_000
  let calls = 0
  const next = async () => { calls++; return okPage('v' + calls)() }
  const a = await withEdgeCache({ request: req('/bibliotheek'), next, cache, now: t0 })
  assert.equal(a.headers.get('x-zb-cache'), 'MISS'); assert.equal(await a.text(), 'v1')
  const b = await withEdgeCache({ request: req('/bibliotheek'), next, cache, now: t0 + 1000 })
  assert.equal(b.headers.get('x-zb-cache'), 'HIT'); assert.equal(await b.text(), 'v1'); assert.equal(calls, 1)
  assert.equal(b.headers.get('cache-control'), 'public, max-age=60')
  const later = t0 + (FRESH_SECONDS + 1) * 1000
  const c = await withEdgeCache({ request: req('/bibliotheek'), next: async () => { throw new Error('db weg') }, cache, now: later })
  assert.equal(c.headers.get('x-zb-cache'), 'STALE'); assert.equal(await c.text(), 'v1')
  const d = await withEdgeCache({ request: req('/bibliotheek'), next: async () => new Response('x', { status: 500 }), cache, now: later })
  assert.equal(d.headers.get('x-zb-cache'), 'STALE')
  const e = await withEdgeCache({ request: req('/bibliotheek'), next, cache, now: later })
  assert.equal(e.headers.get('x-zb-cache'), 'MISS'); assert.equal(await e.text(), 'v2')
})

test('taal uit cookie zit in de sleutel; private en fouten worden niet bewaard', async () => {
  const cache = fakeCache()
  await withEdgeCache({ request: req('/zad'), next: okPage('ar'), cache })
  const nl = await withEdgeCache({ request: req('/zad', 'zb_lang=nl'), next: okPage('nl'), cache })
  assert.equal(await nl.text(), 'nl')
  await withEdgeCache({ request: req('/persoon/x'), next: async () => new Response('p', { headers: { 'cache-control': 'private, no-store' } }), cache })
  await withEdgeCache({ request: req('/persoon/y'), next: async () => new Response('n', { status: 404 }), cache })
  assert.equal(cache.m.size, 2)
  await assert.rejects(withEdgeCache({ request: req('/hadith'), next: async () => { throw new Error('db weg') }, cache }))
})

test('rommelparameters vallen uit de sleutel, HEAD volgt GET, openbare JSON wordt bewaard', async () => {
  const { cacheKey } = await import('../lib/edge-cache.js')
  assert.equal(cacheKey(req('/boek/x?utm_source=a&lang=nl&fbclid=z')).url, cacheKey(req('/boek/x?lang=nl')).url)
  assert.notEqual(cacheKey(req('/bibliotheek?q=صلاة')).url, cacheKey(req('/bibliotheek')).url)
  const cache = fakeCache()
  let method = null
  const head = await withEdgeCache({ request: new Request('https://zuiverebron.nl/bibliotheek', { method: 'HEAD' }), next: async (r) => { method = r.method; throw new Error('db weg') }, cache }).catch((e) => e)
  assert.equal(method, 'GET'); assert.ok(head instanceof Error)
  const h2 = await withEdgeCache({ request: new Request('https://zuiverebron.nl/zad', { method: 'HEAD' }), next: okPage('body'), cache })
  assert.equal(h2.status, 200); assert.equal(await h2.text(), '')
  const j = await withEdgeCache({ request: req('/api/categories'), next: async () => new Response('[]', { headers: { 'cache-control': 'no-store' } }), cache })
  assert.equal(j.headers.get('x-zb-cache'), 'MISS')
  assert.equal(cache.m.size, 2)
})
