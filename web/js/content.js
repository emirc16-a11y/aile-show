// Lädt die Inhaltsdateien und zieht Einträge ohne Wiederholung.
// Der Verlauf (welche IDs schon dran waren) liegt im localStorage des Fernsehers.
import { shuffle } from './util.js';

const FILES = ['kelime_tr', 'kelime_de', 'pantomime', 'fragen', 'mahalle'];
const HKEY = 'aile.played';

export function loadContent(base) {
  return Promise.all(FILES.map((f) => fetch(base + 'content/' + f + '.json', { cache: 'no-cache' })
    .then((r) => { if (!r.ok) throw new Error(f); return r.json(); })))
    .then((lists) => {
      const c = {};
      FILES.forEach((f, i) => { c[f] = lists[i]; });
      return makePool(c);
    });
}

function readHistory() {
  try { return JSON.parse(localStorage.getItem(HKEY) || '{}'); } catch (e) { return {}; }
}
function writeHistory(h) {
  try { localStorage.setItem(HKEY, JSON.stringify(h)); } catch (e) { /* voll */ }
}

export function resetHistory() { try { localStorage.removeItem(HKEY); } catch (e) { /* egal */ } }

export function historyCount() {
  const h = readHistory();
  let n = 0;
  Object.keys(h).forEach((k) => { n += Object.keys(h[k] || {}).length; });
  return n;
}

function makePool(c) {
  // reserved: in diesem Spiel schon gezogen, auch wenn der Verlauf zwischendurch freigegeben wird
  const reserved = {};

  function draw(file, filter, prefer) {
    const all = c[file] || [];
    const h = readHistory();
    const played = h[file] || (h[file] = {});
    const res = reserved[file] || (reserved[file] = {});
    let cand = all.filter((x) => filter(x) && !res[x.id]);
    if (!cand.length) return null;
    let fresh = cand.filter((x) => !played[x.id]);
    if (prefer) {
      const pf = fresh.filter(prefer);
      if (pf.length) fresh = pf;
    }
    let item;
    if (fresh.length) {
      item = shuffle(fresh)[0];
    } else {
      // Vorrat aufgebraucht: die am längsten zurückliegenden wieder freigeben
      cand.sort((a, b) => (played[a.id] || 0) - (played[b.id] || 0));
      const oldest = cand.slice(0, Math.max(1, Math.ceil(cand.length / 3)));
      let po = prefer ? oldest.filter(prefer) : oldest;
      if (!po.length) po = oldest;
      item = shuffle(po)[0];
    }
    played[item.id] = Date.now();
    res[item.id] = true;
    writeHistory(h);
    return item;
  }

  return {
    raw: c,
    draw: draw,
    newGame() { Object.keys(reserved).forEach((k) => { delete reserved[k]; }); },
    sizes() {
      return { kelime_tr: c.kelime_tr.length, kelime_de: c.kelime_de.length, pantomime: c.pantomime.length, fragen: c.fragen.length };
    },
  };
}
