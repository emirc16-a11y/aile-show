// Bausteine für die Handy-Ansicht. Liefern HTML-Strings.
import { esc, avatar, CLOCK_SVG } from '../util.js';

export function top(me, sub, right) {
  return '<div class="ptop hs" style="--g:12px">' + avatar(me, 44) +
    '<div class="grow"><div class="pname">' + esc(me.name) + '</div><div class="psub">' + esc(sub) + '</div></div>' +
    (right || '') + '</div>';
}

export function timerPill(name) {
  return '<span class="ppill hs" style="--g:6px">' + CLOCK_SVG(18) + '<span class="num" data-timer="' + name + '">0:00</span></span>';
}

export function x2Pill() { return '<span class="pgold-pill">×2</span>'; }

// Großer Knopf. act = Aktion als JSON-String im data-Attribut
export function btn(label, sub, act, kind, disabled) {
  return '<button type="button" class="pbtn ' + (kind || 'gold') + '"' + (disabled ? ' disabled' : '') +
    ' data-act=\'' + esc(JSON.stringify(act)) + '\'>' +
    '<span class="pbtn-l">' + esc(label) + '</span>' + (sub ? '<span class="pbtn-s">' + esc(sub) + '</span>' : '') + '</button>';
}

export function miniTiles(len, revealed) {
  let h = '<div class="mtiles">';
  for (let i = 0; i < len; i++) {
    const ch = revealed && revealed[i];
    h += ch ? '<span class="mt on">' + esc(ch) + '</span>' : '<span class="mt"></span>';
  }
  return h + '</div>';
}

export function card(inner, cls) { return '<div class="pcard ' + (cls || '') + '">' + inner + '</div>'; }

export function note(text) { return '<p class="pnote">' + text + '</p>'; }
