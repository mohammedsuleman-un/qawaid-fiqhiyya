// Maakt de PDF van een onderzoek (بحث علمي) in de vaste opmaak: node scripts/buhuth-pdf.mjs <slug> [...]
// Leest db/seed/buhuth/<slug>.json, zet de klassen om naar inline opmaak die LibreOffice begrijpt
// (vlakken als tabel met één cel) en schrijft buhuth/pdf/<slug>.pdf. Nodig: soffice en het lettertype Amiri.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const NAVY = '#16365c'; const BROWN = '#7a4a1c'; const GREEN = '#1b6e2a'; const GREY = '#4a5d73'
// Vlak met een gekleurde streep aan de rechterkant: tabel van rechts naar links met een smalle eerste cel.
const box = (bg, line) => (m, inner) => `<table dir="rtl" width="100%" cellpadding="8" cellspacing="0" style="margin:6pt 0"><tr><td width="5" bgcolor="${line}" style="background:${line}"></td><td bgcolor="${bg}" dir="rtl" style="background:${bg}">${inner}</td></tr></table>`
const P = 'dir="rtl" style="margin:0 0 5pt;line-height:150%;text-align:justify"'

export function toLibreOffice ({ title, body }) {
  let h = body
  let head = ''
  h = h.replace(/<div class="r-head">([\s\S]*?)<\/div>\n?/, (m, inner) => { head = inner; return '' })
  h = h.replace(/<p class="r-pdf">[\s\S]*?<\/p>\n?/, '')
  head = head.replace(/<p class="r-sub">/g, `<p dir="rtl" align="center" style="font-size:14pt;margin:0 0 3pt">`)
    .replace(/<p class="r-by">/g, `<p dir="rtl" align="center" style="font-size:13pt;font-weight:bold;color:${NAVY};margin:4pt 0 0">`)
    .replace(/<p class="r-names">([\s\S]*?)<\/p>/g, (m, inner) => `<p dir="rtl" align="center" style="font-size:13pt;font-weight:bold;margin:2pt 0 0">${[...inner.matchAll(/<span>([\s\S]*?)<\/span>/g)].map((x) => x[1]).join('&nbsp;&nbsp;·&nbsp;&nbsp;')}</p>`)
    .replace(/<p class="r-date">/g, '<p dir="rtl" align="center" style="font-size:11pt;color:#5b6965;margin:4pt 0 0">')
  h = h.replace(/<div class="r-abstract">([\s\S]*?)<\/div>/g, box('#eef3f9', '#eef3f9'))
    .replace(/<div class="r-box">([\s\S]*?)<\/div>/g, box('#eef3f9', NAVY))
    .replace(/<div class="r-nass">([\s\S]*?)<\/div>/g, box('#f0f6f1', GREEN))
    .replace(/<div class="r-qawl">([\s\S]*?)<\/div>/g, box('#faf4ea', '#a8670f'))
    .replace(/<h2>/g, `<h2 dir="rtl" align="right" style="font-family:Amiri;font-size:18pt;color:${NAVY};border-bottom:1.5pt solid ${NAVY};margin:16pt 0 6pt;padding-bottom:2pt">`)
    .replace(/<h3>/g, `<h3 dir="rtl" align="right" style="font-family:Amiri;font-size:15pt;color:${BROWN};margin:12pt 0 4pt">`)
    .replace(/<h4>/g, `<h4 dir="rtl" align="right" style="font-family:Amiri;font-size:13.5pt;color:${BROWN};margin:10pt 0 3pt">`)
    .replace(/<p class="r-src">/g, '<p dir="rtl" style="font-size:10.5pt;color:#5b6965;margin:2pt 0 0">')
    .replace(/<p class="r-label">/g, `<p dir="rtl" style="font-weight:bold;color:${NAVY};margin:8pt 0 4pt">`)
    .replace(/<p class="r-note">/g, '<p dir="rtl" style="color:#5b6965;font-size:12pt;margin:4pt 0">')
    .replace(/<p class="r-end">/g, '<p dir="rtl" align="center" style="font-weight:bold;margin-top:16pt">')
    .replace(/<p>/g, `<p ${P}>`)
    .replace(/<li>/g, '<li dir="rtl" style="margin-bottom:3pt;line-height:150%;text-align:justify">')
    .replace(/<(ul|ol)( class="r-refs")?>/g, '<$1 dir="rtl">')
    .replace(/<span class="ayah">/g, `<span style="color:${GREEN};font-weight:bold;font-size:108%">`)
    .replace(/<span class="r-hadith">/g, `<span style="color:${BROWN};font-weight:bold">`)
    .replace(/<span class="r-quote">/g, `<span style="color:${GREY}">`)
    .replace(/<table class="r-tbl">/g, '<table dir="rtl" width="100%" border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;border:0.75pt solid #b9c6c2;margin:6pt 0;font-size:12pt">')
    .replace(/<th>/g, `<th bgcolor="${NAVY}" dir="rtl" style="background:${NAVY};color:#ffffff;font-weight:normal"><font color="#ffffff">`).replace(/<\/th>/g, '</font></th>')
    .replace(/<td>/g, '<td dir="rtl" valign="top">')
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>${title}</title>
<style>@page{size:A4;margin:2cm 2cm} body{font-family:Amiri;font-size:14pt;direction:rtl} p,li,td,th,h1,h2,h3,h4{font-family:Amiri}</style></head>
<body dir="rtl">
<p dir="rtl" align="center" style="font-size:10.5pt;color:#b5873f;margin:0 0 4pt">بحث علمي · النبع الصافي</p>
<h1 dir="rtl" align="center" style="font-family:Amiri;font-size:24pt;color:${NAVY};margin:0 0 6pt">${title}</h1>
${head}
<hr style="border:0;border-top:2pt solid ${NAVY};margin:10pt 0 12pt">
${h}
</body></html>`
}

if (process.argv[1] && process.argv[1].endsWith('buhuth-pdf.mjs')) {
  const root = new URL('..', import.meta.url).pathname
  mkdirSync(join(root, 'buhuth/pdf'), { recursive: true })
  for (const slug of process.argv.slice(2)) {
    const p = JSON.parse(readFileSync(join(root, `db/seed/buhuth/${slug}.json`), 'utf8'))
    const dir = join(tmpdir(), 'buhuth-' + slug)
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${slug}.html`), toLibreOffice(p))
    execFileSync('soffice', ['--headless', '--convert-to', 'pdf:writer_web_pdf_Export', '--outdir', dir, join(dir, `${slug}.html`)], { stdio: 'inherit' })
    renameSync(join(dir, `${slug}.pdf`), join(root, `buhuth/pdf/${slug}.pdf`))
    console.log('buhuth/pdf/' + slug + '.pdf')
  }
}
