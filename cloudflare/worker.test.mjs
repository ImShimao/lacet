/**
 * Ce que le relais promet à l'app : des plages d'octets exactes, rien d'autre
 * que les archives, et un vent demandé une seule fois par kilomètre carré.
 * Lancer : node --test cloudflare/worker.test.mjs
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import worker from './worker.js'

const BYTES = new Uint8Array(Array.from({ length: 100 }, (_, i) => i))

/** Un faux R2 : un seul fichier, `4_97.lct`. */
const packs = {
  async get(name, { range }) {
    if (name !== '4_97.lct') return null
    const wanted = /bytes=(\d+)-(\d+)/.exec(range.get('Range') ?? '')
    const [offset, end] = wanted ? [Number(wanted[1]), Number(wanted[2])] : [0, BYTES.length - 1]
    return {
      size: BYTES.length,
      httpEtag: '"v1"',
      range: { offset, length: end - offset + 1 },
      body: BYTES.slice(offset, end + 1),
      writeHttpMetadata: (h) => h.set('Content-Type', 'application/octet-stream'),
    }
  },
}

const memoryCache = () => {
  const store = new Map()
  return { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => store.set(r.url, res) }
}
const ctx = { waitUntil: () => {} }

test('rend exactement la plage demandée, en 206', async () => {
  const res = await worker.fetch(new Request('https://x/packs/4_97.lct', { headers: { Range: 'bytes=10-19' } }), { PACKS: packs }, ctx)
  assert.equal(res.status, 206)
  assert.equal(res.headers.get('Content-Range'), 'bytes 10-19/100')
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*')
  assert.deepEqual([...new Uint8Array(await res.arrayBuffer())], [10, 11, 12, 13, 14, 15, 16, 17, 18, 19])
})

test("ne sert rien d'autre que les archives", async () => {
  for (const path of ['/packs/..%2Fsecret', '/packs/a/b.lct', '/packs/.env', '/autre']) {
    const res = await worker.fetch(new Request(`https://x${path}`), { PACKS: packs }, ctx)
    assert.equal(res.status, 404, path)
  }
})

test('le vent : km/h, direction, et une seule question à MET Norway par kilomètre', async () => {
  const calls = []
  const met = async (url, init) => {
    calls.push({ url, agent: init.headers['User-Agent'] })
    const data = {
      instant: { details: { wind_speed: 5, wind_from_direction: 270, air_temperature: 11.43 } },
      next_1_hours: { details: { precipitation_amount: 0.4 } },
    }
    return new Response(JSON.stringify({ properties: { timeseries: [{ data }] } }), {
      headers: { Expires: new Date(Date.now() + 600_000).toUTCString() },
    })
  }
  const env = { PACKS: packs, CACHE: memoryCache(), FETCH: met }
  const first = await (await worker.fetch(new Request('https://x/wind?lat=47.9012&lon=7.2109'), env, { waitUntil: (p) => p })).json()
  assert.deepEqual(first, { speed_kmh: 18, from_deg: 270, temp_c: 11.4, rain_mm: 0.4 })
  await new Promise((r) => setTimeout(r, 0))
  await worker.fetch(new Request('https://x/wind?lat=47.9049&lon=7.2061'), env, ctx)
  assert.equal(calls.length, 1)
  assert.match(calls[0].url, /lat=47\.90&lon=7\.21$/)
  assert.match(calls[0].agent, /^Lacet\//)
})

test("les vingt-quatre heures qui viennent, pour choisir la plus agréable", async () => {
  const start = Date.UTC(2026, 11, 21, 8)
  const series = Array.from({ length: 60 }, (_, i) => ({
    time: new Date(start + i * 3_600_000).toISOString(),
    data: {
      instant: { details: { wind_speed: 2, wind_from_direction: 90, air_temperature: i + 0.26 } },
      ...(i === 3 ? { next_1_hours: { details: { precipitation_amount: 1.2 } } } : {}),
    },
  }))
  const met = async () => new Response(JSON.stringify({ properties: { timeseries: series } }))
  const { hours } = await (await worker.fetch(new Request('https://x/wind?lat=47.9&lon=7.2'), { CACHE: memoryCache(), FETCH: met }, ctx)).json()
  assert.equal(hours.length, 24)
  assert.deepEqual(hours[0], [start / 1000, 0.3, 0])
  assert.deepEqual(hours[3], [start / 1000 + 3 * 3600, 3.3, 1.2])
})

test('refuse une position absurde', async () => {
  const res = await worker.fetch(new Request('https://x/wind?lat=abc&lon=7'), { PACKS: packs, CACHE: memoryCache() }, ctx)
  assert.equal(res.status, 400)
})

test('la racine sert la page vitrine, une adresse inconnue reste introuvable', async () => {
  const ASSETS = { fetch: async (url) => new Response(new URL(url).pathname) }
  const home = await worker.fetch(new Request('https://x/'), { ASSETS }, ctx)
  assert.equal(await home.text(), '/index.html')
  assert.equal((await worker.fetch(new Request('https://x/rien'), { ASSETS }, ctx)).status, 404)
  const lost = await worker.fetch(new Request('https://x/rien', { headers: { Accept: 'text/html' } }), { ASSETS }, ctx)
  assert.equal(lost.status, 404)
  assert.equal(await lost.text(), '/404.html')
})

/** Un faux dossier `public/` : rend l'adresse demandée. */
const assets = { fetch: async (u) => new Response(new URL(u).pathname) }
const visit = (path, headers = {}) => worker.fetch(new Request(`https://x${path}`, { headers }), { ASSETS: assets }, ctx)

test("l'accueil suit la langue du téléphone, et le français reste à qui le choisit", async () => {
  const to = async (headers) => (await visit('/', headers)).headers.get('Location') ?? 'fr'
  assert.equal(await to({ 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8' }), 'fr')
  assert.equal(await to({ 'Accept-Language': 'de-AT,de;q=0.9' }), '/de/')
  assert.equal(await to({ 'Accept-Language': 'sv,it;q=0.5,nl;q=0.8' }), '/nl/')
  assert.equal(await to({ 'Accept-Language': 'sv-SE' }), '/en/')
  assert.equal(await to({}), 'fr')
  assert.equal(await to({ 'Accept-Language': 'en', Referer: 'https://x/en/' }), 'fr')
  assert.equal(await to({ 'Accept-Language': 'en', Referer: 'https://ailleurs/' }), '/en/')
})

test('chaque langue a son accueil et sa page introuvable', async () => {
  assert.equal(await (await visit('/de/')).text(), '/de/index.html')
  assert.equal((await visit('/de')).headers.get('Location'), 'https://x/de/')
  const lost = await visit('/it/rien', { Accept: 'text/html' })
  assert.equal(lost.status, 404)
  assert.equal(await lost.text(), '/it/404.html')
  assert.equal(await (await visit('/rien', { Accept: 'text/html' })).text(), '/404.html')
})
