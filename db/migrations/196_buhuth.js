// بحوث علمية (Mohammed, 20 dec 2026): de eerste twee onderzoeken uit zijn map بواحث علمية, gepubliceerd
// als artikelen van de soort 'research' (lijst op /buhuth). Tekst in db/seed/buhuth/<slug>.json (asset).
import { ensureTranslation, insert, indexTranslation } from '../../lib/content.js'
import { sanitizeHtml } from '../../lib/sanitize.js'

export default {
  id: 196,
  name: 'buhuth',
  up: [async (conn, { asset } = {}) => {
    if (!asset) throw new Error('Migratie 196 heeft asset() nodig om db/seed/buhuth te lezen')
    const slugs = await asset('/db/seed/buhuth/index.json')
    for (const slug of slugs) {
      const p = await asset(`/db/seed/buhuth/${slug}.json`)
      await conn.execute(`INSERT IGNORE INTO articles (slug, kind, category_id, access_level)
        SELECT ?, 'research', (SELECT id FROM categories WHERE slug = ?), 'public'`, [p.slug, p.category])
      const [a] = await conn.execute('SELECT id FROM articles WHERE slug = ?', [p.slug])
      const tr = await ensureTranslation(conn, 'article', Number(a.id), 'ar', p.title)
      if (tr.published_version_id) continue
      const body = sanitizeHtml(p.body)
      const vid = await insert(conn, `INSERT INTO content_versions (translation_id, title, body, reason, status, published_at)
        VALUES (?, ?, ?, ?, 'published', NOW())`, [tr.id, p.title, body, 'بحث علمي من Mohammed (20 dec 2026)'])
      await conn.execute("UPDATE content_translations SET published_version_id = ?, title = ?, status = 'published' WHERE id = ?", [vid, p.title, tr.id])
      await indexTranslation(conn, tr, { title: p.title, body })
    }
  }],
  down: [async (conn) => {
    const rows = await conn.execute(`SELECT t.id FROM content_translations t JOIN articles a ON a.id = t.entity_id
      WHERE t.entity_type = 'article' AND a.slug IN ('manat-ithbat-al-ahilla', 'awd-al-hukm-al-mansukh')`)
    for (const r of rows) {
      await conn.execute('DELETE FROM search_index WHERE translation_id = ?', [r.id])
      await conn.execute('DELETE FROM content_versions WHERE translation_id = ?', [r.id])
      await conn.execute('DELETE FROM content_translations WHERE id = ?', [r.id])
    }
    await conn.execute("DELETE FROM articles WHERE slug IN ('manat-ithbat-al-ahilla', 'awd-al-hukm-al-mansukh')")
  }]
}
