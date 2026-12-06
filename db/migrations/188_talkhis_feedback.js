// تلخيص جمع الجوامع: correcties die Mohammed op 6 dec 2026 via de feedbackknop gaf (feedback 30001–30013).
// Vervangt de tekst in de gepubliceerde hoofdstukken en werkt de zoekindex bij. Een vervanging die
// niet (meer) voorkomt, wordt overgeslagen; in een nieuwe database staat de tekst al goed in de seed.
import { searchText } from '../../lib/content.js'

const SLUG = 'talkhis-jam-al-jawami'
export const FIXES = [
  [
    "على غير مراد الأمر",
    "على غير مراد الآمر"
  ],
  [
    "تضعف دلالة من التحريم",
    "تضعف دلالته من التحريم"
  ],
  [
    "في صهيب قادحاً له",
    "في صهيب مادحاً له"
  ],
  [
    "<span class=\"mt\">للظرفيتين</span>",
    "<span class=\"mt\">للظرفيين</span>"
  ],
  [
    "وتَرِدُ للاستثناء",
    "وندر للاستثناء"
  ],
  [
    "الأخير. صاحب الألفية",
    "الأخير هو صاحب الألفية"
  ],
  [
    "على معنيها،",
    "على معنييها،"
  ],
  [
    "وهذا رأي المصنف",
    "وهذا راجح المصنف"
  ],
  [
    "الأسود بن علان",
    "الأسود بن فلان"
  ],
  [
    "عِلم وتعلم",
    "عِلم وعالم"
  ],
  [
    "والتالي تنطي[؟]",
    "والتالي تنظر"
  ],
  [
    "(العين[؟] الجامع[؟])",
    "(الغيث الهامع)"
  ],
  [
    "صاحبين[؟] الإمام",
    "مساجين الإمام"
  ]
]

export default {
  id: 188,
  name: 'talkhis-feedback-6dec',
  up: [async (conn) => {
    const rows = await conn.execute(`SELECT t.id AS tid, t.title, v.id AS vid, v.body FROM chapters c JOIN books b ON b.id = c.book_id
      JOIN content_translations t ON t.entity_type = 'chapter' AND t.entity_id = c.id AND t.lang = 'ar'
      JOIN content_versions v ON v.id = t.published_version_id
      WHERE b.slug = ? ORDER BY c.position`, [SLUG])
    const changed = []
    for (const r of rows) {
      let body = r.body
      for (const [from, to] of FIXES) body = body.split(from).join(to)
      if (body !== r.body) changed.push({ ...r, body })
    }
    if (!changed.length) return
    const when = Array(changed.length).fill('WHEN ? THEN ?').join(' ')
    const ins = changed.map(() => '?').join(',')
    await conn.execute(`UPDATE content_versions SET body = CASE id ${when} END WHERE id IN (${ins})`,
      [...changed.flatMap((r) => [r.vid, r.body]), ...changed.map((r) => r.vid)])
    await conn.execute(`UPDATE search_index SET plain = CASE translation_id ${when} END WHERE translation_id IN (${ins})`,
      [...changed.flatMap((r) => [r.tid, searchText(r.title, r.body)]), ...changed.map((r) => r.tid)])
  }],
  down: []
}
