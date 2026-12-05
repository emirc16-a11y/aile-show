// Kleine Helfer, die Fernseher und Handy gemeinsam nutzen.
// Bewusst ohne ?. und ?? geschrieben, damit es auch im älteren Fire-TV-WebView läuft.

export const COLORS = [
  { bg: '#FF8A3D', fg: '#1A0E00' },
  { bg: '#4FC3F7', fg: '#00151E' },
  { bg: '#B388FF', fg: '#12002E' },
  { bg: '#5EE6A8', fg: '#00200F' },
  { bg: '#FF6F91', fg: '#2A000B' },
  { bg: '#7FDBDA', fg: '#002221' },
  { bg: '#F4A261', fg: '#241000' },
  { bg: '#E2E8F0', fg: '#0A1433' },
];

export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function uid(n) {
  const a = 'abcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < (n || 10); i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export function roomCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // ohne I und O
  let s = '';
  for (let i = 0; i < 4; i++) s += a[Math.floor(Math.random() * a.length)];
  return s;
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

export function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

// 2100 -> "2.100", -300 -> "−300"
export function fmt(n) {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (neg ? '−' : '') + s;
}

export function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

export function initial(name) {
  const c = String(name || '?').trim().charAt(0);
  return c.toLocaleUpperCase('tr-TR');
}

export function upper(s, lang) { return String(s).toLocaleUpperCase(lang === 'tr' ? 'tr-TR' : 'de-DE'); }

export function color(p) { return COLORS[(p && p.color) || 0] || COLORS[0]; }

// Runder Avatar mit Anfangsbuchstabe
export function avatar(p, size, opts) {
  const c = color(p);
  const s = size || 40;
  const o = opts || {};
  const crown = o.crown ? '<span class="av-crown" aria-label="Champion">' + CROWN_SVG + '</span>' : '';
  return '<span class="av" style="width:' + s + 'px;height:' + s + 'px;font-size:' + Math.round(s * 0.45) +
    'px;background:' + c.bg + ';color:' + c.fg + (o.dim ? ';opacity:.45' : '') + '">' + esc(initial(p && p.name)) + crown + '</span>';
}

export const CROWN_SVG = '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true"><path fill="#FFC233" stroke="#1A1300" stroke-width="1.2" stroke-linejoin="round" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/></svg>';
export const CHECK_SVG = (c, w) => '<svg aria-hidden="true" width="' + (w || 24) + '" height="' + (w || 24) + '" viewBox="0 0 24 24" fill="none" stroke="' + c + '" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
export const CROSS_SVG = (c, w) => '<svg aria-hidden="true" width="' + (w || 24) + '" height="' + (w || 24) + '" viewBox="0 0 24 24" fill="none" stroke="' + c + '" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
export const CLOCK_SVG = (w) => '<svg aria-hidden="true" width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/></svg>';

// ---- Uhren --------------------------------------------------------------
// game.timers[name] = { endsAt: Zahl|null, left: ms, total: ms }
export function tStart(game, name, ms) {
  if (!game.timers) game.timers = {};
  game.timers[name] = { endsAt: Date.now() + ms, left: ms, total: ms };
}
export function tStop(game, name) {
  const t = game.timers && game.timers[name];
  if (t && t.endsAt) { t.left = Math.max(0, t.endsAt - Date.now()); t.endsAt = null; }
}
export function tResume(game, name) {
  const t = game.timers && game.timers[name];
  if (t && !t.endsAt) t.endsAt = Date.now() + t.left;
}
export function tClear(game, name) { if (game.timers) delete game.timers[name]; }
export function tLeft(timers, name, now) {
  const t = timers && timers[name];
  if (!t) return 0;
  if (t.endsAt) return Math.max(0, t.endsAt - now);
  return t.left;
}
export function tRunning(timers, name) { const t = timers && timers[name]; return !!(t && t.endsAt); }
export function tDone(game, name) {
  const t = game.timers && game.timers[name];
  return !!(t && t.endsAt && Date.now() >= t.endsAt);
}

export function byId(players, id) {
  for (let i = 0; i < players.length; i++) if (players[i].id === id) return players[i];
  return null;
}

// Spieler, die gerade mitspielen (nicht die, die erst zur nächsten Runde dazukommen)
export function active(game) { return game.players.filter((p) => !p.pending); }

export function clone(o) { return JSON.parse(JSON.stringify(o)); }

// Name in Fragen einsetzen. Deutsch: "er/sie" je nach Angabe ersetzen.
export function fillName(text, p, lang) {
  let s = String(text);
  if (lang === 'de') {
    if (p && (p.pron === 'er' || p.pron === 'sie')) {
      s = s.replace(/\ber\/sie\b/g, p.pron).replace(/\bEr\/Sie\b/g, p.pron === 'er' ? 'Er' : 'Sie');
      // Possessiv-Varianten, falls vorhanden
      s = s.replace(/\bsein\/ihr/g, p.pron === 'er' ? 'sein' : 'ihr');
      s = s.replace(/\bihn\/sie\b/g, p.pron === 'er' ? 'ihn' : 'sie');
      s = s.replace(/\bihm\/ihr\b/g, p.pron === 'er' ? 'ihm' : 'ihr');
    } else {
      s = s.replace(/\ber\/sie\b/g, p ? p.name : 'er/sie').replace(/\bEr\/Sie\b/g, p ? p.name : 'Er/Sie');
    }
  }
  return s.split('{name}').join(p ? p.name : '?');
}
