# بحوث علمية – vaste opmaak

Elk onderzoek is een artikel van de soort `research` en verschijnt op `/buhuth` en `/artikel/<slug>`.
De tekst is gewone HTML met deze klassen (de site en de PDF gebruiken dezelfde opmaak):

- `div.r-head` bovenaan: `p.r-sub` (ondertitel), `p.r-by` (auteur), `p.r-date` (datum). Komt in de kop onder de titel.
- `p.r-pdf` met een link naar de PDF (`/buhuth/pdf/<slug>.pdf`): wordt de knop "تحميل PDF".
- `div.r-abstract` met `h2` ملخص البحث: blauw vlak.
- `h2` = hoofddeel (المبحث), `h3`/`h4` = onderdelen. Uit `h2`/`h3` wordt de inhoudsopgave gemaakt.
- `span.ayah` (Koran, groen), `span.r-hadith` (hadith, bruin; bewust niet `hadith`, zodat ze niet in het hadithregister komen).
- `div.r-nass` (groen vlak): een brontekst, met `p.r-src` voor de bron.
- `div.r-qawl` (beige vlak): uitspraak van een geleerde, naam in `b`, bron in `p.r-src`.
- `div.r-box` (blauw vlak): المسألة, خلاصة, توصية.
- `span.r-quote` (citaat in de lopende tekst), `p.r-label` (tussenkop in vet), `p.r-note`, `p.r-end` (slotzin), `ol.r-refs` (bronnenlijst), `table.r-tbl`.

PDF maken: `node scripts/buhuth-pdf.mjs <slug>` schrijft `buhuth/pdf/<slug>.pdf` (LibreOffice).
