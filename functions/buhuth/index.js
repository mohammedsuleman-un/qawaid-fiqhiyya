// GET /buhuth?lang=ar|nl: wetenschappelijke onderzoeken (بحوث علمية). Elk onderzoek is een artikel
// van de soort 'research' (Beheer > Artikelen) en staat zelf op /artikel/<slug>.
import { db } from '../../lib/db.js'
import { viewer, isStaff, pickLang, listResearch } from '../../lib/library.js'
import { renderResearch } from '../../lib/render.js'
import { page } from '../../lib/pages.js'

export async function onRequestGet ({ request, env }) {
  const conn = db(env)
  const lang = pickLang(request)
  const staff = isStaff(await viewer(conn, request))
  return page(renderResearch({ lang, items: await listResearch(conn, lang, { staff }) }), staff)
}
