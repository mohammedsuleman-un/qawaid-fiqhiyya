// Mohammed (13 dec 2026): de titel van تلخيص جمع الجوامع wordt تلخيص شرح جمع الجوامع. Boektitel en PDF-pad
// in books, en het bronlabel in de gepubliceerde hoofdstukkaarten (ar en nl). Het adres (slug) blijft gelijk.
const OLD = 'تلخيص جمع الجوامع'
const NEW = 'تلخيص شرح جمع الجوامع'
const CARD = [['مذكرات تلخيص جمع الجوامع للسبكي', 'مذكرات تلخيص شرح جمع الجوامع للسبكي'],
  ['Notities bij Talkhīs Jamʿ al-Jawāmiʿ (as-Subkī)', 'Notities bij Talkhīs Sharḥ Jamʿ al-Jawāmiʿ (as-Subkī)']]

export default {
  id: 194,
  name: 'talkhis-titel-sharh',
  up: [async (conn) => {
    await conn.execute(`UPDATE books SET title = ?, pdf = ? WHERE slug = 'talkhis-jam-al-jawami' AND title = ?`,
      [NEW, `/talkhis-jam-al-jawami/${NEW}.pdf`, OLD])
    for (const [from, to] of CARD) {
      await conn.execute(`UPDATE content_versions v JOIN content_translations t ON t.id = v.translation_id
        SET v.body = REPLACE(v.body, ?, ?) WHERE t.entity_type = 'study' AND v.body LIKE ?`, [from, to, `%${from}%`])
    }
  }],
  down: []
}
