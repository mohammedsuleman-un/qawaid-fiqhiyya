// القواعد الفقهية: titels zonder losse leestekens (wens Mohammed, 7 dec 2026): geen [ ], geen dubbele punt
// of punt aan het eind. Opmerkingen tussen haakjes in een titel staan nu als kantnotitie onder de kop.
// Werkt titel, tekst en zoekindex van elk hoofdstuk bij.
import { blocksToChapters } from '../../lib/chapters.js'
import { searchText } from '../../lib/content.js'
import { stripTags } from '../../lib/db.js'
import qawaid from '../seed/qawaid/boek.js'

const SLUG = 'al-qawaid-al-fiqhiyya'

export default {
  id: 190,
  name: 'qawaid-schone-titels',
  up: [async (conn) => {
    const rows = await conn.execute(`SELECT t.id AS tid, t.title, v.id AS vid FROM chapters c JOIN books b ON b.id = c.book_id
      JOIN content_translations t ON t.entity_type = 'chapter' AND t.entity_id = c.id AND t.lang = 'ar'
      JOIN content_versions v ON v.id = t.published_version_id
      WHERE b.slug = ? ORDER BY c.position`, [SLUG])
    const chapters = blocksToChapters(qawaid.blocks).map((c) => ({ ...c, title: stripTags(c.title).trim() }))
    if (!rows.length || rows.every((r, i) => r.title === chapters[i]?.title)) return // al schoon (nieuwe database)
    if (chapters.length !== rows.length) throw new Error(`qawaid: ${rows.length} hoofdstukken, seed ${chapters.length}`)
    const when = (n) => Array(n).fill('WHEN ? THEN ?').join(' ')
    const ins = (n) => Array(n).fill('?').join(',')
    await conn.execute(`UPDATE content_translations SET title = CASE id ${when(rows.length)} END WHERE id IN (${ins(rows.length)})`,
      [...rows.flatMap((r, i) => [r.tid, chapters[i].title]), ...rows.map((r) => r.tid)])
    await conn.execute(`UPDATE content_versions SET body = CASE id ${when(rows.length)} END, title = CASE id ${when(rows.length)} END
      WHERE id IN (${ins(rows.length)})`,
      [...rows.flatMap((r, i) => [r.vid, chapters[i].body]), ...rows.flatMap((r, i) => [r.vid, chapters[i].title]), ...rows.map((r) => r.vid)])
    await conn.execute(`UPDATE search_index SET plain = CASE translation_id ${when(rows.length)} END WHERE translation_id IN (${ins(rows.length)})`,
      [...rows.flatMap((r, i) => [r.tid, searchText(chapters[i].title, chapters[i].body)]), ...rows.map((r) => r.tid)])
  }],
  down: []
}
