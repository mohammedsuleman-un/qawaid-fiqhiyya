// تلخيص جمع الجوامع: alles wat in de handgeschreven notities in zwarte inkt staat, is tekst van
// المصنِّف (wens Mohammed, 6 dec 2026). Die stukken staan in de seed als <span class="mt">.
// Deze migratie zet ze ook in de gepubliceerde hoofdstukken. Om de functions-bundel klein te houden
// (Cloudflare-limiet ~25 MiB, de bundel zat er vlak onder) staat in db/seed/talkhis/musannif.js
// alleen per alinea het begin van de oude HTML en de posities van de stukken. Een alinea die
// intussen is aangepast (begin of tekst klopt niet) of al mt heeft, wordt overgeslagen.
// De zichtbare tekst verandert niet, dus zoekindex en hadith-register blijven gelijk.
import entries from '../seed/talkhis/musannif.js'

const SLUG = 'talkhis-jam-al-jawami'
const OPEN = { p: ['<p>', '</p>'], c: ['<p class="cont">', '</p>'], s: ['<div class="sharh">\n', '</div>'], d: ['<div class="side">', '</div>'] }

export function addMt (body, list = entries) {
  let out = body
  for (const [kind, start, parts] of list) {
    const [open, close] = OPEN[kind]
    const at = out.indexOf(open + start)
    if (at < 0) continue
    const from = at + open.length
    const end = out.indexOf(close, from)
    const para = out.slice(from, end < 0 ? undefined : end)
    if (para.includes('class="mt"') || !parts.every(([pos, s]) => para.startsWith(s, pos))) continue
    let next = para
    for (const [pos, s] of [...parts].reverse()) next = next.slice(0, pos) + `<span class="mt">${s}</span>` + next.slice(pos + s.length)
    out = out.slice(0, from) + next + out.slice(from + para.length)
  }
  return out
}

export default {
  id: 187,
  name: 'talkhis-musannif',
  up: [async (conn) => {
    const rows = await conn.execute(`SELECT v.id AS vid, v.body FROM chapters c JOIN books b ON b.id = c.book_id
      JOIN content_translations t ON t.entity_type = 'chapter' AND t.entity_id = c.id AND t.lang = 'ar'
      JOIN content_versions v ON v.id = t.published_version_id
      WHERE b.slug = ? ORDER BY c.position`, [SLUG])
    const changed = rows.map((r) => ({ vid: r.vid, body: addMt(r.body) })).filter((r, i) => r.body !== rows[i].body)
    if (!changed.length) return // nieuwe database: al met mt uit de seed
    const when = Array(changed.length).fill('WHEN ? THEN ?').join(' ')
    await conn.execute(`UPDATE content_versions SET body = CASE id ${when} END WHERE id IN (${changed.map(() => '?').join(',')})`,
      [...changed.flatMap((r) => [r.vid, r.body]), ...changed.map((r) => r.vid)])
  }],
  down: []
}
