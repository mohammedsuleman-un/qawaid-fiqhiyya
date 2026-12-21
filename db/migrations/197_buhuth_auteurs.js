// بحوث علمية (Mohammed, 21 dec 2026): de schrijvers onder «مناط إثبات الأهلة»: كتبه طلبة معهد ابن القيم
// (هشام جحفة، سعيد أكوح، المدني أفلاح، يوسف أبو وائل). Zet de gepubliceerde tekst gelijk aan de seed.
import { indexTranslation } from '../../lib/content.js'
import { sanitizeHtml } from '../../lib/sanitize.js'

const SLUG = 'manat-ithbat-al-ahilla'

export default {
  id: 197,
  name: 'buhuth-auteurs',
  up: [async (conn, { asset } = {}) => {
    if (!asset) throw new Error('Migratie 197 heeft asset() nodig om db/seed/buhuth te lezen')
    const p = await asset(`/db/seed/buhuth/${SLUG}.json`)
    const [row] = await conn.execute(`SELECT t.*, v.id AS vid, v.body FROM content_translations t JOIN articles a ON a.id = t.entity_id
      JOIN content_versions v ON v.id = t.published_version_id WHERE t.entity_type = 'article' AND t.lang = 'ar' AND a.slug = ?`, [SLUG])
    if (!row || row.body.includes('r-names')) return
    const body = sanitizeHtml(p.body)
    await conn.execute('UPDATE content_versions SET body = ? WHERE id = ?', [body, row.vid])
    await indexTranslation(conn, row, { title: row.title, body })
  }],
  down: []
}
