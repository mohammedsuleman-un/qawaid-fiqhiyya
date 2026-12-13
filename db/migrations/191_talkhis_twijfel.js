// تلخيص جمع الجوامع: antwoorden van Mohammed op de twijfelgevallen (13 dec 2026): potloodglossen
// (الصعبة) p9 en (الباقلاني) p45 toegevoegd, للمعتزلة → للأشاعرة op p37, en de zijdelingse
// فائدة-notitie op p118 (met موافقتهم) opgenomen. Vervangt in de gepubliceerde hoofdstukken en werkt
// de zoekindex bij; een vervanging die niet (meer) voorkomt, wordt overgeslagen.
// 13 dec (later): bron p118 door Mohammed aangevuld als «حسن البخاري»; in bestaande databases doet migratie 193 dat.
import { searchText } from '../../lib/content.js'

const SLUG = 'talkhis-jam-al-jawami'
export const FIXES = [
  [
    "يخرج ما تغير إلى صعوبة أو مشقة. <span class=\"le\">مثاله</span> ←",
    "يخرج ما تغير إلى صعوبة أو مشقة. <span class=\"le\">مثاله</span> (الصعبة) ←"
  ],
  [
    "خلافاً للمعتزلة، يرون أن صفات الله",
    "خلافاً للأشاعرة، يرون أن صفات الله"
  ],
  [
    "<span class=\"mt\">وعن الشافعي والقاضي أبي بكر والمعتزلة حقيقة</span>",
    "<span class=\"mt\">وعن الشافعي والقاضي أبي بكر</span> (الباقلاني) <span class=\"mt\">والمعتزلة حقيقة</span>"
  ],
  [
    "<div class=\"side\">(البيع مبني على المكايسة والمشاحة والنكاح مبني على المكارمة والمسامحة)</div>",
    "<div class=\"side\">(البيع مبني على المكايسة والمشاحة والنكاح مبني على المكارمة والمسامحة)</div>\n<div class=\"side\"><b class=\"lbl\">فائدة</b>: بن قدامة في الروضة والطوفي في البلبل لم يُحققا فنسبا للأحناف خلافهم مطلقاً في صورة اتحاد السبب والحكم. والظاهر موافقتهم إن كان التعلق بالحكم، وإنما خالفوا فيما تعلق بالسبب فقط. (حسن البخاري).</div>"
  ]
]

export default {
  id: 191,
  name: 'talkhis-twijfel-13dec',
  up: [async (conn) => {
    const rows = await conn.execute(`SELECT t.id AS tid, t.title, v.id AS vid, v.body FROM chapters c JOIN books b ON b.id = c.book_id
      JOIN content_translations t ON t.entity_type = 'chapter' AND t.entity_id = c.id AND t.lang = 'ar'
      JOIN content_versions v ON v.id = t.published_version_id
      WHERE b.slug = ? ORDER BY c.position`, [SLUG])
    const changed = []
    for (const r of rows) {
      let body = r.body
      for (const [from, to] of FIXES) if (!body.includes(to)) body = body.split(from).join(to)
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
