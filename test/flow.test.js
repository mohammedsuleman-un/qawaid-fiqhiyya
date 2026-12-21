// De hele keten via de echte routes: installatie, eerste superbeheerder, 2FA,
// uitnodigen, schrijven, beoordelen, publiceren, lezen, zoeken en feedback.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { freshDb, call, checkQueries } from './helpers.js'
import { codeAt } from '../lib/totp.js'
import * as setup from '../functions/api/setup.js'
import migrations from '../db/migrations/index.js'
import * as bootstrap from '../functions/api/admin/bootstrap.js'
import * as acceptInvite from '../functions/api/admin/accept-invite.js'
import * as login from '../functions/api/admin/login.js'
import * as login2fa from '../functions/api/admin/login-2fa.js'
import * as invitationInfo from '../functions/api/admin/invitation.js'
import * as twofa from '../functions/api/admin/2fa.js'
import * as me from '../functions/api/admin/me.js'
import * as invitations from '../functions/api/admin/invitations/index.js'
import * as userRoute from '../functions/api/admin/users/[id]/index.js'
import * as users from '../functions/api/admin/users/index.js'
import * as books from '../functions/api/admin/books/index.js'
import * as book from '../functions/api/admin/books/[id]/index.js'
import * as content from '../functions/api/admin/content/[type]/[id].js'
import * as versions from '../functions/api/admin/versions/index.js'
import * as action from '../functions/api/admin/versions/[id]/[action].js'
import * as feedback from '../functions/api/feedback.js'
import * as adminFeedback from '../functions/api/admin/feedback/index.js'
import * as feedbackItem from '../functions/api/admin/feedback/[id]/index.js'
import * as feedbackDraft from '../functions/api/admin/feedback/[id]/draft.js'
import * as dashboard from '../functions/api/admin/dashboard.js'
import * as audit from '../functions/api/admin/audit.js'
import * as exportRoute from '../functions/api/admin/export.js'
import * as search from '../functions/api/search.js'
import * as publicBooks from '../functions/api/books/index.js'
import * as chapterPage from '../functions/boek/[slug]/[chapter].js'
import * as bookPage from '../functions/boek/[slug]/index.js'
import * as unitPage from '../functions/boek/[slug]/eenheid/[n].js'
import * as library from '../functions/bibliotheek/index.js'
import * as hadithPage from '../functions/hadith/index.js'
import * as personsPage from '../functions/personen/index.js'
import * as bookHadithPage from '../functions/boek/[slug]/hadith.js'
import * as bookPersonsPage from '../functions/boek/[slug]/personen.js'
import * as personPage from '../functions/persoon/[slug].js'
import * as adminHadith from '../functions/api/admin/hadith/index.js'
import * as adminPersons from '../functions/api/admin/persons/index.js'
import * as adminPerson from '../functions/api/admin/persons/[id].js'
import * as adminArticles from '../functions/api/admin/articles/index.js'
import * as zadPage from '../functions/zad/index.js'
import * as researchPage from '../functions/buhuth/index.js'
import * as articlePage from '../functions/artikel/[slug].js'
import * as zadImport from '../functions/api/admin/import/zad.js'

const conn = await freshDb()
after(() => conn.close())
const s = {} // gedeelde toestand tussen de stappen

const totp = async (secret) => codeAt(secret, Math.floor(Date.now() / 30000))
const page = async (mod, path, params, cookie) => {
  const headers = cookie ? { cookie } : {}
  const before = conn.queries
  const res = await mod.onRequestGet({ request: new Request('https://test.local' + path, { headers }), env: { conn }, params, data: {} })
  checkQueries(conn.queries - before, path)
  return { status: res.status, html: await res.text() }
}

test('installatie: migraties en het eerste boek', async () => {
  const steps = []
  for (let i = 0; i < 200; i++) {
    const r = await call(conn, 'POST', '/api/setup', setup)
    assert.equal(r.status, 200, JSON.stringify(r.data))
    steps.push(r.data.migrations[0] || r.data.seeded)
    if (r.data.done) break
  }
  assert.deepEqual(steps, [...migrations.map((m) => m.name), 'talkhis-jam-al-jawami', false])
  const list = await call(conn, 'GET', '/api/books', publicBooks)
  const talkhis = list.data.find((b) => b.slug === 'talkhis-jam-al-jawami')
  assert.equal(talkhis.category, 'usul-al-fiqh')
})

test('eerste superbeheerder via bootstrap, daarna kan dat niet meer', async () => {
  const r = await call(conn, 'POST', '/api/admin/bootstrap', bootstrap, { body: { email: 'baas@example.org' } })
  const token = new URL(r.data.link).searchParams.get('uitnodiging')
  const weak = await call(conn, 'POST', '/api/admin/accept-invite', acceptInvite, { body: { token, password: 'kort' } })
  assert.equal(weak.status, 400)
  const ok = await call(conn, 'POST', '/api/admin/accept-invite', acceptInvite, { body: { token, name: 'Baas', password: 'een-lang-wachtwoord' } })
  assert.equal(ok.status, 200)
  s.superCookie = ok.cookie
  const reuse = await call(conn, 'POST', '/api/admin/accept-invite', acceptInvite, { body: { token, password: 'een-lang-wachtwoord' } })
  assert.equal(reuse.status, 410)
  assert.match(reuse.data.error, /al gebruikt/)
  const second = await call(conn, 'POST', '/api/admin/bootstrap', bootstrap, { body: { email: 'indringer@example.org' } })
  assert.equal(second.status, 403)
  // Setup doet nu niets meer: geen migraties open en de database heeft gebruikers.
  assert.equal((await call(conn, 'POST', '/api/setup', setup)).data.done, true)
})

test('zonder 2FA geen gebruikersbeheer; met 2FA wel', async () => {
  const blocked = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie: s.superCookie, body: { email: 'a@example.org', role: 'admin' } })
  assert.equal(blocked.status, 403)
  assert.match(blocked.data.error, /tweestaps/)
  const setupRes = await call(conn, 'GET', '/api/admin/2fa', twofa, { cookie: s.superCookie })
  s.superSecret = setupRes.data.secret
  assert.match(setupRes.data.uri, /^otpauth:\/\/totp\//)
  assert.equal((await call(conn, 'POST', '/api/admin/2fa', twofa, { cookie: s.superCookie, body: { code: '000000' } })).status, 400)
  assert.equal((await call(conn, 'POST', '/api/admin/2fa', twofa, { cookie: s.superCookie, body: { code: await totp(s.superSecret) } })).status, 200)
})

test('inloggen met 2FA in twee stappen', async () => {
  const bad = await call(conn, 'POST', '/api/admin/login', login, { body: { email: 'baas@example.org', password: 'fout-wachtwoord' } })
  assert.equal(bad.status, 401)
  const step1 = await call(conn, 'POST', '/api/admin/login', login, { body: { email: 'BAAS@example.org', password: 'een-lang-wachtwoord' } })
  assert.equal(step1.data.needs2fa, true)
  // Halverwege is de sessie nog niet bruikbaar.
  assert.equal((await call(conn, 'GET', '/api/admin/me', me, { cookie: step1.cookie })).status, 401)
  const step2 = await call(conn, 'POST', '/api/admin/login-2fa', login2fa, { cookie: step1.cookie, body: { code: await totp(s.superSecret) } })
  assert.equal(step2.status, 200)
  const who = await call(conn, 'GET', '/api/admin/me', me, { cookie: step1.cookie })
  assert.deepEqual(who.data.roles, ['superadmin'])
  s.superCookie = step1.cookie
  // Na de code onthoudt dit apparaat 90 dagen dat de code klopte.
  const trust = step2.headers.get('set-cookie')
  assert.match(trust, /^zb_trust=[^;]+; Path=\/api\/admin\/login;.*Max-Age=7776000/)
  s.trust = trust.split(';')[0]
  const again = await call(conn, 'POST', '/api/admin/login', login, { cookie: s.trust, body: { email: 'baas@example.org', password: 'een-lang-wachtwoord' } })
  assert.equal(again.data.needs2fa, false)
  assert.equal((await call(conn, 'GET', '/api/admin/me', me, { cookie: again.cookie })).status, 200)
  // Een vervalste cookie of geen vinkje: wel weer een code nodig.
  const fake = s.trust.slice(0, -4) + '0000'
  assert.equal((await call(conn, 'POST', '/api/admin/login', login, { cookie: fake, body: { email: 'baas@example.org', password: 'een-lang-wachtwoord' } })).data.needs2fa, true)
  const step1b = await call(conn, 'POST', '/api/admin/login', login, { body: { email: 'baas@example.org', password: 'een-lang-wachtwoord' } })
  const noRemember = await call(conn, 'POST', '/api/admin/login-2fa', login2fa, { cookie: step1b.cookie, body: { code: await totp(s.superSecret), remember: false } })
  assert.equal(noRemember.status, 200)
  assert.equal(noRemember.headers.get('set-cookie'), null)
})

async function invite (email, role, cookie = s.superCookie) {
  const r = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie, body: { email, role } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const token = new URL(r.data.link).searchParams.get('uitnodiging')
  const acc = await call(conn, 'POST', '/api/admin/accept-invite', acceptInvite, { body: { token, name: email, password: 'nog-een-lang-wachtwoord' } })
  return acc.cookie
}

test('beheerder en redacteur uitnodigen', async () => {
  s.adminCookie = await invite('beheerder@example.org', 'admin')
  s.editorCookie = await invite('redacteur@example.org', 'editor')
  // Een redacteur kan niemand uitnodigen, ook niet via de API.
  const r = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie: s.editorCookie, body: { email: 'x@example.org', role: 'admin' } })
  assert.equal(r.status, 403)
  // De beheerder zet ook 2FA aan.
  const g = await call(conn, 'GET', '/api/admin/2fa', twofa, { cookie: s.adminCookie })
  await call(conn, 'POST', '/api/admin/2fa', twofa, { cookie: s.adminCookie, body: { code: await totp(g.data.secret) } })
})

test('opnieuw versturen laat de eerste link geldig; na gebruik vervalt de rest', async () => {
  const first = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie: s.superCookie, body: { email: 'docent2@example.org', role: 'teacher' } })
  const second = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie: s.superCookie, body: { email: 'docent2@example.org', role: 'teacher' } })
  assert.equal(first.data.mailed, false) // geen RESEND_API_KEY in tests
  const t1 = new URL(first.data.link).searchParams.get('uitnodiging')
  const t2 = new URL(second.data.link).searchParams.get('uitnodiging')
  const info = await call(conn, 'GET', '/api/admin/invitation?token=' + t1, invitationInfo)
  assert.equal(info.status, 200, JSON.stringify(info.data))
  assert.equal(info.data.email, 'docent2@example.org')
  const acc = await call(conn, 'POST', '/api/admin/accept-invite', acceptInvite, { body: { token: t1, name: 'Docent', password: 'nog-een-lang-wachtwoord' } })
  assert.equal(acc.status, 200)
  const late = await call(conn, 'GET', '/api/admin/invitation?token=' + t2, invitationInfo)
  assert.equal(late.status, 410)
  assert.match(late.data.error, /ingetrokken of vervangen/)
  assert.equal((await call(conn, 'GET', '/api/admin/invitation?token=onzin', invitationInfo)).status, 404)
})

test('beheerder nodigt uit, maar maakt geen superbeheerder', async () => {
  const ok = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie: s.adminCookie, body: { email: 'docent3@example.org', role: 'teacher' } })
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  const no = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie: s.adminCookie, body: { email: 'baas2@example.org', role: 'superadmin' } })
  assert.equal(no.status, 403)
})

test('beheerder maakt een studentenaccount aan', async () => {
  const r = await call(conn, 'POST', '/api/admin/invitations', invitations, { cookie: s.superCookie, body: { email: 'leerling@example.org', role: 'student' } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  const token = new URL(r.data.link).searchParams.get('uitnodiging')
  assert.equal((await call(conn, 'GET', '/api/admin/invitation?token=' + token, invitationInfo)).data.role_code, 'student')
  const acc = await call(conn, 'POST', '/api/admin/accept-invite', acceptInvite, { body: { token, name: 'Leerling', password: 'een-lang-wachtwoord', gender: 'm' } })
  assert.equal(acc.status, 200, JSON.stringify(acc.data))
  assert.equal(acc.status, 200)
  const who = await call(conn, 'GET', '/api/admin/me', me, { cookie: acc.cookie })
  assert.deepEqual(who.data.roles, ['student'])
})

test('de laatste superbeheerder is beschermd', async () => {
  const list = await call(conn, 'GET', '/api/admin/users', users, { cookie: s.superCookie })
  const baas = list.data.find((u) => u.email === 'baas@example.org')
  s.baasId = baas.id
  const r = await call(conn, 'PATCH', `/api/admin/users/${baas.id}`, userRoute, { cookie: s.superCookie, params: { id: String(baas.id) }, body: { roles: ['admin'] } })
  assert.equal(r.status, 400)
  assert.match(r.data.error, /superbeheerder/)
  // Een beheerder mag een superbeheerder niet aanpassen.
  const r2 = await call(conn, 'PATCH', `/api/admin/users/${baas.id}`, userRoute, { cookie: s.adminCookie, params: { id: String(baas.id) }, body: { status: 'deactivated' } })
  assert.equal(r2.status, 403)
})

test('redacteur schrijft een Nederlandse vertaling; die is pas zichtbaar na goedkeuring en publicatie', async () => {
  const list = await call(conn, 'GET', '/api/admin/books', books, { cookie: s.editorCookie })
  s.bookId = list.data.find((b) => b.slug === 'talkhis-jam-al-jawami').id
  const b = await call(conn, 'GET', `/api/admin/books/${s.bookId}`, book, { cookie: s.editorCookie, params: { id: String(s.bookId) } })
  s.chapter = b.data.chapters[1]
  const draft = await call(conn, 'POST', '/api/admin/versions', versions, {
    cookie: s.editorCookie,
    body: { entity_type: 'chapter', entity_id: s.chapter.id, lang: 'nl', title: 'Over de inleidingen', body: '<p>Usul al-fiqh zijn de <b>algemene</b> bewijzen.<script>alert(1)</script></p>', reason: 'Eerste vertaling' }
  })
  assert.equal(draft.status, 200)
  s.versionId = draft.data.id
  const c = await call(conn, 'GET', `/api/admin/content/chapter/${s.chapter.id}`, content, { cookie: s.editorCookie, params: { type: 'chapter', id: String(s.chapter.id) } })
  assert.ok(!JSON.stringify(c.data).includes('<script>'))

  // Buiten ZAD toont de Nederlandse weergave de Arabische tekst (wens Mohammed, 21 dec 2026).
  const nl = await page(chapterPage, `/boek/talkhis-jam-al-jawami/${s.chapter.slug}?lang=nl`, { slug: 'talkhis-jam-al-jawami', chapter: s.chapter.slug })
  assert.ok(!nl.html.includes('nog niet in het Nederlands vertaald'))
  assert.match(nl.html, /<article class="book" lang="ar" dir="rtl">/)

  const act = (cookie, a, comment) => call(conn, 'POST', `/api/admin/versions/${s.versionId}/${a}`, action,
    { cookie, params: { id: String(s.versionId), action: a }, body: { comment } })
  assert.equal((await act(s.editorCookie, 'approve')).status, 403) // redacteur mag niet goedkeuren
  assert.equal((await act(s.editorCookie, 'publish')).status, 403)
  assert.equal((await act(s.adminCookie, 'approve')).status, 409) // nog niet ingediend
  assert.equal((await act(s.editorCookie, 'submit')).status, 200)
  assert.equal((await act(s.adminCookie, 'reject')).status, 400) // reden verplicht
  assert.equal((await act(s.adminCookie, 'reject', 'Graag de bron vermelden')).status, 200)
  assert.equal((await act(s.editorCookie, 'submit')).status, 200)
  assert.equal((await act(s.adminCookie, 'publish')).status, 409) // eerst goedkeuren
  assert.equal((await act(s.adminCookie, 'approve')).status, 200)
  assert.equal((await act(s.adminCookie, 'publish')).status, 200)

  // De vertaling staat gepubliceerd in de database, maar buiten ZAD toont de site haar niet.
  const after = await page(chapterPage, `/boek/talkhis-jam-al-jawami/${s.chapter.slug}?lang=nl`, { slug: 'talkhis-jam-al-jawami', chapter: s.chapter.slug })
  assert.ok(!after.html.includes('algemene'))
  assert.ok(!after.html.includes('alert(1)'))
  assert.match(after.html, /<html lang="nl" dir="ltr">/)
  const pub = await conn.execute("SELECT v.body FROM content_translations t JOIN content_versions v ON v.id = t.published_version_id WHERE t.entity_type = 'chapter' AND t.entity_id = ? AND t.lang = 'nl'", [s.chapter.id])
  assert.match(pub[0].body, /algemene/)
  assert.ok(!pub[0].body.includes('alert(1)'))
  // Bibliotheekkaart in NL: Arabische titel, geen label "hoofdstukken in het Nederlands".
  const libNl = (await page(library, '/bibliotheek?lang=nl', {})).html
  assert.match(libNl, /تلخيص شرح جمع الجوامع/)
  assert.ok(!libNl.includes('in het Nederlands</span>'))
  // De Arabische tekst is onveranderd.
  const ar = await page(chapterPage, `/boek/talkhis-jam-al-jawami/${s.chapter.slug}`, { slug: 'talkhis-jam-al-jawami', chapter: s.chapter.slug })
  assert.match(ar.html, /<html lang="ar" dir="rtl">/)
  assert.ok(!ar.html.includes('algemene'))
})

test('zoeken met en zonder tashkeel, met paginanummer', async () => {
  const a = await call(conn, 'GET', '/api/search?q=' + encodeURIComponent('الْفِقْهِ'), search)
  const b = await call(conn, 'GET', '/api/search?q=' + encodeURIComponent('الفقه'), search)
  assert.ok(a.data.length > 0)
  assert.equal(a.data.length, b.data.length)
  assert.ok(a.data.some((r) => r.page > 0))
  // Nederlandse tekst buiten ZAD wordt niet getoond en dus ook niet gevonden.
  const nl = await call(conn, 'GET', '/api/search?lang=nl&q=algemene', search)
  assert.equal(nl.data.filter((r) => r.url.includes('talkhis')).length, 0)
  const lib = await page(library, '/bibliotheek?q=algemene&lang=nl', {})
  assert.ok(!lib.html.includes('/boek/talkhis-jam-al-jawami/' + s.chapter.slug + '?lang=nl'))
})

test('feedback: spam wordt stil genegeerd, echte melding komt binnen, rate limit werkt', async () => {
  const base = { entity_type: 'chapter', entity_id: s.chapter.id, lang: 'ar', category: 'spelling', message: 'Hier staat een typfout', quote: 'الفقه' }
  const bot = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, website: 'spam.example', elapsed: 9000 } })
  const fast = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, elapsed: 200 } })
  assert.equal(bot.status, 200)
  assert.equal(fast.status, 200)
  const real = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, elapsed: 9000, email: 'lezer@example.org' }, ip: '5.5.5.5' })
  assert.equal(real.status, 200)
  const [{ n }] = await conn.execute('SELECT COUNT(*) AS n FROM feedback')
  assert.equal(Number(n), 1)
  const bad = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, entity_id: 999999, elapsed: 9000 }, ip: '6.6.6.6' })
  assert.equal(bad.status, 400)
  let last
  for (let i = 0; i < 6; i++) last = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, elapsed: 9000 }, ip: '7.7.7.7' })
  assert.equal(last.status, 429)
})

test('feedback verwerken: toewijzen, redacteur ziet alleen eigen, concept uit feedback', async () => {
  const all = await call(conn, 'GET', '/api/admin/feedback', adminFeedback, { cookie: s.adminCookie })
  const item = all.data.find((f) => f.email === 'lezer@example.org')
  assert.ok(item.info.url.startsWith('/boek/'))
  assert.equal((await call(conn, 'GET', '/api/admin/feedback', adminFeedback, { cookie: s.editorCookie })).data.length, 0)
  const editor = (await call(conn, 'GET', '/api/admin/users', users, { cookie: s.superCookie })).data.find((u) => u.email === 'redacteur@example.org')
  const fid = { id: String(item.id) }
  assert.equal((await call(conn, 'PATCH', '/api/admin/feedback/x', feedbackItem, { cookie: s.editorCookie, params: fid, body: { status: 'resolved' } })).status, 403)
  assert.equal((await call(conn, 'PATCH', '/api/admin/feedback/x', feedbackItem, { cookie: s.adminCookie, params: fid, body: { assigned_to: editor.id, status: 'in_progress', internal_note: 'Klopt' } })).status, 200)
  assert.equal((await call(conn, 'GET', '/api/admin/feedback', adminFeedback, { cookie: s.editorCookie })).data.length, 1)
  const d = await call(conn, 'POST', '/api/admin/feedback/x/draft', feedbackDraft, { cookie: s.editorCookie, params: fid, body: {} })
  assert.equal(d.status, 200)
  const [v] = await conn.execute('SELECT status, body, reason FROM content_versions WHERE id = ?', [d.data.version_id])
  assert.equal(v.status, 'draft')
  assert.match(v.reason, /feedback/)
  assert.ok(v.body.length > 100) // begint met de gepubliceerde Arabische tekst
})

test('feedback vanaf elke pagina: pagina en alinea onthouden, ingelogde afzender herkend, geen concept', async () => {
  const base = { lang: 'nl', category: 'technical', page_url: '/personen?lang=nl&zbfb=x', page_title: 'Personen', anchor: 'main|3', quote: 'Een alinea', elapsed: 9000 }
  const anon = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, message: 'Knop werkt niet op mobiel' }, ip: '8.8.8.8' })
  assert.equal(anon.status, 200)
  const dup = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, message: 'Knop werkt niet op mobiel' }, ip: '8.8.8.8' })
  assert.equal(dup.status, 200)
  const ext = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, page_url: 'https://evil.example/x', message: 'Andere site' }, ip: '8.8.8.9' })
  assert.equal(ext.status, 400)
  const links = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, message: 'http://a http://b www.c.nl http://d' }, ip: '8.8.8.10' })
  assert.equal(links.status, 400)
  const mine = await call(conn, 'POST', '/api/feedback', feedback, { body: { ...base, message: 'Melding van een beheerder', elapsed: 1500 }, cookie: s.adminCookie, ip: '8.8.8.11' })
  assert.equal(mine.status, 200)
  const rows = await conn.execute("SELECT * FROM feedback WHERE entity_type = 'page' ORDER BY id")
  assert.equal(rows.length, 2)
  assert.equal(rows[0].page_url, '/personen?lang=nl')
  assert.equal(rows[0].anchor, 'main|3')
  assert.equal(rows[0].user_id, null)
  assert.ok(rows[1].user_id)
  const all = await call(conn, 'GET', '/api/admin/feedback', adminFeedback, { cookie: s.adminCookie })
  const item = all.data.find((f) => f.id === rows[1].id || Number(f.id) === Number(rows[1].id))
  assert.equal(item.page_title, 'Personen')
  assert.match(item.user_roles, /admin/)
  const d = await call(conn, 'POST', '/api/admin/feedback/x/draft', feedbackDraft, { cookie: s.adminCookie, params: { id: String(rows[0].id) }, body: {} })
  assert.equal(d.status, 400)
})

test('dashboard, auditlog en back-up', async () => {
  const d = await call(conn, 'GET', '/api/admin/dashboard', dashboard, { cookie: s.superCookie })
  assert.equal(d.data.books.published, 34) // talkhis, القواعد الفقهية, الوجيز من باب القياس, الرسالة التدمرية, تلخيص أحكام القرآن, الأشباه والنظائر, ZAD Geloofsleer (1) t/m (4), niveau 3 en 4, Koranexegese (1), Hadith (1), Profetische biografie (1), Fiqh (1), Opvoeding (1), Arabisch (1), Koranexegese (2), Hadith (2), Profetische biografie (2), Fiqh (2), Opvoeding (2) en Arabisch (2)
  assert.ok(d.data.users.length >= 3)
  assert.ok(d.data.activity.length > 0)
  const ed = await call(conn, 'GET', '/api/admin/dashboard', dashboard, { cookie: s.editorCookie })
  assert.equal(ed.data.users, undefined)
  const log = await call(conn, 'GET', '/api/admin/audit', audit, { cookie: s.superCookie })
  for (const a of ['version.publish', 'version.reject', 'invitation.create', '2fa.enable', 'feedback.update']) {
    assert.ok(log.data.some((l) => l.action === a), a)
  }
  assert.equal((await call(conn, 'GET', '/api/admin/audit', audit, { cookie: s.editorCookie })).status, 403)
  const backup = await call(conn, 'GET', '/api/admin/export', exportRoute, { cookie: s.superCookie })
  assert.equal(backup.status, 200)
  const dump = JSON.stringify(backup.data)
  assert.ok(!dump.includes('pbkdf2$') && !dump.includes('totp_secret'))
  assert.equal((await call(conn, 'GET', '/api/admin/export', exportRoute, { cookie: s.adminCookie })).status, 403)
})

test('conceptboeken zijn alleen voor medewerkers zichtbaar', async () => {
  const r = await call(conn, 'POST', '/api/admin/books', books, { cookie: s.editorCookie, body: { slug: 'nieuw-boek', title_nl: 'Nieuw boek', category_id: null } })
  assert.equal(r.status, 200)
  assert.equal((await page(bookPage, '/boek/nieuw-boek', { slug: 'nieuw-boek' })).status, 404)
  assert.equal((await page(bookPage, '/boek/nieuw-boek', { slug: 'nieuw-boek' }, s.editorCookie)).status, 200)
  const lib = await page(library, '/bibliotheek', {})
  assert.ok(!lib.html.includes('nieuw-boek'))
})

test('hadith per hoofdstuk en personenregister; biografie pas zichtbaar na publicatie', async () => {
  // Alles samen op /hadith, met de plaatsen; per boek op /boek/<slug>/hadith; het oude adres verwijst.
  const idx = await page(hadithPage, '/hadith', {})
  assert.match(idx.html, /class="hlist rlist"/)
  assert.match(idx.html, /ورد في: <a href="\/boek\/talkhis-jam-al-jawami\//)
  const old = await page(hadithPage, '/hadith?boek=talkhis-jam-al-jawami', {})
  assert.equal(old.status, 301)
  const tk = { slug: 'talkhis-jam-al-jawami' }
  const hp = await page(bookHadithPage, '/boek/talkhis-jam-al-jawami/hadith', tk)
  assert.equal(hp.status, 200)
  const titles = [...hp.html.matchAll(/<h2>(.*?)<\/h2>/g)].map((m) => m[1])
  assert.ok(titles.length > 3)
  assert.equal(new Set(titles).size, titles.length) // elk onderdeel één keer, in boekvolgorde
  assert.match(hp.html, /<nav class="parts">/)
  assert.match(hp.html, /<a href="\/boek\/talkhis-jam-al-jawami\/[^"]+\?lang=ar">صفحة \d+<\/a>/)

  // Bron en beoordeling: alleen medewerkers, en daarna openbaar zichtbaar.
  const list = await call(conn, 'GET', '/api/admin/hadith', adminHadith, { cookie: s.editorCookie })
  assert.equal(list.status, 200)
  const h = list.data.find((x) => x.book_slug === 'talkhis-jam-al-jawami')
  assert.equal((await call(conn, 'PATCH', '/api/admin/hadith', adminHadith, { body: { hkey: h.hkey, source: 'x' } })).status, 401)
  assert.equal((await call(conn, 'PATCH', '/api/admin/hadith', adminHadith, { cookie: s.editorCookie, body: { hkey: h.hkey, source: 'رواه البخاري', grade: 'صحيح' } })).status, 200)
  assert.match((await page(bookHadithPage, '/boek/talkhis-jam-al-jawami/hadith', tk)).html, /التخريج: رواه البخاري/)
  assert.match((await page(hadithPage, '/hadith', {})).html, /التخريج: رواه البخاري/)

  const idx2 = await page(personsPage, '/personen', {})
  assert.match(idx2.html, /href="\/boek\/talkhis-jam-al-jawami\/personen\?lang=ar"/)
  assert.match(idx2.html, /href="\/boek\/zad-n1-aqeedah\/personen\?lang=ar"/) // gepubliceerd ZAD-boek
  assert.match(idx2.html, /ثوبان/) // alles samen
  assert.equal((await page(personsPage, '/personen?boek=zad-n1-aqeedah', {})).status, 301)
  const zq = { slug: 'zad-n1-aqeedah' }
  await conn.execute("UPDATE books SET status = 'draft' WHERE slug = 'zad-n1-aqeedah'")
  assert.ok(!(await page(personsPage, '/personen', {})).html.includes('/boek/zad-n1-aqeedah/')) // conceptboek niet openbaar
  assert.equal((await page(bookPersonsPage, '/boek/zad-n1-aqeedah/personen', zq)).status, 404)
  assert.equal((await page(bookPersonsPage, '/boek/zad-n1-aqeedah/personen', zq, s.editorCookie)).status, 200)
  await conn.execute("UPDATE books SET status = 'published' WHERE slug = 'zad-n1-aqeedah'")
  const pp = await page(bookPersonsPage, '/boek/talkhis-jam-al-jawami/personen', tk)
  assert.equal(pp.status, 200)
  assert.ok(!pp.html.includes('ثوبان')) // alleen uit ZAD, niet in dit boek
  assert.match(pp.html, /عبد الله بن عباس/)
  const persons = await call(conn, 'GET', '/api/admin/persons', adminPersons, { cookie: s.editorCookie })
  // Ibn ʿAbbās heeft sinds migratie 156 een gepubliceerde biografie; neem een persoon zonder.
  assert.equal(persons.data.find((x) => x.slug === 'ibn-abbas').status_nl, 'published')
  const p = persons.data.find((x) => x.slug === 'al-qushayri') || persons.data.find((x) => x.status_nl === 'draft')
  assert.equal(p.status_nl, 'draft')
  const one = await page(personPage, '/persoon/' + p.slug + '?lang=nl', { slug: p.slug })
  assert.match(one.html, /biografie wordt nog opgesteld/)
  assert.match(one.html, /Vindplaatsen/)
  assert.equal((await page(personPage, '/persoon/bestaat-niet', { slug: 'bestaat-niet' })).status, 404)

  const draft = await call(conn, 'POST', '/api/admin/versions', versions, { cookie: s.editorCookie,
    body: { entity_type: 'article', entity_id: p.article_id, lang: 'ar', title: p.name_ar, body: '<p>سيرة مراجَعة.</p>', reason: 'Gecontroleerd' } })
  assert.equal(draft.status, 200)
  const act = (cookie, a) => call(conn, 'POST', `/api/admin/versions/${draft.data.id}/${a}`, action, { cookie, params: { id: String(draft.data.id), action: a }, body: {} })
  assert.equal((await act(s.editorCookie, 'submit')).status, 200)
  assert.equal((await act(s.adminCookie, 'approve')).status, 200)
  assert.equal((await act(s.adminCookie, 'publish')).status, 200)
  // Ook in de Nederlandse weergave de Arabische naam en biografie (geen ZAD-inhoud).
  const nlp = (await page(personPage, '/persoon/' + p.slug + '?lang=nl', { slug: p.slug })).html
  assert.match(nlp, /<div class="pbio" lang="ar" dir="rtl"><p>سيرة مراجَعة\.<\/p>/)
  assert.match((await page(personsPage, '/personen?lang=nl', {})).html, /سيرة مراجَعة/)
  assert.match((await page(personsPage, '/personen', {})).html, /سيرة مراجَعة/)

  // Gegevens wijzigen en een nieuwe persoon; biografieën staan niet bij de artikelen.
  assert.equal((await call(conn, 'PATCH', '/api/admin/persons/x', adminPerson, { cookie: s.adminCookie, params: { id: String(p.id) }, body: { ...p, death_hijri: 'abc' } })).status, 400)
  assert.equal((await call(conn, 'PATCH', '/api/admin/persons/x', adminPerson, { cookie: s.adminCookie, params: { id: String(p.id) }, body: { ...p, aliases: p.aliases + '\nحبر الأمة' } })).status, 200)
  const np = await call(conn, 'POST', '/api/admin/persons', adminPersons, { cookie: s.adminCookie, body: { slug: 'nieuwe-persoon', name_ar: 'فلان', kind: 'alim' } })
  assert.equal(np.status, 200)
  assert.equal((await call(conn, 'POST', '/api/admin/persons', adminPersons, { cookie: s.adminCookie, body: { slug: 'nieuwe-persoon', name_ar: 'فلان' } })).status, 400)
  const arts = await call(conn, 'GET', '/api/admin/articles', adminArticles, { cookie: s.editorCookie })
  assert.ok(!arts.data.some((a) => a.kind === 'person'))
})

test('بحوث علمية: onderzoek aanmaken, pas na publicatie op /buhuth', async () => {
  const start = await page(researchPage, '/buhuth', {})
  assert.match(start.html, /href="\/artikel\/manat-ithbat-al-ahilla\?lang=ar"/) // migratie 196
  assert.match(start.html, /href="\/artikel\/awd-al-hukm-al-mansukh\?lang=ar"/)
  assert.ok(!start.html.includes('17 ديسمبر')) // kopgegevens niet in het uittreksel
  assert.match(start.html, /كتبه طلبة معهد ابن القيم: هشام جحفة، سعيد أكوح، المدني أفلاح، يوسف أبو وائل/) // migratie 197
  const paper = await page(articlePage, '/artikel/awd-al-hukm-al-mansukh', { slug: 'awd-al-hukm-al-mansukh' })
  assert.match(paper.html, /<h1>عودُ الحكمِ المنسوخِ إذا عادتْ علّتُهُ<\/h1>/)
  assert.match(paper.html, /class="r-toc"[\s\S]*href="#r1"/)
  assert.match(paper.html, /href="\/buhuth\/pdf\/awd-al-hukm-al-mansukh\.pdf" download/)
  assert.match(paper.html, /class="r-qawl"/)
  const nl = await page(articlePage, '/artikel/awd-al-hukm-al-mansukh?lang=nl', { slug: 'awd-al-hukm-al-mansukh' })
  assert.match(nl.html, /PDF downloaden/) // Arabische tekst met Nederlandse knoppen
  const r = await call(conn, 'POST', '/api/admin/articles', adminArticles, { cookie: s.adminCookie, body: { slug: 'eerste-onderzoek', kind: 'research', title: 'بحث في القياس', lang: 'ar' } })
  assert.equal(r.status, 200)
  assert.ok(!(await page(researchPage, '/buhuth', {})).html.includes('بحث في القياس')) // nog concept
  const draft = await call(conn, 'POST', '/api/admin/versions', versions, { cookie: s.adminCookie,
    body: { entity_type: 'article', entity_id: r.data.id, lang: 'ar', title: 'بحث في القياس', body: '<h2>المقدمة</h2><p>الحمد لله، هذا بحث في حجية القياس.</p>', reason: 'Eerste versie' } })
  assert.equal(draft.status, 200)
  for (const a of ['submit', 'approve', 'publish']) {
    assert.equal((await call(conn, 'POST', `/api/admin/versions/${draft.data.id}/${a}`, action, { cookie: s.adminCookie, params: { id: String(draft.data.id), action: a }, body: {} })).status, 200)
  }
  const list = await page(researchPage, '/buhuth', {})
  assert.match(list.html, /href="\/artikel\/eerste-onderzoek\?lang=ar"/)
  assert.match(list.html, /هذا بحث في حجية القياس/)
  assert.ok(!list.html.includes('المقدمة')) // kopjes niet in het uittreksel
  assert.ok(!(await page(researchPage, '/buhuth?lang=nl', {})).html.includes('alleen in het Arabisch'))
  const one = await page(articlePage, '/artikel/eerste-onderzoek', { slug: 'eerste-onderzoek' })
  assert.match(one.html, /href="\/buhuth\?lang=ar" aria-current="page"/)
})

test('gedeactiveerd account kan niet meer inloggen', async () => {
  const editor = (await call(conn, 'GET', '/api/admin/users', users, { cookie: s.superCookie })).data.find((u) => u.email === 'redacteur@example.org')
  await call(conn, 'PATCH', '/api/admin/users/x', userRoute, { cookie: s.superCookie, params: { id: String(editor.id) }, body: { status: 'deactivated' } })
  assert.equal((await call(conn, 'GET', '/api/admin/me', me, { cookie: s.editorCookie })).status, 401)
  const l = await call(conn, 'POST', '/api/admin/login', login, { body: { email: 'redacteur@example.org', password: 'nog-een-lang-wachtwoord' }, ip: '9.9.9.9' })
  assert.equal(l.status, 401)
})

test('gebruiker definitief verwijderen: bevestiging, beveiliging en opruimen', async () => {
  await invite('weg@example.org', 'editor')
  const all = (await call(conn, 'GET', '/api/admin/users', users, { cookie: s.superCookie })).data
  const weg = all.find((u) => u.email === 'weg@example.org')
  const baas = all.find((u) => u.email === 'baas@example.org')
  await conn.execute("INSERT INTO test_attempts (user_id, book_id, questions) VALUES (?, 1, '[]')", [weg.id])
  await conn.execute('INSERT INTO lesson_progress (user_id, chapter_id) VALUES (?, 1)', [weg.id])
  await conn.execute("INSERT INTO feedback (entity_type, entity_id, lang, category, message, email) VALUES ('chapter', 1, 'nl', 'other', 'Blijft staan', 'weg@example.org')")
  await conn.execute("INSERT INTO feedback (entity_type, entity_id, lang, category, message, user_id) VALUES ('chapter', 1, 'nl', 'other', 'Ook ingelogd', ?)", [weg.id])
  const opts = (cookie, body) => ({ cookie, params: { id: String(weg.id) }, body })
  // Overzicht van wat verdwijnt.
  const sum = await call(conn, 'GET', `/api/admin/users/${weg.id}`, userRoute, opts(s.superCookie))
  assert.equal(sum.status, 200)
  assert.equal(sum.data.attempts, 1)
  assert.equal(sum.data.lessons, 1)
  assert.equal(sum.data.feedback, 2)
  // Zonder of met een verkeerd e-mailadres gebeurt er niets.
  assert.equal((await call(conn, 'DELETE', `/api/admin/users/${weg.id}`, userRoute, opts(s.superCookie, {}))).status, 400)
  assert.equal((await call(conn, 'DELETE', `/api/admin/users/${weg.id}`, userRoute, opts(s.superCookie, { confirm_email: 'iemand@example.org' }))).status, 400)
  // Jezelf verwijderen kan niet, een superbeheerder verwijderen alleen als superbeheerder.
  const self = await call(conn, 'DELETE', `/api/admin/users/${baas.id}`, userRoute, { cookie: s.superCookie, params: { id: String(baas.id) }, body: { confirm_email: 'baas@example.org' } })
  assert.equal(self.status, 400)
  const bySub = await call(conn, 'DELETE', `/api/admin/users/${baas.id}`, userRoute, { cookie: s.adminCookie, params: { id: String(baas.id) }, body: { confirm_email: 'baas@example.org' } })
  assert.equal(bySub.status, 403)
  // Echt verwijderen (hoofdletters in de bevestiging maken niet uit).
  const del = await call(conn, 'DELETE', `/api/admin/users/${weg.id}`, userRoute, opts(s.superCookie, { confirm_email: ' WEG@example.org ' }))
  assert.equal(del.status, 200, JSON.stringify(del.data))
  assert.equal(del.data.removed.attempts, 1)
  assert.equal(Number((await conn.execute('SELECT COUNT(*) AS n FROM users WHERE id = ?', [weg.id]))[0].n), 0)
  for (const t of ['test_attempts', 'lesson_progress', 'user_roles', 'sessions']) {
    assert.equal(Number((await conn.execute(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`, [weg.id]))[0].n), 0, t)
  }
  const fb = await conn.execute("SELECT email, user_id FROM feedback WHERE message IN ('Blijft staan', 'Ook ingelogd')")
  assert.equal(fb.length, 2)
  assert.ok(fb.every((f) => f.email === null && f.user_id === null))
  const l = await call(conn, 'POST', '/api/admin/login', login, { body: { email: 'weg@example.org', password: 'nog-een-lang-wachtwoord' }, ip: '9.9.9.8' })
  assert.equal(l.status, 401)
  const log = await call(conn, 'GET', '/api/admin/audit?action=user.delete', audit, { cookie: s.superCookie })
  assert.ok(log.data.some((a) => a.action === 'user.delete' && a.details.includes('weg@example.org')))
  assert.equal((await call(conn, 'GET', `/api/admin/users/${weg.id}`, userRoute, opts(s.superCookie))).status, 404)
})

test('ZAD: overzicht, concepten alleen voor medewerkers, import via beheer', async () => {
  const pub = await page(zadPage, '/zad', {})
  assert.equal(pub.status, 200)
  assert.equal((pub.html.match(/class="zcell off"/g) || []).length, 0) // Geloofsleer (1) t/m (4), niveau 3 en 4, Koranexegese (1), Hadith (1), Profetische biografie (1), Fiqh (1), Opvoeding (1), Arabisch (1), Koranexegese (2), Hadith (2), Profetische biografie (2), Fiqh (2), Opvoeding (2) en Arabisch (2) gepubliceerd
  assert.match(pub.html, /href="\/boek\/zad-n1-aqeedah\?lang=ar"/)
  const ov = await page(bookPage, '/boek/zad-n1-aqeedah', { slug: 'zad-n1-aqeedah' })
  assert.equal(ov.status, 200)
  assert.equal((ov.html.match(/class="lix-card/g) || []).length, 0) // overzicht per hoofdstuk in plaats van alle tekst; alle vier eenheden hebben een kaart
  for (const n of [1, 2, 3, 4]) assert.equal((ov.html.match(new RegExp(`class="unit-card" href="/boek/zad-n1-aqeedah/eenheid/${n}\\?lang=ar"`, 'g')) || []).length, 1, n)
  assert.equal((ov.html.match(/class="ulx"/g) || []).length, 4) // met de lessen als korte inhoudsopgave
  assert.ok(!ov.html.includes('class="chapter"'))
  assert.match((await page(bookPage, '/boek/zad-n1-aqeedah?tekst', { slug: 'zad-n1-aqeedah' })).html, /class="chapter"/) // hele tekst blijft bereikbaar
  await conn.execute("UPDATE books SET status = 'draft' WHERE slug = 'zad-n1-aqeedah'")
  const staff = await page(zadPage, '/zad?lang=nl', {}, s.adminCookie)
  assert.match(staff.html, /href="\/boek\/zad-n1-aqeedah\?lang=nl"/)
  assert.equal((await page(bookPage, '/boek/zad-n1-aqeedah', { slug: 'zad-n1-aqeedah' })).status, 404)

  const file = { book: { level: 1, subject: 'aqeedah', title_ar: 'العقيدة (١)' }, lessons: [
    { slug: '7', unit: 2, unit_title_nl: 'Afwijking', title_ar: 'أسباب الانحراف', title_nl: 'Oorzaken van afwijking', body_nl: '<p>Tekst<script>x()</script></p>',
      terms: [{ ar: 'الهوى', nl: 'begeerte', uitleg_nl: 'uitleg' }], questions: [{ type: 'mc', vraag_nl: 'Vraag?', opties: ['a', 'b'], antwoord: 0 }, { type: 'onbekend' }] }
  ], persons: [
    { slug: 'ibn-abbas', name_ar: 'عبد الله بن عباس', aliases: ['حبر الأمة', 'ترجمان القرآن'] },
    { slug: 'al-lalakai', name_ar: 'اللالكائي', name_nl: 'al-Lālakāʾī', kind: 'alim', death_hijri: 418, aliases: ['اللالكائي'], bio_nl: '<p>Bio<script>x</script></p>' }
  ] }
  assert.equal((await call(conn, 'POST', '/api/admin/import/zad', zadImport, { body: file })).status, 401)
  assert.equal((await call(conn, 'POST', '/api/admin/import/zad', zadImport, { cookie: s.adminCookie, body: { book: { level: 9, subject: 'x' }, lessons: [] } })).status, 400)
  const r = await call(conn, 'POST', '/api/admin/import/zad', zadImport, { cookie: s.adminCookie, body: file })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  assert.deepEqual([r.data.lessons, r.data.versions, r.data.terms, r.data.questions, r.data.persons, r.data.personsMerged], [1, 1, 1, 1, 1, 1])
  const [lal] = await conn.execute("SELECT p.death_hijri, v.body, v.status FROM persons p JOIN content_translations t ON t.entity_type = 'article' AND t.entity_id = p.article_id AND t.lang = 'nl' JOIN content_versions v ON v.translation_id = t.id WHERE p.slug = 'al-lalakai'")
  assert.deepEqual([Number(lal.death_hijri), lal.status, lal.body.includes('script')], [418, 'draft', false])
  const [abbas] = await conn.execute("SELECT aliases FROM persons WHERE slug = 'ibn-abbas'")
  assert.match(abbas.aliases, /ترجمان القرآن/)
  const [{ n }] = await conn.execute("SELECT COUNT(*) AS n FROM chapters c JOIN books b ON b.id = c.book_id WHERE b.slug = 'zad-n1-aqeedah'")
  assert.equal(Number(n), 24) // bestaande les 7 bijgewerkt, geen dubbele
  const [v] = await conn.execute("SELECT v.body, v.status FROM content_versions v ORDER BY v.id DESC LIMIT 1")
  assert.equal(v.status, 'draft')
  assert.ok(!v.body.includes('script'))

  // Na publicatie van boek en les: zichtbaar met eenheden en begrippen.
  await conn.execute("UPDATE books SET status = 'published' WHERE slug = 'zad-n1-aqeedah'")
  const [ch] = await conn.execute("SELECT c.id FROM chapters c JOIN books b ON b.id = c.book_id WHERE b.slug = 'zad-n1-aqeedah' AND c.slug = '7'")
  const content1 = await call(conn, 'GET', '/api/admin/content/chapter/x', content, { cookie: s.adminCookie, params: { type: 'chapter', id: String(ch.id) } })
  const vid = content1.data.langs.nl.versions.find((x) => x.status === 'draft').id // de zojuist geïmporteerde versie
  const act = (a) => call(conn, 'POST', `/api/admin/versions/${vid}/${a}`, action, { cookie: s.adminCookie, params: { id: String(vid), action: a }, body: {} })
  assert.equal((await act('submit')).status, 200)
  assert.equal((await act('approve')).status, 200)
  assert.equal((await act('publish')).status, 200)
  const lesson = await page(chapterPage, '/boek/zad-n1-aqeedah/7?lang=nl', { slug: 'zad-n1-aqeedah', chapter: '7' })
  assert.equal(lesson.status, 200)
  assert.match(lesson.html, /class="unit"[^>]*>Eenheid 2/)
  assert.match(lesson.html, /<h3>Begrippen<\/h3>/)
  assert.match(lesson.html, /studiesamenvatting/)
  assert.ok(!lesson.html.includes('class="legend"'))
  assert.match((await page(zadPage, '/zad', {})).html, /href="\/boek\/zad-n1-aqeedah\?lang=ar"/)
})

test('bibliotheek: ZAD-boeken samen onder één kop', async () => {
  const lib = await page(library, '/bibliotheek', {}, s.adminCookie)
  assert.match(lib.html, /<h2>سلسلة زاد<\/h2>/)
  assert.ok(!lib.html.includes('/boek/zad-n'))
  const admin = await call(conn, 'GET', '/api/admin/books', books, { cookie: s.adminCookie })
  const firstZad = admin.data.findIndex((b) => b.zad_level)
  assert.ok(firstZad > 0 && admin.data.slice(firstZad).every((b) => b.zad_level))
})

test('studiekaart: concept alleen als voorbeeld voor medewerkers, eigen workflow, geen HTML', async () => {
  await conn.execute("UPDATE books SET status = 'published' WHERE slug = 'zad-n1-aqeedah'")
  const path = '/boek/zad-n1-aqeedah/1?lang=nl'
  const params = { slug: 'zad-n1-aqeedah', chapter: '1' }
  const upath = '/boek/zad-n1-aqeedah/eenheid/1?lang=nl'
  const uparams = { slug: 'zad-n1-aqeedah', n: '1' }
  // Migratie 11: eenheid 1 heeft één hoofdstukkaart; de lessen tonen hun samenvatting met een verwijzing.
  for (const les of ['1', '3', '6']) {
    const html = (await page(chapterPage, `/boek/zad-n1-aqeedah/${les}?lang=nl`, { slug: 'zad-n1-aqeedah', chapter: les })).html
    assert.ok(!html.includes('class="study'), les)
    assert.match(html, /class="unit-banner" href="\/boek\/zad-n1-aqeedah\/eenheid\/1\?lang=nl"/)
  }
  // Navigatieknoppen boven en onder elke les: vorige/volgende les, boekoverzicht, eenheid en ZAD.
  const les3 = (await page(chapterPage, '/boek/zad-n1-aqeedah/3?lang=nl', { slug: 'zad-n1-aqeedah', chapter: '3' })).html
  assert.equal((les3.match(/<nav class="lnav/g) || []).length, 2)
  assert.match(les3, /class="ln-prev" rel="prev" href="\/boek\/zad-n1-aqeedah\/2\?lang=nl"><small>← Vorige les/)
  assert.match(les3, /class="ln-next" rel="next" href="\/boek\/zad-n1-aqeedah\/4\?lang=nl"><small>Volgende les →/)
  for (const href of ['/boek/zad-n1-aqeedah?lang=nl', '/boek/zad-n1-aqeedah/eenheid/1?lang=nl', '/zad?lang=nl']) assert.ok(les3.includes(`href="${href}"`), href)
  const les1Ar = (await page(chapterPage, '/boek/zad-n1-aqeedah/1', { slug: 'zad-n1-aqeedah', chapter: '1' })).html
  assert.match(les1Ar, /class="ln-prev ln-none"/)
  assert.match(les1Ar, /<small>الدرس التالي ←<\/small>/)
  assert.match((await page(chapterPage, '/boek/zad-n1-aqeedah/7?lang=nl', { slug: 'zad-n1-aqeedah', chapter: '7' })).html, /class="unit-banner" href="\/boek\/zad-n1-aqeedah\/eenheid\/2\?lang=nl"/)
  assert.match((await page(chapterPage, '/boek/zad-n1-aqeedah/24?lang=nl', { slug: 'zad-n1-aqeedah', chapter: '24' })).html, /class="unit-banner" href="\/boek\/zad-n1-aqeedah\/eenheid\/4\?lang=nl"/)
  let before = conn.queries
  const unit = await page(unitPage, upath, uparams)
  checkQueries(conn.queries - before, 'hoofdstukpagina')
  assert.equal(unit.status, 200)
  assert.match(unit.html, /class="study unit-study"/)
  for (const tab of ['overview', 'schema', 'terms', 'explain', 'keys', 'hadith', 'persons', 'review', 'quiz', 'text']) assert.match(unit.html, new RegExp(`id="st-${tab}"`))
  assert.match(unit.html, /class="kicker">Eenheid 1 · 6 lessen/)
  assert.match(unit.html, /class="dg dg-main dg-mindmap"/) // één hoofdschema voor de hele eenheid
  assert.equal((unit.html.match(/class="card hd"/g) || []).length, 13) // alle hadith uit de zes lessen
  assert.match(unit.html, /href="\/persoon\/abu-hurayra\?lang=nl"/)
  assert.match(unit.html, /class="lref" href="\/boek\/zad-n1-aqeedah\/3\?lang=nl">Les 3</) // verwijzing naar de les
  assert.match(unit.html, /archive\.org\/details\/zad-academy-books_202309\/CourseBook_Semester1_AlAqeedah\/page\/n11\//) // bronlink naar p. 11
  assert.match(unit.html, /Originele tekst/)
  const unitAr = await page(unitPage, '/boek/zad-n1-aqeedah/eenheid/1', uparams)
  assert.match(unitAr.html, /<html lang="ar" dir="rtl">/)
  assert.match(unitAr.html, /الأحاديث/)
  assert.match(unitAr.html, /class="ln-next" rel="next" href="\/boek\/zad-n1-aqeedah\/eenheid\/2\?lang=ar"><small>الوحدة التالية ←/)
  assert.ok(unitAr.html.includes('href="/zad?lang=ar"'))
  // Migratie 12: eenheid 2, 3 en 4 met hun eigen kaart, hadith en lesverwijzingen.
  for (const [n, lessen, hd, les] of [[2, 5, 15, 9], [3, 5, 10, 14], [4, 8, 3, 22]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n1-aqeedah/eenheid/${n}?lang=nl`, { slug: 'zad-n1-aqeedah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina ${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n1-aqeedah/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n1-aqeedah/eenheid/${n}`, { slug: 'zad-n1-aqeedah', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  assert.equal((await page(unitPage, '/boek/zad-n1-aqeedah/eenheid/5', { slug: 'zad-n1-aqeedah', n: '5' })).status, 404)
  // Geloofsleer (2): vijf eenheden met elk een hoofdstukkaart.
  for (const [n, lessen, hd, les] of [[1, 4, 9, 2], [2, 2, 0, 6], [3, 4, 4, 10], [4, 8, 20, 14], [5, 6, 4, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n2-aqeedah/eenheid/${n}?lang=nl`, { slug: 'zad-n2-aqeedah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina n2-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n2-aqeedah/${les}\\?lang=nl">Les ${les}<`))
  }
  // Geloofsleer (3): zes eenheden; eenheid 2 heeft maar één les.
  for (const [n, lessen, hd, les] of [[1, 2, 1, 2], [2, 1, 1, 3], [3, 2, 3, 5], [4, 12, 36, 17], [5, 3, 3, 20], [6, 4, 2, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n3-aqeedah/eenheid/${n}?lang=nl`, { slug: 'zad-n3-aqeedah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina n3-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} ${lessen === 1 ? 'les' : 'lessen'}<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n3-aqeedah/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n3-aqeedah/eenheid/${n}`, { slug: 'zad-n3-aqeedah', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Geloofsleer (4): zes eenheden; eenheid 6 heeft maar één les.
  for (const [n, lessen, hd, les] of [[1, 5, 11, 5], [2, 4, 10, 9], [3, 6, 22, 15], [4, 3, 7, 18], [5, 5, 16, 23], [6, 1, 9, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n4-aqeedah/eenheid/${n}?lang=nl`, { slug: 'zad-n4-aqeedah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina n4-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} ${lessen === 1 ? 'les' : 'lessen'}<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n4-aqeedah/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n4-aqeedah/eenheid/${n}`, { slug: 'zad-n4-aqeedah', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Koranuitleg (1): vier eenheden.
  for (const [n, lessen, hd, les] of [[1, 10, 4, 10], [2, 6, 5, 16], [3, 3, 6, 19], [4, 5, 13, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n1-tafsir/eenheid/${n}?lang=nl`, { slug: 'zad-n1-tafsir', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina tafsir1-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n1-tafsir/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n1-tafsir/eenheid/${n}`, { slug: 'zad-n1-tafsir', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Hadith (1): vier eenheden.
  for (const [n, lessen, hd, les] of [[1, 7, 12, 7], [2, 6, 10, 13], [3, 5, 14, 18], [4, 6, 12, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n1-hadith/eenheid/${n}?lang=nl`, { slug: 'zad-n1-hadith', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina hadith1-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n1-hadith/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n1-hadith/eenheid/${n}`, { slug: 'zad-n1-hadith', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Profetische biografie (1): vijf eenheden; eenheid 1 en 3 hebben maar één les.
  for (const [n, lessen, hd, les] of [[1, 1, 1, 1], [2, 2, 4, 3], [3, 1, 0, 4], [4, 8, 8, 12], [5, 12, 3, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n1-seerah/eenheid/${n}?lang=nl`, { slug: 'zad-n1-seerah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina seerah1-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} ${lessen === 1 ? 'les' : 'lessen'}<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n1-seerah/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n1-seerah/eenheid/${n}`, { slug: 'zad-n1-seerah', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Fiqh (1): zes eenheden.
  for (const [n, lessen, hd, les] of [[1, 4, 7, 4], [2, 10, 31, 14], [3, 5, 17, 19], [4, 5, 16, 24], [5, 8, 26, 32], [6, 4, 16, 36]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n1-fiqh/eenheid/${n}?lang=nl`, { slug: 'zad-n1-fiqh', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina fiqh1-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n1-fiqh/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n1-fiqh/eenheid/${n}`, { slug: 'zad-n1-fiqh', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Islamitische opvoeding (1): zes thema-eenheden van vier lessen.
  for (const [n, hd, les] of [[1, 18, 4], [2, 12, 8], [3, 25, 12], [4, 21, 16], [5, 34, 20], [6, 31, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n1-tarbiyah/eenheid/${n}?lang=nl`, { slug: 'zad-n1-tarbiyah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina tarbiyah1-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · 4 lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n1-tarbiyah/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n1-tarbiyah/eenheid/${n}`, { slug: 'zad-n1-tarbiyah', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Arabische taal (1): inleiding plus vier eenheden van het boek.
  for (const [n, hd, lessen, les] of [[1, 0, 3, 3], [2, 1, 9, 12], [3, 0, 4, 16], [4, 0, 4, 20], [5, 0, 4, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n1-arabic/eenheid/${n}?lang=nl`, { slug: 'zad-n1-arabic', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina arabic1-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n1-arabic/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n1-arabic/eenheid/${n}`, { slug: 'zad-n1-arabic', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Koranexegese (2): één eenheid per soera.
  for (const [n, hd, lessen, les] of [[1, 4, 6, 6], [2, 2, 7, 13], [3, 4, 4, 17], [4, 3, 2, 19], [5, 1, 2, 21], [6, 3, 3, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n2-tafsir/eenheid/${n}?lang=nl`, { slug: 'zad-n2-tafsir', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina tafsir2-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n2-tafsir/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n2-tafsir/eenheid/${n}`, { slug: 'zad-n2-tafsir', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Hadith (2): vier eenheden van zes lessen.
  for (const [n, hd, les] of [[1, 18, 6], [2, 13, 12], [3, 9, 18], [4, 8, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n2-hadith/eenheid/${n}?lang=nl`, { slug: 'zad-n2-hadith', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina hadith2-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · 6 lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n2-hadith/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n2-hadith/eenheid/${n}`, { slug: 'zad-n2-hadith', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Profetische biografie (2): vier eenheden.
  for (const [n, hd, lessen, les] of [[1, 27, 5, 5], [2, 32, 5, 10], [3, 40, 6, 16], [4, 40, 8, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n2-seerah/eenheid/${n}?lang=nl`, { slug: 'zad-n2-seerah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina seerah2-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n2-seerah/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n2-seerah/eenheid/${n}`, { slug: 'zad-n2-seerah', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Fiqh (2): acht eenheden.
  for (const [n, hd, lessen, les] of [[1, 33, 5, 5], [2, 26, 4, 9], [3, 34, 4, 13], [4, 23, 4, 17], [5, 32, 5, 22], [6, 14, 6, 28], [7, 10, 4, 32], [8, 9, 4, 36]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n2-fiqh/eenheid/${n}?lang=nl`, { slug: 'zad-n2-fiqh', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina fiqh2-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n2-fiqh/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n2-fiqh/eenheid/${n}`, { slug: 'zad-n2-fiqh', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Opvoeding (2): twaalf eenheden.
  for (const [n, hd, lessen, les] of [[1, 10, 2, 1], [2, 9, 2, 3], [3, 8, 3, 5], [4, 5, 1, 8], [5, 5, 2, 9], [6, 11, 1, 11], [7, 8, 2, 12], [8, 8, 2, 14], [9, 7, 3, 16], [10, 2, 3, 19], [11, 1, 2, 22], [12, 12, 1, 24]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n2-tarbiyah/eenheid/${n}?lang=nl`, { slug: 'zad-n2-tarbiyah', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina tarbiyah2-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} les(sen)?<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n2-tarbiyah/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n2-tarbiyah/eenheid/${n}`, { slug: 'zad-n2-tarbiyah', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  // Arabisch (2): drie eenheden.
  for (const [n, hd, lessen, les] of [[1, 3, 10, 1], [2, 0, 9, 11], [3, 0, 5, 20]]) {
    before = conn.queries
    const u = await page(unitPage, `/boek/zad-n2-arabic/eenheid/${n}?lang=nl`, { slug: 'zad-n2-arabic', n: String(n) })
    checkQueries(conn.queries - before, `hoofdstukpagina arabic2-${n}`)
    assert.equal(u.status, 200, n)
    assert.match(u.html, new RegExp(`class="kicker">Eenheid ${n} · ${lessen} lessen<`))
    assert.equal((u.html.match(/class="card hd"/g) || []).length, hd, n)
    assert.match(u.html, new RegExp(`class="lref" href="/boek/zad-n2-arabic/${les}\\?lang=nl">Les ${les}<`))
    assert.match((await page(unitPage, `/boek/zad-n2-arabic/eenheid/${n}`, { slug: 'zad-n2-arabic', n: String(n) })).html, /<html lang="ar" dir="rtl">/)
  }
  assert.equal((await page(unitPage, '/boek/zad-n1-aqeedah/eenheid/x', { slug: 'zad-n1-aqeedah', n: 'x' })).status, 404)
  assert.equal((await page(unitPage, '/boek/talkhis-jam-al-jawami/eenheid/1', { slug: 'talkhis-jam-al-jawami', n: '1' })).status, 404)

  // Concept: openbaar niets, medewerkers zien met ?voorbeeld de hoofdstukkaart.
  await conn.execute("UPDATE content_translations SET published_version_id = NULL, status = 'draft' WHERE entity_type = 'study'")
  await conn.execute("UPDATE content_versions v JOIN content_translations t ON t.id = v.translation_id SET v.status = 'draft' WHERE t.entity_type = 'study'")
  assert.equal((await page(unitPage, upath, uparams)).status, 404)
  assert.equal((await page(unitPage, upath + '&voorbeeld', uparams)).status, 404) // voorbeeld alleen voor medewerkers
  assert.ok(!(await page(chapterPage, path, params)).html.includes('unit-banner'))
  before = conn.queries
  const prev = await page(unitPage, upath + '&voorbeeld', uparams, s.adminCookie)
  checkQueries(conn.queries - before, 'hoofdstukpagina als voorbeeld')
  assert.match(prev.html, /class="study unit-study"/)
  assert.match(prev.html, /nog niet gepubliceerd/)

  const [ch] = await conn.execute("SELECT c.id FROM chapters c JOIN books b ON b.id = c.book_id WHERE b.slug = 'zad-n1-aqeedah' AND c.slug = '1'")
  const save = (body) => call(conn, 'POST', '/api/admin/versions', versions, { cookie: s.adminCookie, body: { entity_type: 'study', entity_id: ch.id, lang: 'nl', title: 'x', body } })
  assert.equal((await save('{geen json')).status, 400)
  assert.equal((await save({ title: 'x', diagrams: [{ type: 'onbekend' }] })).status, 400)
  const ok = await save({ title: 'Les<script>alert(1)</script> één', summary: '<b onclick="x()">kort</b>', quiz: [{ type: 'mc', q: 'V?', options: ['a', 'b'], answer: 1 }, { type: 'mc', q: 'zonder antwoord', options: ['a'], answer: 3 }] })
  assert.equal(ok.status, 200, JSON.stringify(ok.data))
  const [v] = await conn.execute('SELECT body FROM content_versions WHERE id = ?', [ok.data.id])
  const card = JSON.parse(v.body)
  assert.deepEqual([card.title, card.summary, card.quiz.length], ['Lesalert(1) één', 'kort', 1])
  const act = (a) => call(conn, 'POST', `/api/admin/versions/${ok.data.id}/${a}`, action, { cookie: s.adminCookie, params: { id: String(ok.data.id), action: a }, body: {} })
  for (const a of ['submit', 'approve', 'publish']) assert.equal((await act(a)).status, 200, a)
  const pub = await page(chapterPage, path, params)
  assert.match(pub.html, /class="study"/)
  assert.match(pub.html, /Lesalert\(1\) één/)
  assert.ok(!pub.html.includes('<script>alert'))
  assert.match(pub.html, /id="st-text"/) // de oorspronkelijke samenvatting blijft bereikbaar
  assert.ok(!(await page(chapterPage, '/boek/zad-n1-aqeedah/1', params)).html.includes('class="study"')) // Arabisch nog niet gepubliceerd
  const [{ n }] = await conn.execute("SELECT COUNT(*) AS n FROM search_index WHERE entity_type = 'study'")
  assert.equal(Number(n), 0)
})
