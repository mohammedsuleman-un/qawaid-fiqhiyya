// HTML voor de openbare site: bibliotheek, leespagina's van boeken en hoofdstukken,
// artikelen. Opmaak in /assets/site.css en /assets/book.css, gedrag in /assets/book.js.
// Teksten worden al bij het opslaan opgeschoond (lib/sanitize.js), dus hier niet nog eens:
// dat scheelt rekentijd bij een heel boek.
import { stripTags } from './db.js'
import { renderStudy } from './render-study.js'

// Versie van css/js: verandert bij elke wijziging aan de opmaak, zodat telefoons niet een oude
// kopie uit hun cache combineren met een nieuwe pagina (Cloudflare laat browsers 4 uur cachen).
export const ASSET_V = '20261221a'
const asset = (f) => `/assets/${f}?v=${ASSET_V}`

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const T = {
  ar: {
    site: 'النبع الصافي', library: 'المكتبة', search: 'ابحث في المكتبة…', searchBook: 'ابحث في النص…', all: 'الكل',
    books: 'الكتب', results: 'نتائج البحث', none: 'لا توجد نتائج', page: 'صفحة', author: 'المؤلف', summarizer: 'الملخِّص', pdf: 'تحميل PDF',
    chapters: 'الفصول', prev: 'السابق', next: 'التالي', whole: 'الكتاب كاملاً', notTranslated: 'هذا الفصل غير متوفر بالعربية بعد.',
    readOther: 'اقرأ النسخة الهولندية', feedback: 'ملاحظة أو تصحيح', draft: 'مسودة (للمشرفين فقط)', empty: 'لا توجد كتب بعد في هذا التصنيف.',
    legend: '<span class="ayah">الآية</span> · <span class="hadith">الحديث</span> · <span>المصنِّف</span> · <span class="sharh-l">الشارح</span> · <span class="le">مثاله</span> · <span class="lm">مسألة / حكمه</span>',
    share: 'رابط الفصل', translated: (n) => `${n} فصل مترجم إلى الهولندية`, tagline: 'مكتبة إسلامية بالعربية والهولندية'
  },
  nl: {
    site: 'De Zuivere Bron', library: 'Bibliotheek', search: 'Zoek in de bibliotheek…', searchBook: 'Zoek in de tekst…', all: 'Alles',
    books: 'Boeken', results: 'Zoekresultaten', none: 'Geen resultaten', page: 'pagina', author: 'Auteur', summarizer: 'Samenvatting door', pdf: 'PDF downloaden',
    chapters: 'Hoofdstukken', prev: 'Vorige', next: 'Volgende', whole: 'Hele boek', notTranslated: 'Dit hoofdstuk is nog niet in het Nederlands vertaald.',
    readOther: 'Lees de Arabische tekst', feedback: 'Feedback of correctie', draft: 'Concept (alleen zichtbaar voor medewerkers)', empty: 'Nog geen boeken in deze categorie.',
    legend: '', share: 'Link naar dit hoofdstuk', translated: (n) => `${n} hoofdstukken in het Nederlands`, tagline: 'Islamitische bibliotheek in het Arabisch en Nederlands'
  }
}

const otherLang = (lang) => (lang === 'ar' ? 'nl' : 'ar')
const withLang = (path, lang) => path + (path.includes('?') ? '&' : '?') + 'lang=' + lang
const bookTitle = (b, lang) => (b.zad_level ? b['title_' + lang] : '') || b.title_ar || b.title_nl || b.slug
const bookSub = (b, lang) => (b.zad_level ? b['subtitle_' + lang] || (lang === 'ar' ? '' : b.subtitle_ar) : b.subtitle_ar) || ''

function shell ({ lang, title, body, bodyClass = '', extraHead = '' }) {
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${lang === 'ar' ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<link rel="icon" href="/favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Amiri:ital,wght@0,400;0,700;1,400&family=IBM+Plex+Sans+Arabic:wght@400;500;600&display=swap">
<link rel="stylesheet" href="${asset('book.css')}">
<link rel="stylesheet" href="${asset('site.css')}">
<meta name="color-scheme" content="light dark">
<script>document.documentElement.classList.add('js');try{var z=localStorage.getItem('zb:fsr');if(z)document.documentElement.style.setProperty('--fsr',z);var h=localStorage.getItem('zb:theme');if(h)document.documentElement.setAttribute('data-theme',h)}catch(e){}try{document.cookie='zb_lang='+document.documentElement.lang+';path=/;max-age=31536000;samesite=lax'}catch(e){}</script>
${extraHead}</head>
<body class="${bodyClass}" data-lang="${lang}">
${body}
<script src="${asset('reader.js')}" defer></script>
<script src="${asset('theme.js')}" defer></script>
<script src="${asset('feedback.js')}" defer></script>
</body>
</html>
`
}

// Taalkeuze als knop NL | AR; de huidige taal licht op.
const langSwitch = (path, lang) =>
  `<span class="langseg" role="group" aria-label="Taal / اللغة">${['nl', 'ar'].map((l) => `<a href="${esc(withLang(path, l))}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="true"' : ''} title="${l === 'nl' ? 'Nederlands' : 'العربية'}">${l.toUpperCase()}</a>`).join('')}</span>`

const NAV = [
  ['/bibliotheek', { ar: 'المكتبة', nl: 'Bibliotheek' }],
  ['/buhuth', { ar: 'بحوث علمية', nl: 'Onderzoeken' }],
  ['/hadith', { ar: 'الأحاديث', nl: 'Hadith' }],
  ['/personen', { ar: 'الأعلام', nl: 'Personen' }],
  ['/zad', { ar: 'زاد', nl: 'ZAD' }],
  ['/student/', { ar: 'الدراسة', nl: 'Studeren' }]
]

// Inloggen: studenten en medewerkers gebruiken hetzelfde account; het menu kiest de omgeving.
export const loginMenu = (lang) => {
  const ar = lang === 'ar'
  return `<details class="login"><summary><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg><span class="login-l">${ar ? 'دخول' : 'Inloggen'}</span></summary>
<div class="login-menu"><a href="/student/?lang=${lang}"><b>${ar ? 'الطلاب' : 'Studenten'}</b><small>${ar ? 'الاختبارات والتقدّم والخطة' : 'Toetsen, voortgang en planning'}</small></a><a href="/beheer/"><b>${ar ? 'الإدارة' : 'Beheer'}</b><small>${ar ? 'للمحررين والمعلمين والمشرفين' : 'Voor redactie, docenten en beheerders'}</small></a></div></details>`
}

// current: het menu-item dat oplicht (bij een boek de bibliotheek of ZAD).
function topbar (lang, path, q = '', current = path.split('?')[0]) {
  const t = T[lang]
  return `<header class="top">
  <a class="skip" href="#main">${lang === 'ar' ? 'انتقل إلى المحتوى' : 'Naar de inhoud'}</a>
  <a class="logo" href="${withLang('/bibliotheek', lang)}"><img src="/assets/logo/logo-64.png" alt="" width="40" height="40"><span><b>${t.site}</b><small>${lang === 'ar' ? 'De Zuivere Bron' : 'النبع الصافي'}</small></span></a>
  <form class="topsearch" action="/bibliotheek" role="search"><input type="hidden" name="lang" value="${lang}"><input name="q" type="search" value="${esc(q)}" placeholder="${t.search}" aria-label="${t.search}"></form>
  <nav class="topnav">${NAV.map(([href, label]) => `<a href="${withLang(href, lang)}"${current === href ? ' aria-current="page"' : ''}>${label[lang]}</a>`).join('')}</nav>
  <span class="topact">${langSwitch(path, lang)}<button type="button" class="themesw" aria-label="${lang === 'ar' ? 'الوضع الداكن' : 'Donkere modus'}"><span aria-hidden="true">☾</span></button>${loginMenu(lang)}</span>
</header>`
}

export function renderLibrary ({ lang, books, cats, category, q, results }) {
  const t = T[lang]
  const path = '/bibliotheek' + (category ? `?categorie=${encodeURIComponent(category)}` : '') + (q ? `${category ? '&' : '?'}q=${encodeURIComponent(q)}` : '')
  const chips = [`<a class="chip${category ? '' : ' on'}" href="${withLang('/bibliotheek', lang)}">${t.all}</a>`,
    ...cats.filter((c) => Number(c.books) > 0 || c.slug === category).map((c) =>
      `<a class="chip${c.slug === category ? ' on' : ''}" href="${withLang('/bibliotheek?categorie=' + c.slug, lang)}">${esc(c['name_' + lang])}</a>`)].join('')
  // De ZAD-boeken staan samen onder één kop (سلسلة زاد), met een eigen overzicht op /zad.
  const zad = books.filter((b) => b.zad_level)
  const zadCard = !q && (!category || category === 'zad') ? `<a class="card series" href="${withLang('/zad', lang)}">
    <h2>سلسلة زاد</h2><p>${lang === 'ar' ? 'سلسلة زاد العلمية: أربعة مستويات، في كل مستوى سبع مواد (العقيدة، التفسير، الحديث، السيرة، الفقه، التربية، اللغة العربية).' : 'De Zad-reeks: vier niveaus met elk zeven vakken (geloofsleer, tafsir, hadith, sira, fiqh, opvoeding, Arabisch).'}</p>
    <span class="tags"><span class="tag">${lang === 'ar' ? `${zad.length || 28} كتابًا` : `${zad.length || 28} boeken`}</span></span></a>` : ''
  books = books.filter((b) => !b.zad_level)
  const cards = zadCard + books.map((b) => `<a class="card" href="${withLang('/boek/' + b.slug, lang)}">
    <h2${dirAuto(lang)}>${esc(bookTitle(b, lang))}</h2>
    ${bookSub(b, lang) ? `<p>${esc(bookSub(b, lang))}</p>` : ''}
    ${b.author ? `<p class="author">${t.author}: ${esc(b.author)}</p>` : ''}
    ${b.summarizer ? `<p class="author">${t.summarizer}: <span dir="auto">${esc(b.summarizer)}</span></p>` : ''}
    <span class="tags">${b.category ? `<span class="tag">${esc(b['category_' + lang])}</span>` : ''}${b.status === 'draft' ? `<span class="tag draft">${t.draft}</span>` : ''}</span>
  </a>`).join('\n')
  const found = results && `<section class="results"><h2>${t.results} (${results.length})</h2>
    ${results.length ? '<ol>' + results.map((r) => `<li><a href="${esc(r.url)}"><b>${esc(stripTags(r.title))}</b>${r.book ? ` · ${esc(r.book)}` : ''}${r.page && !hidePage(r.url) ? ` · ${t.page} ${r.page}` : ''}</a>
      <p dir="auto">${esc(r.before)}<mark>${esc(r.match)}</mark>${esc(r.after)}</p></li>`).join('') + '</ol>' : `<p>${t.none}</p>`}
  </section>`
  return shell({
    lang,
    title: `${t.library} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, path, q)}
<main id="main" class="wrap lib">
  <h1>${t.library}</h1>
  <p class="sub">${t.tagline}</p>
  ${q ? '' : `<div class="howto">
    <a class="how" href="#boeken"><b>${lang === 'ar' ? 'اقرأ' : 'Lezen'}</b><span>${lang === 'ar' ? 'اختر كتابًا: لكل كتاب فهرس، وبحث في النص، وأرقام الصفحات، وملف PDF.' : 'Kies een boek: elk boek heeft een inhoudsopgave, zoeken in de tekst, paginanummers en een PDF.'}</span></a>
    <a class="how" href="${withLang('/student/', lang)}"><b>${lang === 'ar' ? 'ادرس' : 'Studeren'}</b><span>${lang === 'ar' ? 'لكل وحدة مخططات ومصطلحات واختبار. أنشئ حسابًا مجانيًا لتتابع تقدّمك واختباراتك.' : 'Per hoofdstuk schema’s, begrippen en een toets. Maak een gratis account om je voortgang en toetsen bij te houden.'}</span></a>
  </div>
  <section id="resume" class="resume" hidden><h2>${lang === 'ar' ? 'تابع القراءة' : 'Verder lezen'}</h2><ul></ul></section>`}
  <nav class="chips" id="boeken" aria-label="${lang === 'ar' ? 'التصنيفات' : 'Categorieën'}">${chips}</nav>
  ${found || ''}
  <h2 class="sr">${t.books}</h2>
  <div class="grid">${cards || `<p>${t.empty}</p>`}</div>
</main>`
  })
}

const chapterTitle = (c) => esc(stripTags(c.title))
// القواعد الفقهية zonder bladzijdenummers op de site (wens Mohammed, 7 dec 2026; alleen dit boek, de PDF houdt ze):
// paginamarkering wordt een leeg anker (links naar #pN blijven werken), de regel 'ص x–y' verdwijnt.
const NO_PAGES = new Set(['al-qawaid-al-fiqhiyya'])
const noPages = (html) => String(html ?? '').replace(/<div class="pg"( id="p\d+")?>(?:(?!<\/div>)[\s\S])*<\/div>/g, (m, id) => id ? `<a${id}></a>` : '')
  .replace(/<div class="qs qs-meta">[^<]*<\/div>\n?/g, '')
const hidePage = (url) => [...NO_PAGES].some((s) => String(url || '').includes(`/boek/${s}`))

function section (book, c, lang, t) {
  const link = `/boek/${book.slug}/${c.slug}`
  // القواعد الفقهية: elke regel een grote kop met het regelnummer in een cirkel (wens Mohammed, 7 dec 2026)
  const rule = book.slug === 'al-qawaid-al-fiqhiyya' && /^[٠-٩]+ /.test(stripTags(c.title))
  const title = rule ? chapterTitle(c).replace(/^([٠-٩]+) /, '<span class="n">$1</span> ') : chapterTitle(c)
  const head = `<h2 id="h${esc(c.slug)}"${rule ? ' class="rule"' : ''}${dirAuto(lang)}>${title}<span class="tools"><a class="share" href="${esc(withLang(link, lang))}" title="${t.share}" aria-label="${t.share}">#</a><button type="button" class="fb" title="${t.feedback}" aria-label="${t.feedback}">✎</button></span></h2>`
  if (c.missing) {
    return `<section class="chapter" id="c${esc(c.slug)}" data-id="${c.id}" data-type="chapter">${head}
<p class="notice">${t.notTranslated} <a href="${esc(withLang(link, otherLang(lang)))}">${t.readOther}</a></p></section>`
  }
  return `<section class="chapter" id="c${esc(c.slug)}" data-id="${c.id}" data-type="chapter">${head}
${NO_PAGES.has(book.slug) ? noPages(c.body) : c.body}
</section>`
}

// ZAD-boek: overzicht per eenheid. Een eenheid met hoofdstukkaart is één grote kaart naar
// de hoofdstukpagina met de lessen als korte inhoudsopgave; anders kaarten per les.
function lessonIndex (book, chapters, lang, studyUnits) {
  const L = lang === 'ar'
    ? { lesson: 'الدرس', unit: 'الوحدة', summary: 'ملخص', full: 'عرض نص الكتاب كاملاً في صفحة واحدة', intro: (n) => `${n} درسًا. اختر وحدة أو درسًا للبدء.`, open: 'افتح الوحدة', tabs: 'نظرة عامة، مخططات، مصطلحات، أحاديث، أعلام، اختبار', lessons: (n) => `${n} دروس` }
    : { lesson: 'Les', unit: 'Eenheid', summary: 'Samenvatting', full: 'Alle lessen als doorlopende tekst op één pagina', intro: (n) => `${n} lessen. Kies een hoofdstuk of les om te beginnen.`, open: 'Open het hoofdstuk', tabs: 'overzicht, schema’s, begrippen, hadith, personen, toets', lessons: (n) => `${n} lessen` }
  const base = `/boek/${book.slug}`
  const units = []
  chapters.forEach((c, i) => {
    let u = units[units.length - 1]
    if (!u || u.unit !== c.unit) units.push(u = { unit: c.unit, title: c.unitTitle, lessons: [] })
    u.lessons.push({ ...c, n: i + 1 })
  })
  return `<div class="lix">
<p class="lix-intro">${L.intro(chapters.length)} <a href="${esc(withLang(base + '?tekst', lang))}">${L.full}</a></p>
${units.map((u) => {
    const page = (c) => c.pageStart ? ` · ${lang === 'ar' ? 'ص' : 'p.'} ${c.pageStart}` : ''
    if (u.unit != null && studyUnits.has(u.unit)) {
      return `<section class="lix-unit has-unit"><a class="unit-card" href="${esc(withLang(`${base}/eenheid/${u.unit}`, lang))}" data-id="u${u.lessons[0].id}">
<span class="lix-n">${L.unit} ${u.unit} · ${L.lessons(u.lessons.length)}</span><b>${esc(u.title || '')}</b><small>${L.tabs}</small><span class="lix-tag">${L.open} →</span></a>
<ol class="ulx">${u.lessons.map((c) => `<li><a href="${esc(withLang(`${base}/${c.slug}`, lang))}" data-id="${c.id}"><span class="lix-n">${L.lesson} ${c.n}${page(c)}</span> ${chapterTitle(c)}</a></li>`).join('')}</ol></section>`
    }
    return `<section class="lix-unit">${u.unit != null ? `<h2><span>${L.unit} ${u.unit}</span>${u.title ? esc(u.title) : ''}</h2>` : ''}
<ol class="lix-list">${u.lessons.map((c) => `<li><a class="lix-card" href="${esc(withLang(`${base}/${c.slug}`, lang))}" data-id="${c.id}">
<span class="lix-n">${L.lesson} ${c.n}${page(c)}</span>
<b>${chapterTitle(c)}</b><span class="lix-tag">${L.summary}</span></a></li>`).join('')}</ol></section>`
  }).join('\n')}
</div>`
}

// Les met studiekaart: de studieomgeving, met de bestaande samenvatting als tabblad "Volledige tekst".
function studySection (book, c, lang, t, study, extra, staff) {
  const link = `/boek/${book.slug}/${c.slug}`
  const full = c.missing ? `<p class="notice">${t.notTranslated} <a href="${esc(withLang(link, otherLang(lang)))}">${t.readOther}</a></p>` : `<div class="book">${c.body}</div>${extra}`
  return `<section class="chapter" id="c${esc(c.slug)}" data-id="${c.id}" data-type="chapter">
<h2 class="st-chap"${dirAuto(lang)}>${chapterTitle(c)}<span class="tools"><a class="share" href="${esc(withLang(link, lang))}" title="${t.share}" aria-label="${t.share}">#</a><button type="button" class="fb" title="${t.feedback}" aria-label="${t.feedback}">✎</button></span></h2>
${renderStudy({ study, lang, chapter: c, fullText: full, staff })}
</section>`
}

// Hoofdstukpagina (eenheid): de tabbladen voor alle lessen van de eenheid samen.
function unitSection (book, chapters, lang, t, unitView, staff) {
  const { n, study, persons } = unitView
  const base = `/boek/${book.slug}`
  const lessons = chapters.map((c, i) => ({ id: c.id, slug: c.slug, title: stripTags(c.title), pageStart: c.pageStart, unit: c.unit, n: /^\d+$/.test(c.slug) ? Number(c.slug) : i + 1 })).filter((c) => c.unit === n) // lesnummer = adres van de les
  const first = chapters.find((c) => c.unit === n)
  const link = `${base}/eenheid/${n}`
  return `<section class="chapter" id="u${n}" data-id="${first.id}" data-type="study">
<h2 class="st-chap">${lang === 'ar' ? 'الوحدة' : 'Eenheid'} ${n}: ${esc(study.title)}<span class="tools"><a class="share" href="${esc(withLang(link, lang))}" title="${t.share}" aria-label="${t.share}">#</a><button type="button" class="fb" title="${t.feedback}" aria-label="${t.feedback}">✎</button></span></h2>
${renderStudy({ study, lang, chapter: first, staff, unit: { base, lessons, persons, words: book.zad_level ? null : NOTE_WORDS[lang] } })}
</section>`
}

// Boeken zonder lessen (zoals de notities van تلخيص جمع الجوامع): een eenheid bestaat uit
// onderdelen (hoofdstukken van de tekst) en de bron is de notitie, niet een gedrukt boek.
const NOTE_WORDS = {
  ar: { lesson: 'الفصل', lessonsWord: 'فصول', lessonWord: 'فصل', lessons: 'فصول هذه الوحدة', summaryLink: 'نص الفصل', bookPages: 'الصفحات',
    srcIntro: 'هذه الصفحة تجمع فصول الوحدة. نص كل فصل كما في المذكرات:', wholeUnit: 'الوحدة كاملة في المذكرات',
    hadithIntro: 'الأحاديث الواردة في هذه الوحدة كما في المذكرات.', srcNote: 'هذه بطاقات دراسة مساعدة؛ المذكرات هي المرجع.' },
  nl: { lesson: 'Onderdeel', lessonsWord: 'onderdelen', lessonWord: 'onderdeel', lessons: 'Onderdelen van dit hoofdstuk', summaryLink: 'Tekst van het onderdeel', bookPages: 'Bladzijden',
    srcIntro: 'Deze pagina bundelt de onderdelen van dit hoofdstuk. De tekst van elk onderdeel zoals in de notities:', wholeUnit: 'Het hele hoofdstuk in de notities',
    hadithIntro: 'De hadith die in dit hoofdstuk genoemd worden, zoals in de notities.', srcNote: 'Dit is een studiehulp; de notities zelf blijven de bron.' }
}

// Boek zonder lessen met hoofdstukkaarten: bovenaan de hele tekst een kaart per eenheid.
function studyUnitCards (book, chapters, lang, studyUnits) {
  const ar = lang === 'ar'
  const units = []
  for (const c of chapters) {
    if (c.unit == null || !studyUnits.has(c.unit)) continue
    let u = units[units.length - 1]
    if (!u || u.unit !== c.unit) units.push(u = { unit: c.unit, title: c.unitTitle, first: c, n: 0 })
    u.n++
  }
  if (!units.length) return ''
  return `<section class="lix su-cards"><h2>${ar ? 'بيئة الدراسة' : 'Studieomgeving'}</h2>
<p class="lix-intro">${ar ? 'لكل وحدة: مخططات، ومصطلحات، وخلاصات، وخبايا الزوايا، وقواعد، ومسائل الخلاف، ومراجعة، واختبار.' : 'Per hoofdstuk: schema’s, begrippen, kernpunten, خبايا الزوايا, regels, meningsverschillen, herhaling en een toets.'}</p>
<div class="su-grid">${units.map((u) => `<a class="unit-card" href="${esc(withLang(`/boek/${book.slug}/eenheid/${u.unit}`, lang))}" data-id="u${u.first.id}">
<span class="lix-n">${ar ? 'الوحدة' : 'Eenheid'} ${u.unit} · ${u.n} ${ar ? 'فصول' : 'onderdelen'}${u.first.pageStart ? ` · ${ar ? 'ص' : 'p.'} ${u.first.pageStart}` : ''}</span><b${dirAuto(lang)}>${esc(u.title || '')}</b><span class="lix-tag">${ar ? 'افتح الوحدة' : 'Open het hoofdstuk'} →</span></a>`).join('\n')}</div></section>`
}

// Op een lespagina: verwijzing naar de hoofdstukpagina van de eenheid.
function unitBanner (book, c, lang) {
  return `<a class="unit-banner" href="${esc(withLang(`/boek/${book.slug}/eenheid/${c.unit}`, lang))}"><b>${lang === 'ar' ? `ادرس الوحدة ${c.unit} كاملة` : `Studeer heel eenheid ${c.unit}`}</b>
<span>${lang === 'ar' ? 'مخططات ومصطلحات وأحاديث وأعلام واختبار لكل دروس الوحدة' : 'Schema’s, begrippen, hadith, personen en een toets voor alle lessen samen'} →</span></a>`
}

// Op Nederlandse pagina's kunnen titels en kopjes Arabisch zijn (boeken zonder vertaling):
// dir="auto" laat de browser de richting per element bepalen, zodat ze rechts uitlijnen.
const dirAuto = (lang) => lang === 'nl' ? ' dir="auto"' : ''

// Navigatie boven en onder een les of eenheid: vorige, overzicht van het boek, eenheid, ZAD, volgende.
function lessonNav ({ book, lang, prev, next, unit = null, kind = 'lesson' }) {
  const ar = lang === 'ar'
  const zad = !!book.zad_level
  const words = kind === 'unit'
    ? (ar ? ['الوحدة السابقة', 'الوحدة التالية'] : ['Vorige eenheid', 'Volgende eenheid'])
    : zad ? (ar ? ['الدرس السابق', 'الدرس التالي'] : ['Vorige les', 'Volgende les'])
      : (ar ? ['الفصل السابق', 'الفصل التالي'] : ['Vorig hoofdstuk', 'Volgend hoofdstuk'])
  // In het Arabisch (rechts naar links) wijst "vorige" naar rechts.
  const [back, fwd] = ar ? ['→', '←'] : ['←', '→']
  const side = (x, rel, word, arrow) => x
    ? `<a class="ln-${rel}" rel="${rel}" href="${esc(withLang(x.href, lang))}"><small>${rel === 'prev' ? arrow + ' ' : ''}${word}${rel === 'next' ? ' ' + arrow : ''}</small><span${dirAuto(lang)}>${x.label}</span></a>`
    : `<span class="ln-${rel} ln-none" aria-hidden="true"></span>`
  const mid = [
    `<a href="${esc(withLang(`/boek/${book.slug}`, lang))}">${ar ? 'فهرس الكتاب' : 'Boekoverzicht'}</a>`,
    unit != null ? `<a href="${esc(withLang(`/boek/${book.slug}/eenheid/${unit}`, lang))}">${ar ? 'الوحدة' : 'Eenheid'} ${unit}</a>` : '',
    zad ? `<a href="${esc(withLang('/zad', lang))}">${ar ? 'سلسلة زاد' : 'ZAD-reeks'}</a>` : ''
  ].filter(Boolean).join('')
  return `<nav class="lnav" aria-label="${ar ? 'التنقل بين الدروس' : 'Navigatie tussen lessen'}">${side(prev, 'prev', words[0], back)}<span class="ln-mid">${mid}</span>${side(next, 'next', words[1], fwd)}</nav>`
}

// Hele boek (chapter = null), één hoofdstuk met vorige/volgende, of een hoofdstukpagina (unitView).

export function renderBook ({ book, chapters, lang, chapter = null, staff = false, terms = [], study = null, overview = null, unitView = null, unitLink = false, studyUnits = null }) {
  const t = T[lang]
  const title = bookTitle(book, lang)
  // Buiten ZAD is de inhoud ook in de NL-weergave Arabisch (wens Mohammed, 21 dec 2026).
  const arc = lang === 'nl' && !book.zad_level ? ' lang="ar" dir="rtl"' : ''
  const base = `/boek/${book.slug}`
  const path = chapter ? `${base}/${chapter.slug}` : unitView ? `${base}/eenheid/${unitView.n}` : base
  const linked = chapter || unitView
  const cards = !chapter && !unitView && !overview && studyUnits?.size ? studyUnitCards(book, chapters, lang, studyUnits) : ''
  const tabbed = study || overview || unitView || unitLink || cards
  const crumbs = (items) => `<nav class="crumbs" aria-label="${lang === 'ar' ? 'مسار التصفح' : 'Kruimelpad'}"><a href="${withLang('/bibliotheek', lang)}">${t.library}</a>${items.filter(Boolean).map(([href, label]) => ` <span aria-hidden="true">${lang === 'ar' ? '‹' : '›'}</span> <a href="${esc(withLang(href, lang))}"${dirAuto(lang)}>${esc(label)}</a>`).join('')}</nav>`
  const pdfLink = book.pdf ? `<a class="sbtn" href="${esc(/^https?:/.test(book.pdf) ? book.pdf : encodeURI(book.pdf))}"${/^https?:/.test(book.pdf) ? ' target="_blank" rel="noopener"' : ' download'}>${t.pdf}</a>` : ''
  const ar = lang === 'ar'
  const zadSrc = `<p class="zadsrc">${ar ? 'المصدر: سلسلة زاد العلمية، إعداد مجموعة زاد. هذا ملخص للدراسة وليس نص الكتاب.' : 'Bron: Zad-reeks (سلسلة زاد العلمية), samengesteld door Zad Group. Dit is een studiesamenvatting, niet de tekst van het boek.'}</p>`
  // ZAD-boeken: lessen gegroepeerd per eenheid (وحدة).
  let unit = null
  const curUnit = unitView ? unitView.n : chapter ? chapter.unit : null
  const unitPage = (u) => unitView || studyUnits?.has(u) || overview?.units?.has(u) || (unitLink && chapter && u === chapter.unit)
  const unitHead = (c) => {
    if (c.unit == null || c.unit === unit) return ''
    unit = c.unit
    const label = `${lang === 'ar' ? 'الوحدة' : 'Eenheid'} ${c.unit}${c.unitTitle ? ': ' + esc(c.unitTitle) : ''}`
    const on = unitView && c.unit === unitView.n ? ' on' : ''
    return unitPage(c.unit)
      ? `<a class="unit${on}" href="${esc(withLang(`${base}/eenheid/${c.unit}`, lang))}"${on ? ' aria-current="page"' : ''}>${label}</a>\n`
      : `<div class="unit">${label}</div>\n`
  }
  const toc = chapters.map((c) => unitHead(c) + `<a href="${linked ? esc(withLang(`${base}/${c.slug}`, lang)) : '#h' + esc(c.slug)}" data-id="${c.id}"${dirAuto(lang)}${chapter && c.id === chapter.id ? ' class="on" aria-current="page"' : unitView && c.unit === curUnit ? ' class="in-unit"' : ''}${c.missing ? ' data-missing' : ''}>${chapterTitle(c)}</a>`).join('\n')
  let content
  if (chapter) {
    const i = chapters.findIndex((c) => c.id === chapter.id)
    const prev = chapters[i - 1]
    const next = chapters[i + 1]
    const nav = lessonNav({ book, lang, prev: prev && { href: `${base}/${prev.slug}`, label: chapterTitle(prev) }, next: next && { href: `${base}/${next.slug}`, label: chapterTitle(next) }, unit: unitLink ? chapter.unit : null })
    content = crumbs([[`${base}`, title], chapter.unit != null && unitLink ? [`${base}/eenheid/${chapter.unit}`, `${lang === 'ar' ? 'الوحدة' : 'Eenheid'} ${chapter.unit}`] : null]) + nav.replace('class="lnav"', 'class="lnav ln-top"') + (unitLink ? unitBanner(book, chapter, lang) : '') + (study ? studySection(book, chapter, lang, t, study, glossary(terms, lang), staff) : section(book, chapter, lang, t) + glossary(terms, lang)) + '\n' + nav
  } else if (unitView) {
    const units = [...new Set(chapters.map((c) => c.unit).filter((u) => u != null))]
    const i = units.indexOf(unitView.n)
    const unitName = (u) => `${lang === 'ar' ? 'الوحدة' : 'Eenheid'} ${u}`
    const side = (u) => u != null && { href: `${base}/eenheid/${u}`, label: unitName(u) }
    const nav = lessonNav({ book, lang, prev: side(units[i - 1]), next: side(units[i + 1]), kind: 'unit' })
    content = crumbs([[`${base}`, title]]) + nav.replace('class="lnav"', 'class="lnav ln-top"') + unitSection(book, chapters, lang, t, unitView, staff) + '\n' + nav
  } else if (overview) {
    content = lessonIndex(book, chapters, lang, overview.units)
  } else {
    content = cards + chapters.map((c) => section(book, c, lang, t)).join('\n')
  }
  return shell({
    lang,
    title: chapter ? `${stripTags(chapter.title)} · ${title}` : unitView ? `${stripTags(unitView.study.title)} · ${title}` : title,
    extraHead: tabbed ? `<link rel="stylesheet" href="${asset('study.css')}">\n` : '',
    body: `${topbar(lang, path, '', book.zad_level ? '/zad' : '/bibliotheek')}
<div class="app" data-book="${esc(book.slug)}" data-title="${esc(title)}">
<aside id="side">
  <div class="brand">
    <h1${dirAuto(lang)}><a href="${esc(withLang(base, lang))}">${esc(title)}</a></h1>
    ${bookSub(book, lang) ? `<p${dirAuto(lang)}>${esc(bookSub(book, lang))}</p>` : ''}
  </div>
  <button type="button" class="toctoggle" aria-expanded="false" aria-controls="tocpanel"><span aria-hidden="true">☰</span> ${ar ? 'فهرس الكتاب' : 'Inhoudsopgave'}</button>
  <div class="tocpanel" id="tocpanel">
    <div class="sidelinks">${pdfLink}<a class="sbtn" href="${esc(withLang(`${base}/hadith`, lang))}">${ar ? 'أحاديث الكتاب' : 'Hadith'}</a><a class="sbtn" href="${esc(withLang(`${base}/personen`, lang))}">${ar ? 'أعلام الكتاب' : 'Personen'}</a></div>
    <div class="search"><input id="q" type="search" placeholder="${t.searchBook}" aria-label="${t.searchBook}"></div>
    <nav id="toc" aria-label="${t.chapters}">
${toc}
    </nav>
  </div>
</aside>
<main id="main" tabindex="-1"><div class="wrap${tabbed ? ' wide' : ''}">
${staff && book.status !== 'published' ? `<p class="notice">${t.draft}</p>` : ''}
${linked ? '' : `<h2 class="title"${dirAuto(lang)}>${esc(title)}</h2>
${book.author ? `<p class="byline"${dirAuto(lang)}>${esc(book.author)}</p>` : ''}
${book.summarizer ? `<p class="byline summarizer">${t.summarizer}: <span dir="auto">${esc(book.summarizer)}</span></p>` : ''}
${book.pdf ? `<p class="dl">${pdfLink.replace('class="sbtn"', 'class="btn-pdf"')}</p>` : ''}`}
${!book.zad_level && !unitView && !study ? `<p class="legend"${arc}>${(book.slug === 'talkhis-jam-al-jawami' || content.includes('class="mt"')) ? T.ar.legend.replace('<span>المصنِّف</span>', '<span class="mt">المصنِّف</span>') : T.ar.legend}</p>` : ''}
${book.zad_level && !linked ? zadSrc : ''}
<article class="book"${arc}>
${content}
</article>
${book.zad_level && linked ? zadSrc : ''}
</div></main>
</div>
<script src="${asset('book.js')}"></script>${tabbed ? `\n<script src="${asset('study.js')}"></script>` : ''}`
  })
}

export function renderArticle ({ article, lang }) {
  const t = T[lang]
  const path = `/artikel/${article.slug}`
  if (article.kind === 'research' && !article.missing) return renderResearchPaper({ article, lang })
  const research = article.kind === 'research'
  return shell({
    lang,
    title: `${stripTags(article.title)} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, path, '', research ? '/buhuth' : path)}
<main id="main" class="wrap"><article class="book"${lang === 'nl' && article.lang === 'ar' ? ' lang="ar" dir="rtl"' : ''}>
${research ? `<p class="back"><a href="${withLang('/buhuth', lang)}">${lang === 'ar' ? '→ كل البحوث العلمية' : '← Alle onderzoeken'}</a></p>` : ''}
<section class="chapter" data-id="${article.id}" data-type="article">
<h2 class="title">${esc(stripTags(article.title))}<span class="tools"><button type="button" class="fb" title="${t.feedback}" aria-label="${t.feedback}">✎</button></span></h2>
${article.missing ? `<p class="notice">${t.notTranslated} <a href="${esc(withLang(path, otherLang(lang)))}">${t.readOther}</a></p>` : article.body}
</section></article></main>
<script src="${asset('book.js')}"></script>`
  })
}

// Vaste opmaak voor een wetenschappelijk onderzoek (بحث علمي), wens Mohammed 20 dec 2026.
// De tekst bepaalt de onderdelen met klassen (zie db/seed/buhuth/README.md):
// div.r-head (ondertitel, auteur, datum) en p.r-pdf (link naar de PDF) komen in de kop;
// de inhoudsopgave wordt gemaakt uit de h2/h3 van de tekst.
function renderResearchPaper ({ article, lang }) {
  const t = T[lang]
  const ar = lang === 'ar'
  const path = `/artikel/${article.slug}`
  let body = String(article.body || '')
  let head = ''
  body = body.replace(/<div class="r-head">([\s\S]*?)<\/div>\n?/, (m, inner) => { head = inner; return '' })
  let pdf = ''
  body = body.replace(/<p class="r-pdf">[\s\S]*?href="([^"]+)"[\s\S]*?<\/p>\n?/, (m, href) => { pdf = href; return '' })
  const toc = []
  let n = 0
  body = body.replace(/<(h2|h3)>([\s\S]*?)<\/\1>/g, (m, tag, inner) => {
    const id = `r${++n}`
    toc.push({ id, level: tag, text: stripTags(inner) })
    return `<${tag} id="${id}">${inner}</${tag}>`
  })
  const L = ar
    ? { back: '→ كل البحوث العلمية', toc: 'فهرس البحث', pdf: 'تحميل PDF', print: 'طباعة', kind: 'بحث علمي' }
    : { back: '← Alle onderzoeken', toc: 'Inhoud van het onderzoek', pdf: 'PDF downloaden', print: 'Afdrukken', kind: 'Wetenschappelijk onderzoek (Arabisch)' }
  const title = esc(stripTags(article.title))
  return shell({
    lang,
    title: `${stripTags(article.title)} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, path, '', '/buhuth')}
<main id="main" class="wrap research-paper">
<p class="back"><a href="${withLang('/buhuth', lang)}">${L.back}</a></p>
<article class="book rpaper" lang="ar" dir="rtl">
<header class="r-top">
  <p class="r-kind">${L.kind}${article['category_' + lang] ? ` · ${esc(article['category_' + lang])}` : ''}</p>
  <h1>${title}</h1>
  ${head}
  <p class="r-actions">${pdf ? `<a class="sbtn" href="${esc(pdf)}" download>${L.pdf}</a>` : ''}<button type="button" class="sbtn" onclick="window.print()">${L.print}</button></p>
</header>
${toc.length > 2 ? `<details class="r-toc" open><summary>${L.toc}</summary><ol>${toc.map((h) => `<li class="${h.level}"><a href="#${h.id}">${esc(h.text)}</a></li>`).join('')}</ol></details>` : ''}
<section class="chapter" data-id="${article.id}" data-type="article">
<span class="tools"><button type="button" class="fb" title="${t.feedback}" aria-label="${t.feedback}">✎</button></span>
${body}
</section></article></main>
<script src="${asset('book.js')}"></script>`
  })
}

// /buhuth: lijst van wetenschappelijke onderzoeken (artikelen van de soort 'research').
const B = {
  ar: { title: 'بحوث علمية', lead: 'بحوث ودراسات علمية في العلوم الشرعية.', empty: 'ستُنشر البحوث هنا قريبًا إن شاء الله.', count: (n) => n === 1 ? 'بحث واحد.' : n === 2 ? 'بحثان.' : n <= 10 ? `${n} بحوث.` : `${n} بحثًا.`, read: 'اقرأ البحث ←', filter: 'ابحث في البحوث…' },
  nl: { title: 'Wetenschappelijke onderzoeken', lead: 'Onderzoeken en studies over de islamitische wetenschappen.', empty: 'Hier verschijnen binnenkort de eerste onderzoeken.', count: (n) => n === 1 ? '1 onderzoek.' : `${n} onderzoeken.`, read: 'Lees het onderzoek →', filter: 'Zoek in de onderzoeken…' }
}
const excerpt = (html, n = 240) => {
  const txt = stripTags(String(html ?? '').replace(/<div class="r-head">[\s\S]*?<\/p><\/div>/, ' ').replace(/<p class="r-pdf">[\s\S]*?<\/p>/, ' ').replace(/<(h[1-6])\b[\s\S]*?<\/\1>/gi, ' ')).replace(/\s+/g, ' ').trim()
  return txt.length > n ? txt.slice(0, n).replace(/\s+\S*$/, '') + '…' : txt
}

// Auteurs op de kaart: "كتبه …: naam، naam" uit p.r-by en p.r-names.
const byOf = (html) => {
  const by = stripTags((String(html ?? '').match(/<p class="r-by">([\s\S]*?)<\/p>/) || [])[1] || '').trim()
  const names = [...((String(html ?? '').match(/<p class="r-names">([\s\S]*?)<\/p>/) || [])[1] || '').matchAll(/<span>([\s\S]*?)<\/span>/g)].map((m) => stripTags(m[1]).trim())
  return [by, names.join('، ')].filter(Boolean).join(': ')
}
const subOf = (html) => stripTags((String(html ?? '').match(/<p class="r-sub">([\s\S]*?)<\/p>/) || [])[1] || '').trim()

export function renderResearch ({ lang, items }) {
  const t = { ...T[lang], ...B[lang] }
  const cards = items.map((a) => `<a class="card" href="${esc(withLang('/artikel/' + a.slug, lang))}">
    <h2 dir="auto">${esc(stripTags(a.title))}</h2>
    ${subOf(a.body) ? `<p dir="auto">${esc(subOf(a.body))}</p>` : ''}
    ${byOf(a.body) ? `<p class="author" dir="auto">${esc(byOf(a.body))}</p>` : ''}
    ${a.body ? `<p dir="auto">${esc(excerpt(a.body))}</p>` : ''}
    <span class="tags">${a['category_' + lang] ? `<span class="tag">${esc(a['category_' + lang])}</span>` : ''}<span class="tag more">${t.read}</span></span>
  </a>`).join('\n')
  return shell({
    lang,
    title: `${t.title} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, '/buhuth')}
<main id="main" class="wrap lib research">
  <h1>${t.title}</h1>
  <p class="sub">${t.lead}${items.length ? ' ' + t.count(items.length) : ''}</p>
  <div class="grid">${cards || `<p class="notice">${t.empty}</p>`}</div>
</main>`
  })
}

const R = {
  ar: {
    hadith: 'الأحاديث الواردة في الكتب', chooseBook: 'اختر كتابًا لعرض أحاديثه مرتبة حسب أقسامه.', hadithCount: (n) => `${n} حديثًا`, parts: 'الأقسام', unit: 'الوحدة', toBook: 'إلى الكتاب', source: 'التخريج', grade: 'الحكم',
    persons: 'الأعلام المذكورون', choosePersons: 'اختر كتابًا لعرض الصحابة والعلماء المذكورين فيه.', personsCount: (n) => `${n} علمًا`, allPersons: 'جميع الأعلام', readMore: 'السيرة كاملة ←', allPersonsSub: 'من جميع الكتب',
    sahabi: 'صحابي', alim: 'عالم', died: (y) => `ت ${y}هـ`, noBio: 'الترجمة قيد الإعداد والمراجعة.', mentions: 'مواضع ذكره في الكتب',
    noMentions: 'لم يُعثر على مواضع في الكتب المنشورة.', back: 'كل الأعلام', inChapter: 'في الفصل',
    allHadith: 'جميع الأحاديث', hadithIn: 'أحاديث الكتاب', hadithLead: 'الأحاديث الواردة في جميع الكتب في قائمة واحدة، مع مواضع ورودها.', occurs: 'ورد في',
    personsIn: 'أعلام الكتاب', personsLead: 'الصحابة والعلماء المذكورون في جميع الكتب، مع الكتب التي ذُكروا فيها.', filter: 'ابحث في القائمة…', registers: 'فهارس الكتاب',
    infoSoon: 'التخريج والحكم قيد المراجعة', bioSoon: 'الترجمة قيد الإعداد', regNote: 'التخريج والتراجم تُضاف بعد مراجعتها من فريق التحرير؛ وما لم يُراجَع بعدُ مُعلَّم بعبارة «قيد المراجعة» أو «قيد الإعداد».'
  },
  nl: {
    hadith: 'Hadith in de boeken', chooseBook: 'Kies een boek om de hadith per onderdeel te zien.', hadithCount: (n) => `${n} hadith`, parts: 'Onderdelen', unit: 'Eenheid', toBook: 'naar het boek', source: 'Bron', grade: 'Beoordeling',
    persons: 'Genoemde personen', choosePersons: 'Kies een boek om de metgezellen en geleerden te zien die erin genoemd worden.', personsCount: (n) => `${n} personen`, allPersons: 'Alle personen', readMore: 'Volledige levensloop →', allPersonsSub: 'uit alle boeken',
    sahabi: 'Metgezel', alim: 'Geleerde', died: (y) => `gest. ${y} AH`, noBio: 'De biografie wordt nog opgesteld en gecontroleerd.', mentions: 'Vindplaatsen in de boeken',
    noMentions: 'Geen vindplaatsen gevonden in de gepubliceerde boeken.', back: 'Alle personen', inChapter: 'in',
    allHadith: 'Alle hadith', hadithIn: 'Hadith in dit boek', hadithLead: 'De hadith uit alle boeken in één lijst, met de plaatsen waar ze staan.', occurs: 'Komt voor in',
    personsIn: 'Personen in dit boek', personsLead: 'De metgezellen en geleerden die in de boeken genoemd worden, met de boeken waarin ze voorkomen.', filter: 'Zoek in de lijst…', registers: 'Registers van dit boek',
    infoSoon: 'bron en beoordeling worden nog gecontroleerd', bioSoon: 'biografie volgt', regNote: 'Bronnen, beoordelingen en biografieën komen erbij zodra de redactie ze heeft gecontroleerd. Wat nog ontbreekt, staat gemarkeerd.'
  }
}

// Registers: bij een boek de hadith en personen van dat boek, op /hadith en /personen alles samen.
const bookName = bookTitle
const filterBox = (t) => `<p class="rfilter"><input id="rf" type="search" placeholder="${t.filter}" aria-label="${t.filter}"> <small id="rfn"></small></p>`
const regScript = `\n<script src="${asset('register.js')}"></script>`

// Hadith per boek en per hoofdstuk; per hoofdstuk de fragmenten in de gekozen taal, anders het Arabisch.
function hadithBooks (rows, lang) {
  const books = []
  for (const h of rows) {
    let b = books[books.length - 1]
    // Nederlandse inhoud alleen bij ZAD; bij andere boeken ook in de NL-weergave het Arabisch.
    const cl = h.zad_level ? lang : 'ar'
    if (!b || b.id !== h.book_id) books.push(b = { id: h.book_id, slug: h.book_slug, cl, title: h['book_title_' + cl] || h.book_title_ar, chapters: [] })
    let c = b.chapters[b.chapters.length - 1]
    if (!c || c.slug !== h.chapter_slug) b.chapters.push(c = { slug: h.chapter_slug, title: h.chapter_title, unit: h.unit == null ? null : Number(h.unit), unitTitle: h['unit_title_' + cl] || h.unit_title_ar || '', byLang: { ar: [], nl: [] } })
    c.byLang[h.lang]?.push(h)
  }
  for (const b of books) {
    for (const c of b.chapters) c.items = c.byLang[b.cl].length ? c.byLang[b.cl] : c.byLang.ar
    b.chapters = b.chapters.filter((c) => c.items.length)
    b.count = b.chapters.reduce((n, c) => n + c.items.length, 0)
  }
  return books.filter((b) => b.count)
}

const hadithInfo = (h, t) => h.source || h.grade
  ? `${h.source ? ` · ${t.source}: ${esc(h.source)}` : ''}${h.grade ? ` · ${t.grade}: ${esc(h.grade)}` : ''}`
  : ` · <span class="pending">${t.infoSoon}</span>`
const hadithText = (h) => `<p class="htext" lang="${h.lang}" dir="${h.lang === 'ar' ? 'rtl' : 'ltr'}">${esc(h.text)}</p>`

// book: het boek (registerBook) voor de lijst bij dat boek; zonder book alle hadith samen.
export function renderHadith ({ lang, rows, book = null }) {
  const t = { ...T[lang], ...R[lang] }
  const books = hadithBooks(rows, lang)
  let body
  let path
  if (book) {
    path = `/boek/${book.slug}/hadith`
    const b = books[0] || { slug: book.slug, chapters: [], count: 0 }
    const item = (c, h) => `<li>${hadithText(h)}
<p class="hmeta"><a href="${esc(`/boek/${b.slug}/${c.slug}?lang=${h.lang}`)}">${h.page && !NO_PAGES.has(b.slug) ? `${t.page} ${h.page}` : esc(stripTags(c.title))}</a>${hadithInfo(h, t)}</p>${h.note ? `<p class="hnote">${esc(h.note)}</p>` : ''}</li>`
    // Onderdelen: bij ZAD de eenheden (met de lessen erin), anders de hoofdstukken.
    const parts = []
    for (const c of b.chapters) {
      const key = c.unit != null ? 'u' + c.unit : 'c' + c.slug
      let part = parts[parts.length - 1]
      if (!part || part.key !== key) parts.push(part = { key, title: c.unit != null ? `${t.unit} ${c.unit}${c.unitTitle ? ': ' + c.unitTitle : ''}` : stripTags(c.title), unit: c.unit != null, chapters: [] })
      part.chapters.push(c)
    }
    body = `<p><a href="${esc(withLang('/boek/' + book.slug, lang))}">← ${t.toBook}</a> · <a href="${withLang('/hadith', lang)}">${t.allHadith}</a></p>
<h1${dirAuto(lang)}>${t.hadithIn}: ${esc(bookName(book, lang))}</h1><p class="lead">${t.hadithCount(b.count)}</p>
<p class="regnote">${t.regNote}</p>
${parts.length ? `<nav class="parts"><b>${t.parts}</b><ol>${parts.map((p) => `<li><a href="#${p.key}">${esc(p.title)}</a> <small>(${p.chapters.reduce((n, c) => n + c.items.length, 0)})</small></li>`).join('')}</ol></nav>
${parts.map((p) => `<section class="regpart" id="${p.key}"><h2${dirAuto(lang)}>${esc(p.title)}</h2>
${p.chapters.map((c) => `${p.unit ? `<h3>${esc(stripTags(c.title))}</h3>` : ''}<ol class="hlist">${c.items.map((h) => item(c, h)).join('\n')}</ol>`).join('\n')}</section>`).join('\n')}` : `<p>${t.none}</p>`}`
  } else {
    // Alles samen: dezelfde hadith (zelfde sleutel) één keer, met alle plaatsen waar hij staat.
    path = '/hadith'
    const all = new Map()
    for (const b of books) {
      for (const c of b.chapters) {
        for (const h of c.items) {
          let e = all.get(h.hkey)
          if (!e) all.set(h.hkey, e = { h, places: [] })
          e.places.push({ b, c, h })
        }
      }
    }
    const list = [...all.values()]
    body = `<h1>${t.allHadith}</h1><p class="lead">${t.hadithLead} ${t.hadithCount(list.length)}</p>
<p class="regnote">${t.regNote}</p>
${filterBox(t)}
<ol class="hlist rlist">${list.map(({ h, places }) => `<li>${hadithText(h)}
<p class="hmeta">${t.occurs}: ${places.map((p) => `<a href="${esc(`/boek/${p.b.slug}/${p.c.slug}?lang=${p.h.lang}`)}">${esc(p.b.title)}${p.h.page && !NO_PAGES.has(p.b.slug) ? `${lang === 'ar' ? '،' : ','} ${t.page} ${p.h.page}` : ''}</a>`).join(' · ')}${hadithInfo(h, t)}</p>${h.note ? `<p class="hnote">${esc(h.note)}</p>` : ''}</li>`).join('\n')}</ol>`
  }
  return shell({
    lang,
    title: `${book ? bookName(book, lang) + ' · ' : ''}${t.allHadith} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, path)}
<main id="main" class="wrap register">
${body}
</main>${regScript}`
  })
}

// Personen: naam en biografie in het Arabisch, ook in de NL-weergave (geen ZAD-inhoud).
const personName = (p) => p.name_ar
const arBio = (lang) => lang === 'nl' ? ' lang="ar" dir="rtl"' : ''
const personSub = (p, lang, t) => [t[p.kind] || '', p.death_hijri ? t.died(p.death_hijri) : ''].filter(Boolean).join(' · ')

// book: de personen uit dat boek; zonder book iedereen samen, met per persoon zijn boeken (links).
export function renderPersons ({ lang, persons, book = null, links = new Map() }) {
  const t = { ...T[lang], ...R[lang] }
  const path = book ? `/boek/${book.slug}/personen` : '/personen'
  const books = (p) => {
    const l = links.get(Number(p.id)) || []
    return l.length ? `<small class="pbooks">${t.occurs}: ${l.map((b) => `<a href="${esc(withLang(`/boek/${b.slug}/personen`, lang))}">${esc(bookName(b, lang))}</a>`).join(' · ')}</small>` : ''
  }
  const body = `${book ? `<p><a href="${esc(withLang('/boek/' + book.slug, lang))}">← ${t.toBook}</a> · <a href="${withLang('/personen', lang)}">${t.allPersons}</a></p>` : ''}
<h1${dirAuto(lang)}>${book ? `${t.personsIn}: ${esc(bookName(book, lang))}` : t.allPersons}</h1><p class="lead">${book ? '' : t.personsLead + ' '}${t.personsCount(persons.length)}</p>
<p class="regnote">${t.regNote}</p>
${filterBox(t)}
<ul class="plist rlist">${persons.map((p) => `<li><a href="${esc(withLang('/persoon/' + p.slug, lang))}"><b${arBio(lang)}>${esc(personName(p))}</b></a>
<small>${personSub(p, lang, t)}</small>${book ? '' : books(p)}${p.bio_ar ? `<div class="pbio"${arBio(lang)}>${bioIntro(p.bio_ar, withLang('/persoon/' + p.slug, lang), t)}</div>` : `<small class="pending">${t.bioSoon}</small>`}</li>`).join('\n') || `<li>${t.none}</li>`}</ul>`
  return shell({
    lang,
    title: `${book ? bookName(book, lang) + ' · ' : ''}${t.allPersons} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, path)}
<main id="main" class="wrap register">
${body}
</main>${regScript}`
  })
}

// In een lijst alleen de eerste alinea van een (lange) biografie, met een link naar de volledige.
function bioIntro (html, href, t) {
  const m = /^\s*<p>[\s\S]*?<\/p>/.exec(html)
  if (!m || m[0].length >= html.length - 2 || !/<h3>/.test(html)) return html
  return `${m[0]}<p><a href="${esc(href)}">${t.readMore}</a></p>`
}

export function renderPerson ({ lang, person, mentions }) {
  const t = { ...T[lang], ...R[lang] }
  const bio = person.bio_ar
  return shell({
    lang,
    title: `${personName(person)} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, '/persoon/' + person.slug)}
<main id="main" class="wrap register">
<p><a href="${withLang('/personen', lang)}">← ${t.back}</a></p>
<h1${arBio(lang)}>${esc(personName(person))}</h1>
<p class="lead">${personSub(person, lang, t)}</p>
${bio ? `<div class="pbio"${arBio(lang)}>${bio}</div>` : `<p class="notice">${t.noBio}</p>`}
<h2>${t.mentions}</h2>
${mentions.length ? `<ul class="mlist">${mentions.map((m) => `<li><a href="${esc(m.url)}">${esc(stripTags(m.title))}</a> <small>${esc(m.book || '')}${m.pages.length && !hidePage(m.url) ? ` · ${t.page} ${m.pages.join('، ')}` : ''}</small></li>`).join('\n')}</ul>` : `<p>${t.noMentions}</p>`}
</main>`
  })
}

// Begrippen bij een les (ZAD), onder de tekst.
function glossary (terms, lang) {
  if (!terms.length) return ''
  return `<section class="glossary"><h3>${lang === 'ar' ? 'المصطلحات' : 'Begrippen'}</h3><dl>${terms.map((g) => `<dt><span lang="ar" dir="rtl">${esc(g.term_ar)}</span>${g.translit ? ` <i>${esc(g.translit)}</i>` : ''}${lang === 'nl' && g.term_nl ? ` · ${esc(g.term_nl)}` : ''}</dt>
<dd>${esc(lang === 'ar' ? (g.explanation_ar || g.explanation_nl || '') : (g.explanation_nl || ''))}${g.source ? ` <small>(${esc(g.source)})</small>` : ''}</dd>`).join('\n')}</dl></section>`
}

// /zad: de vier niveaus met de zeven vakken.
export function renderZad ({ lang, books, subjects, levels, levelNames, staff }) {
  const t = T[lang]
  const byKey = new Map(books.map((b) => [`${b.zad_level}:${b.zad_subject}`, b]))
  const title = lang === 'ar' ? 'سلسلة زاد العلمية' : 'ZAD-studiemateriaal'
  const intro = lang === 'ar'
    ? 'ملخصات دراسية لمقررات سلسلة زاد العلمية (إعداد مجموعة زاد): أربعة مستويات، في كل مستوى سبع مواد.'
    : 'Studiesamenvattingen bij de Zad-reeks (سلسلة زاد العلمية, samengesteld door Zad Group): vier niveaus met elk zeven vakken.'
  const soon = lang === 'ar' ? 'قريبًا' : 'binnenkort'
  const lessonsWord = (n) => lang === 'ar' ? `${n} درسًا` : `${n} lessen`
  return shell({
    lang,
    title: `${title} · ${t.site}`,
    bodyClass: 'site',
    body: `${topbar(lang, '/zad')}
<main id="main" class="wrap register zad">
<h1>${title}</h1><p class="lead">${intro}</p>
${levels.map((lvl) => `<section><h2>${esc(levelNames[lang][lvl - 1])}</h2><div class="zadgrid">${subjects.map(([key, ar, nl]) => {
    const b = byKey.get(`${lvl}:${key}`)
    const name = lang === 'ar' ? ar : nl
    // In de Nederlandse weergave staat de Arabische vaknaam klein onder de kop.
    const sub = lang === 'ar' ? '' : `<span class="zar" lang="ar" dir="rtl">${esc(ar)}</span>`
    if (!b) return `<div class="zcell off"><b>${esc(name)}</b>${sub}<small>${soon}</small></div>`
    return `<a class="zcell" href="${esc(withLang('/boek/' + b.slug, lang))}"><b>${esc(name)}</b>${sub}<small>${Number(b.lessons) ? lessonsWord(Number(b.lessons)) : soon}${staff && b.status !== 'published' ? ' · ' + (lang === 'ar' ? 'مسودة' : 'concept') : ''}</small></a>`
  }).join('')}</div></section>`).join('\n')}
</main>`
  })
}
