// الوجيز من باب القياس (Mohammed, 7 dec 2026): zijn handgeschreven notities over أصول الفقه, vanaf القياس
// (مسالك العلة، الأدلة المختلف فيها، الأحكام الشرعية التكليفية والوضعية، الحاكم، المحكوم عليه، الدلالات).
// Gepubliceerd onder Usul al-fiqh, één hoofdstuk per roze kop. Het schrift heeft geen paginanummers:
// de nummers volgen de volgorde van zijn PDF (32 bladzijden). Plakbriefjes staan als div.note.
// De tekst staat in db/seed/wajiz/boek.json en wordt als asset gelezen (bundel zit aan de limiet).
import { importChapters } from './003_inhoud.js'

export const SLUG = 'al-wajiz-min-bab-al-qiyas'
const DESC = 'مذكرات في أصول الفقه من باب القياس: مسالك العلة، والأدلة المختلف فيها، والأحكام التكليفية والوضعية، والحاكم والمحكوم عليه، والدلالات، مع ملف PDF.'
const DESC_NL = 'Aantekeningen over uṣūl al-fiqh vanaf het hoofdstuk over qiyās: de wegen naar de ʿilla, de omstreden bronnen, de geboden en de voorwaardelijke regels, al-ḥākim en al-maḥkūm ʿalayh, en de dalālāt. Met PDF.'

export default {
  id: 189,
  name: 'wajiz-qiyas',
  up: [async (conn, { asset } = {}) => {
    if (!asset) throw new Error('Migratie 189 heeft asset() nodig om db/seed/wajiz/boek.json te lezen')
    const wajiz = await asset('/db/seed/wajiz/boek.json')
    await conn.execute(`INSERT IGNORE INTO books (slug, title, subtitle, pdf, status, category_id, language, access_level, author, summarizer)
      SELECT ?, ?, ?, ?, 'published', (SELECT id FROM categories WHERE slug = 'usul-al-fiqh'), 'ar', 'public', '', ''`,
    [SLUG, wajiz.book.title, wajiz.book.subtitle, wajiz.book.pdf])
    const [book] = await conn.execute('SELECT id FROM books WHERE slug = ?', [SLUG])
    const bookId = Number(book.id)
    await conn.execute("UPDATE books SET status = 'published', category_id = (SELECT id FROM categories WHERE slug = 'usul-al-fiqh') WHERE id = ?", [bookId])
    await conn.execute(`INSERT IGNORE INTO book_translations (book_id, lang, title, subtitle, description) VALUES
      (?, 'ar', ?, ?, ?), (?, 'nl', ?, ?, ?)`,
    [bookId, wajiz.book.title, wajiz.book.subtitle, DESC,
      bookId, 'Al-Wajīz – vanaf het hoofdstuk over qiyās', 'Aantekeningen over uṣūl al-fiqh', DESC_NL])
    await conn.execute('INSERT IGNORE INTO book_institutes (book_id, institute_id) SELECT ?, id FROM institutes WHERE id = 1', [bookId])
    const [{ n }] = await conn.execute('SELECT COUNT(*) AS n FROM chapters WHERE book_id = ?', [bookId])
    if (Number(n) === 0) await importChapters(conn, bookId, wajiz.blocks)
  }],
  down: [
    `DELETE FROM book_institutes WHERE book_id IN (SELECT id FROM books WHERE slug = '${SLUG}')`,
    `UPDATE books SET status = 'draft' WHERE slug = '${SLUG}'`
  ]
}
