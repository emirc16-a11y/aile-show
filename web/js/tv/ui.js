// Bausteine für den Fernseher (1280×720-Bühne). Liefern HTML-Strings.
import { esc, avatar, fmt, byId, active, CHECK_SVG, CLOCK_SVG, color } from '../util.js';
import { t } from '../i18n.js';

// Kopfzeile: Runden-Abzeichen + Name | Chip mit Avatar | rechts Uhr oder Info
export function header(o) {
  const badge = '<span class="badge' + (o.final ? ' red' : '') + '">' + esc(o.badge) + '</span>';
  const chip = o.chip
    ? '<div class="chip hs" style="--g:12px">' + avatar(o.chip.p, 44) + '<span>' + esc(o.chip.text) + '</span></div>'
    : '<div></div>';
  return '<div class="head">' +
    '<div class="hs" style="--g:12px">' + badge + '<h1 class="htitle">' + esc(o.title) + '</h1></div>' +
    chip +
    '<div class="hright">' + (o.right || '') + '</div>' +
    '</div>';
}

export function clockPill(name) {
  return '<div class="pill-red hs" style="--g:10px">' + CLOCK_SVG(26) +
    '<span class="num" data-timer="' + name + '">0:00</span></div>';
}

// Punkteleiste unten
export function scorebar(game, hiPid, champ) {
  const ps = active(game);
  const cols = Math.min(Math.max(ps.length, 3), 6);
  const small = ps.length > 6;
  let h = '<div class="scores' + (small ? ' small' : '') + '" style="grid-template-columns:repeat(' + (small ? Math.ceil(ps.length / 2) : cols) + ',minmax(0,1fr))">';
  ps.forEach((p) => {
    const c = color(p);
    h += '<div class="score' + (p.online ? '' : ' off') + '"' + (p.id === hiPid ? ' style="box-shadow:inset 0 0 0 2px ' + c.bg + '"' : '') + '>' +
      avatar(p, small ? 32 : 40, { crown: champ && champ === p.name }) +
      '<span class="sname">' + esc(p.name) + '</span>' +
      '<span class="spts num">' + fmt(p.score) + '</span></div>';
  });
  return h + '</div>';
}

// Buchstabenfelder (groß)
export function tiles(len, revealed, opts) {
  const o = opts || {};
  const max = o.width || 1168;
  const gap = len > 8 ? 10 : 14;
  const size = Math.min(o.size || 112, Math.floor((max - (len - 1) * gap) / len));
  let h = '<div class="tiles" style="--g:' + gap + 'px">';
  for (let i = 0; i < len; i++) {
    const ch = revealed && revealed[i];
    h += ch
      ? '<span class="tile on" style="width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.57) + 'px">' + esc(ch) + '</span>'
      : '<span class="tile" style="width:' + size + 'px;height:' + size + 'px"></span>';
  }
  return h + '</div>';
}

export function langTag(lang, tvLang, red) {
  return '<span class="tag' + (red ? ' red' : '') + '">' + t(tvLang, lang === 'tr' ? 'langTR' : 'langDE') + '</span>';
}

export function pName(game, pid) { const p = byId(game.players, pid); return p ? p.name : '?'; }

export function bigCard(title, sub, extra) {
  return '<div class="card center vs" style="--g:14px;padding:40px 48px">' +
    '<div class="big-title">' + title + '</div>' +
    (sub ? '<div class="soft" style="font-size:24px;line-height:1.4">' + sub + '</div>' : '') +
    (extra || '') + '</div>';
}

export { CHECK_SVG };
