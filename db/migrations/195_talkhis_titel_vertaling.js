// Vervolg op migratie 194 (Mohammed, 13 dec 2026): de site toont de titel uit book_translations, niet uit
// books.title. Ook daar wordt تلخيص جمع الجوامع nu تلخيص شرح جمع الجوامع.
export default {
  id: 195,
  name: 'talkhis-titel-vertaling',
  up: [async (conn) => {
    await conn.execute(`UPDATE book_translations bt JOIN books b ON b.id = bt.book_id SET bt.title = ?
      WHERE b.slug = 'talkhis-jam-al-jawami' AND bt.title = ?`, ['تلخيص شرح جمع الجوامع', 'تلخيص جمع الجوامع'])
  }],
  down: []
}
