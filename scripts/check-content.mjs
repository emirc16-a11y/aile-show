#!/usr/bin/env node
// Prüft alle Inhaltsdateien in web/content. Aufruf: node scripts/check-content.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'content');
const errors = [];
const allIds = new Set();
const load = (f) => {
  try { return JSON.parse(readFileSync(join(dir, f), 'utf8')); }
  catch (e) { errors.push(`${f}: kann nicht gelesen werden (${e.message})`); return []; }
};
const checkId = (f, id) => {
  if (!id || typeof id !== 'string') errors.push(`${f}: Eintrag ohne id`);
  else if (allIds.has(id)) errors.push(`${f}: doppelte id ${id}`);
  else allIds.add(id);
};
const norm = (s, loc) => s.toLocaleLowerCase(loc).normalize('NFC');

// Kelime
for (const [f, loc, re] of [
  ['kelime_tr.json', 'tr-TR', /^[a-zçğıöşü]+$/u],
  ['kelime_de.json', 'de-DE', /^[a-zäöü]+$/u],
]) {
  const list = load(f);
  const perLen = {};
  const answers = new Set();
  for (const w of list) {
    checkId(f, w.id);
    const a = (w.antwort || '').normalize('NFC');
    if (a !== norm(a, loc)) errors.push(`${f} ${w.id}: Antwort bitte klein schreiben (${a})`);
    if (!re.test(norm(a, loc))) errors.push(`${f} ${w.id}: ungültige Zeichen in "${a}"`);
    const len = [...a.toLocaleUpperCase(loc)].length;
    if (len < 4 || len > 10) errors.push(`${f} ${w.id}: Länge ${len} (4–10 erlaubt) "${a}"`);
    perLen[len] = (perLen[len] || 0) + 1;
    if (answers.has(norm(a, loc))) errors.push(`${f} ${w.id}: doppelte Antwort "${a}"`);
    answers.add(norm(a, loc));
    if (!w.umschreibung || w.umschreibung.length < 10) errors.push(`${f} ${w.id}: Umschreibung fehlt/zu kurz`);
    else if (norm(w.umschreibung, loc).includes(norm(a, loc))) errors.push(`${f} ${w.id}: Antwort steckt in der Umschreibung`);
    if (![1, 2, 3].includes(w.schwierigkeit)) errors.push(`${f} ${w.id}: schwierigkeit muss 1, 2 oder 3 sein`);
  }
  for (let l = 4; l <= 10; l++) {
    if ((perLen[l] || 0) < 20) errors.push(`${f}: nur ${perLen[l] || 0} Wörter mit ${l} Buchstaben (mind. 20)`);
  }
  console.log(`${f}: ${list.length} Wörter`, JSON.stringify(perLen));
}

// Pantomime
{
  const f = 'pantomime.json';
  const KATS = ['taetigkeit', 'tier', 'beruf', 'sport', 'gegenstand'];
  const list = load(f);
  const seen = new Set();
  const perKat = {};
  for (const p of list) {
    checkId(f, p.id);
    if (!KATS.includes(p.kategorie)) errors.push(`${f} ${p.id}: ungültige Kategorie ${p.kategorie}`);
    if (!p.de || !p.tr) errors.push(`${f} ${p.id}: de oder tr fehlt`);
    const k = norm(p.de || '', 'de-DE');
    if (seen.has(k)) errors.push(`${f} ${p.id}: doppelt "${p.de}"`);
    seen.add(k);
    perKat[p.kategorie] = (perKat[p.kategorie] || 0) + 1;
    if (![1, 2, 3].includes(p.schwierigkeit)) errors.push(`${f} ${p.id}: schwierigkeit muss 1, 2 oder 3 sein`);
  }
  console.log(`${f}: ${list.length} Begriffe`, JSON.stringify(perKat));
}

// Fragen
{
  const f = 'fragen.json';
  const list = load(f);
  const seen = new Set();
  for (const q of list) {
    checkId(f, q.id);
    if (!q.de || !q.de.includes('{name}')) errors.push(`${f} ${q.id}: de ohne {name}`);
    if (!q.tr || !q.tr.includes('{name}')) errors.push(`${f} ${q.id}: tr ohne {name}`);
    if (q.tr && /\{name\}['’]/.test(q.tr)) errors.push(`${f} ${q.id}: im Türkischen folgt auf {name} ein Apostroph`);
    if (seen.has(q.de)) errors.push(`${f} ${q.id}: doppelte Frage`);
    seen.add(q.de);
  }
  console.log(`${f}: ${list.length} Fragen`);
}

// Mahalle Kralı
{
  const f = 'mahalle.json';
  const m = load(f);
  const R = m.regeln || {};
  for (const k of ['startgeld', 'maas', 'runden', 'chips', 'entscheidungSek', 'handelSek', 'zielSek']) {
    if (!(R[k] > 0)) errors.push(`${f}: regeln.${k} fehlt`);
  }
  const felder = m.felder || [];
  const typen = new Set(['start', 'laden', 'karte', 'pause', 'zabita', 'bayram']);
  if (felder.length !== 24) errors.push(`${f}: ${felder.length} Felder (24 erwartet)`);
  if (!felder[0] || felder[0].typ !== 'start') errors.push(`${f}: Feld 0 muss start sein`);
  let laeden = 0;
  felder.forEach((x, i) => {
    if (!typen.has(x.typ)) errors.push(`${f} Feld ${i}: unbekannter typ ${x.typ}`);
    if (!x.name) errors.push(`${f} Feld ${i}: Name fehlt`);
    if (x.typ !== 'laden') return;
    laeden++;
    if (!m.gruppen || !m.gruppen[x.gruppe]) errors.push(`${f} ${x.name}: unbekannte Gruppe ${x.gruppe}`);
    const p = x.preis;
    const want = [p / 2, p * 1.5, p * 2.5].map(Math.round);
    if (!Array.isArray(x.miete) || x.miete.join() !== want.join()) errors.push(`${f} ${x.name}: Miete ${x.miete} statt ${want}`);
    if (x.ausbau !== Math.round(p / 2)) errors.push(`${f} ${x.name}: Ausbau ${x.ausbau} statt ${Math.round(p / 2)}`);
  });
  for (const [g, v] of Object.entries(m.gruppen || {})) {
    if (!v.de || !v.tr || !/^#[0-9A-Fa-f]{6}$/.test(v.farbe || '')) errors.push(`${f} Gruppe ${g}: de/tr/farbe fehlt`);
    if (!felder.some((x) => x.gruppe === g)) errors.push(`${f} Gruppe ${g}: kein Laden`);
  }
  for (const k of m.karten || []) {
    checkId(f, k.id);
    for (const l of ['de', 'tr']) if (!k[l] || !k[l].titel || !k[l].text) errors.push(`${f} ${k.id}: ${l}-Text fehlt`);
  }
  for (const z of m.ziele || []) {
    checkId(f, z.id);
    if (!(z.bonus > 0)) errors.push(`${f} ${z.id}: bonus fehlt`);
    if (!z.de || !z.tr) errors.push(`${f} ${z.id}: de/tr fehlt`);
  }
  if ((m.karten || []).length < 12) errors.push(`${f}: weniger als 12 Karten`);
  if ((m.ziele || []).length < 6) errors.push(`${f}: weniger als 6 Ziele`);
  console.log(`${f}: ${felder.length} Felder, ${laeden} Läden, ${(m.karten || []).length} Karten, ${(m.ziele || []).length} Ziele`);
}

if (errors.length) {
  console.error(`\n${errors.length} Fehler:\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log('\nAlles in Ordnung.');
