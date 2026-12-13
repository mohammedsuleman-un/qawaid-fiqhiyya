// تلخيص جمع الجوامع: tweede ronde correcties die Mohammed op 13 dec 2026 via de feedbackknop gaf (feedback 30014–90010).
// Vervangt de tekst in de gepubliceerde hoofdstukken en werkt de zoekindex bij. Een vervanging die
// niet (meer) voorkomt, wordt overgeslagen; in een nieuwe database staat de tekst al goed in de seed.
import { searchText } from '../../lib/content.js'

const SLUG = 'talkhis-jam-al-jawami'
export const FIXES = [
  [
    "أُثبت إشتراط",
    "أثبت إشتراط"
  ],
  [
    "ليعبر عما في الضمير</span>: <span class=\"mt\">ح</span>",
    "ليعبر عما في الضمير</span>:"
  ],
  [
    "على قول لآمدي.",
    "على قول الآمدي."
  ],
  [
    "عند التعارض بعض النظر",
    "عند التعارض بغض النظر"
  ],
  [
    "وجده مغشيا عنه",
    "وجده مغشيا عليه"
  ],
  [
    "ومنع الشافعية تسميته",
    "ومنع الشافعي تسميته"
  ],
  [
    "وقيل إن سبق الكل",
    "وقيل إن سيق الكل"
  ],
  [
    "ومن قتل مؤمناً متعمداً فتحرير",
    "ومن قتل مؤمناً خطأً فتحرير"
  ],
  [
    "\"وليحذر الذين يخالفون",
    "\"فليحذر الذين يخالفون"
  ],
  [
    "فرع عما وقوع",
    "فرع عن وقوع"
  ],
  [
    "الأول يفيد معنى جديداً",
    "الأول لا يفيد معنى جديداً"
  ],
  [
    "بحيث يأثم من بادر",
    "بحيث لا يأثم من بادر"
  ],
  [
    "أي القول بالتوقف هو الراجح",
    "أي القول بالتوقيف هو الراجح"
  ],
  [
    "قول الجمهول",
    "قول الجمهور"
  ],
  [
    "فعل متعدي يقتضي",
    "فعل متعد يقتضي"
  ],
  [
    "والصوم مما يحول من النيابة",
    "والصوم على قول من النيابة"
  ],
  [
    "أمر عبده أن نكرم",
    "أمر عبده أن يكرم"
  ]
]

export default {
  id: 192,
  name: 'talkhis-feedback-13dec',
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
