// تلخيص جمع الجوامع: alles wat in de handgeschreven notities in zwarte inkt staat, is tekst van
// المصنِّف (wens Mohammed, 6 dec 2026). Die stukken staan nu in de seed als <span class="mt">.
// Werkt de gepubliceerde hoofdstukken bij door per alinea de oude HTML (zonder mt) te vervangen door
// de nieuwe. Alinea's die intussen in het beheer zijn aangepast, worden overgeslagen. De zichtbare
// tekst verandert niet, dus de zoekindex en het hadith-register blijven gelijk.
import { blockToHtml } from '../../lib/chapters.js'
import blocks from '../seed/talkhis/musannif.js'

const SLUG = 'talkhis-jam-al-jawami'
export const stripMt = (html) => html.replace(/<span class="mt">([^<]*)<\/span>/g, '$1')

export function addMt (body, blocks) {
  let out = body
  for (const b of blocks) {
    if (b.kind === 'heading') continue
    const before = blockToHtml({ ...b, html: stripMt(b.html) })
    const i = out.indexOf(before)
    if (i >= 0) out = out.slice(0, i) + blockToHtml(b) + out.slice(i + before.length)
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
    const changed = rows.map((r) => ({ vid: r.vid, body: addMt(r.body, blocks) })).filter((r, i) => r.body !== rows[i].body)
    if (!changed.length) return // nieuwe database: al met mt uit de seed
    const when = Array(changed.length).fill('WHEN ? THEN ?').join(' ')
    await conn.execute(`UPDATE content_versions SET body = CASE id ${when} END WHERE id IN (${changed.map(() => '?').join(',')})`,
      [...changed.flatMap((r) => [r.vid, r.body]), ...changed.map((r) => r.vid)])
  }],
  down: []
}
