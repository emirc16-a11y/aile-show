// Handy: zeigt, was der Fernseher sendet, und schickt Knopfdrücke zurück.
import { connect } from '../net.js';
import { uid, esc, avatar, byId, active, fmt, clock, tLeft, CROWN_SVG } from '../util.js';
import { t, uiLang } from '../i18n.js';
import { ROUNDS } from '../rounds/index.js';
import { LENGTHS, estimate, estimateGame } from '../state.js';
import { useData } from '../rounds/mahalle.js';
import { top, btn, card, note } from './ui.js';

const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
let room = (params.get('r') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);

function readJSON(k, d) { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } }
// ?p=… nur zum Testen: mehrere "Handys" in einem Browser
const tag = (params.get('p') || '').replace(/[^a-z0-9]/gi, '').slice(0, 8);
const PKEY = 'aile.pid' + (tag ? '.' + tag : '');
const FKEY = 'aile.profile' + (tag ? '.' + tag : '');
let pid = localStorage.getItem(PKEY);
if (!pid) { pid = uid(12); localStorage.setItem(PKEY, pid); }
const profile = readJSON(FKEY, { name: '', lang: 'mix', diff: 2, pron: '' });

let net = null;
let game = null;
let priv = null;
let offset = 0;
let status = 'connecting';
let joinError = '';
let editing = false;
let menuOpen = false;
let confirmUi = null; // { text, act }
let lastMain = '';
let gotState = false;
let wasActive = false;
let helloTimer = null;
let lastAutoJoin = 0;
function jkey() { return 'aile.joined.' + room + (tag ? '.' + tag : ''); }
let wakeLock = null;
// Nur auf diesem Handy: Zwischenstände von Eingaben (Gebot, Handelsangebot)
const local = {};

function L() { const me = game && byId(game.players, pid); return me ? uiLang(me) : (profile.lang === 'tr' ? 'tr' : (navigator.language || '').indexOf('tr') === 0 && !profile.name ? 'tr' : 'de'); }

// ---------- Senden ----------
function send(a) {
  if (!net) return;
  net.send('act', { from: pid, a: a });
}

// ---------- Bildschirme ----------
function seg(name, options, value) {
  return '<div class="seg">' + options.map((o) => '<button type="button" class="' + (String(o[0]) === String(value) ? 'on' : '') +
    '" data-ui="seg" data-name="' + name + '" data-val="' + o[0] + '">' + esc(o[1]) + '</button>').join('') + '</div>';
}

function joinScreen() {
  const lang = profile.lang === 'tr' ? 'tr' : 'de';
  return {
    main: '<div class="vs" style="--g:6px"><span class="redpill" style="align-self:flex-start;background:#E8323C;color:#fff;font-weight:700;font-size:14px;padding:5px 11px;border-radius:999px">' + t(lang, 'show') + '</span>' +
      '<h1 style="margin:0;font-size:48px;font-weight:900;line-height:1"><span class="gold">AİLE</span> SHOW</h1>' +
      '<div class="muted" style="font-size:15px">' + t(lang, 'raum') + ' <b style="color:#fff;letter-spacing:3px">' + esc(room) + '</b></div></div>' +
      (joinError ? '<div class="perr">' + esc(joinError) + '</div>' : '') +
      '<div class="vs" style="--g:8px"><label class="plabel" for="name">' + t(lang, 'deinName') + '</label>' +
      '<input id="name" class="pinput" maxlength="16" autocomplete="nickname" enterkeyhint="done" placeholder="' + esc(t(lang, 'namePh')) + '" value="' + esc(profile.name) + '"></div>' +
      '<div class="vs" style="--g:8px"><div class="plabel" style="font-weight:700;color:#fff">' + t(lang, 'sprache') + '</div>' + seg('lang', [['tr', 'Türkçe'], ['de', 'Deutsch'], ['mix', t(lang, 'langOptMIX')]], profile.lang) +
      '<div class="psoft small">' + t(lang, 'spracheHint') + '</div></div>' +
      '<div class="vs" style="--g:8px"><div class="plabel" style="font-weight:700;color:#fff">' + t(lang, 'anrede') + '</div>' + seg('pron', [['er', t(lang, 'pronEr')], ['sie', t(lang, 'pronSie')], ['', t(lang, 'pronName')]], profile.pron) +
      '<div class="psoft small">' + t(lang, 'anredeHint') + '</div></div>' +
      '<div class="pbottom">' + '<button type="button" class="pbtn gold" data-ui="join"><span class="pbtn-l">' + t(lang, 'losGehts') + '</span></button></div>',
  };
}

function codeScreen() {
  const lang = L();
  return {
    main: '<h1 style="margin:0;font-size:48px;font-weight:900;line-height:1"><span class="gold">AİLE</span> SHOW</h1>' +
      note(t(lang, 'keinRaum')) +
      '<div class="vs" style="--g:8px"><label class="plabel" for="code">' + t(lang, 'codeEingeben') + '</label>' +
      '<input id="code" class="pinput" maxlength="4" autocapitalize="characters" style="letter-spacing:8px;font-size:32px;text-align:center;text-transform:uppercase"></div>' +
      '<button type="button" class="pbtn gold" data-ui="code"><span class="pbtn-l">' + t(lang, 'weiter') + '</span></button>',
  };
}

function waitScreen(msg) {
  return { main: '<h1 style="margin:0;font-size:48px;font-weight:900;line-height:1"><span class="gold">AİLE</span> SHOW</h1>' + card('<div class="psoft live">' + esc(msg) + '</div>', 'center') };
}

function lobbyScreen(me) {
  const lang = L();
  const isHost = game.hostId === pid;
  const host = byId(game.players, game.hostId);
  let list = '';
  game.players.forEach((p) => {
    list += '<div class="prow2">' + avatar(p, 32) + '<span style="flex:1;font-weight:700;font-size:17px">' + esc(p.name) +
      (p.id === game.hostId ? ' <span style="display:inline-block;width:16px;height:16px;vertical-align:-2px">' + CROWN_SVG + '</span>' : '') + '</span>' +
      '<span class="tag">' + t(lang, p.lang === 'tr' ? 'langTR' : p.lang === 'de' ? 'langDE' : 'langMIX') + '</span></div>';
  });
  const n = game.players.length;
  let hostPart = '';
  if (isHost) {
    hostPart = card('<div class="hs" style="--g:8px"><span style="display:inline-block;width:22px;height:22px">' + CROWN_SVG + '</span><b>' + t(lang, 'duBistHost') + '</b></div>' +
      '<div class="psoft">' + t(lang, 'hostInfo') + '</div>' +
      '<div class="plabel">' + t(lang, 'spielWahl') + '</div>' +
      '<div class="seg">' + [['quiz', t(lang, 'g_quiz')], ['mahalle', t(lang, 'r_mahalle')]].map((g) => '<button type="button" class="' + (game.game === g[0] ? 'on' : '') + '" data-act=\'' + esc(JSON.stringify({ type: 'host:game', value: g[0] })) + '\'>' + esc(g[1]) + '</button>').join('') + '</div>' +
      '<div class="psoft small">' + esc(game.game === 'mahalle' ? t(lang, 'g_mahalle_sub') : t(lang, 'g_quiz_sub')) + '</div>' +
      (game.game === 'mahalle' ? '' : '<div class="plabel">' + t(lang, 'spiellaenge') + '</div>' +
      '<div class="seg">' + ['kurz', 'normal', 'lang'].map((k) => '<button type="button" class="' + (game.length === k ? 'on' : '') + '" data-act=\'' + esc(JSON.stringify({ type: 'host:length', value: k })) + '\'>' +
        t(lang, 'len' + k.charAt(0).toUpperCase() + k.slice(1)) + '</button>').join('') + '</div>')) +
      (n < 2 ? note(t(lang, 'allein')) : '') +
      '<div class="pbottom">' + btn(t(lang, 'showStarten'), t(lang, 'mitN', { n: n, d: t(lang, 'minutes', { n: estimateGame(game, Math.max(n, 1)) }) }), { type: 'host:start' }, 'gold') + '</div>';
  }
  return {
    main: top(me, t(lang, 'duBistDabei')) +
      card('<div class="plabel">' + t(lang, 'dabei') + ' · ' + t(lang, 'ofN', { n: n }) + '</div><div class="plist2">' + list + '</div>') +
      (isHost ? '' : card('<div class="plabel">' + t(lang, 'spielWahl') + '</div><div class="ph2">' + esc(game.game === 'mahalle' ? t(lang, 'r_mahalle') : t(lang, 'g_quiz')) + '</div>') + note(esc(t(lang, 'warteStart', { name: host ? host.name : '…' })))) +
      '<button type="button" class="pbtn ghost" data-ui="edit"><span class="pbtn-l small">' + t(lang, 'bearbeiten') + '</span></button>' +
      hostPart,
  };
}

function introScreen(me) {
  const lang = L();
  const id = game.plan[game.roundIdx];
  let text = t(lang, 'intro_' + id);
  if (id === 'pantomime' && active(game).length >= 5) text = t(lang, 'intro_pantomime_team');
  const final = id === 'werkenntwen';
  return {
    main: top(me, id === 'mahalle' ? t(lang, 'mkSpielBadge') : final ? t(lang, 'finale') : t(lang, 'runde', { n: game.roundIdx + 1 })) +
      card('<h1 class="ph1">' + esc(t(lang, final ? 'r_werkenntwen_short' : 'r_' + id)) + '</h1>' + (final ? '<span class="pgold-pill" style="align-self:flex-start">' + t(lang, 'x2') + '</span>' : '') +
        '<div class="psoft">' + esc(text) + '</div>') +
      (game.hostId === pid ? '<div class="pbottom">' + btn(t(lang, 'weiter'), '', { type: 'host:next' }, 'gold') + '</div>' : note(t(lang, 'gleich'))),
  };
}

function ranking() { return active(game).slice().sort((a, b) => b.score - a.score || a.joined - b.joined); }

function rankList(lang) {
  let h = '';
  let place = 0, last = null;
  ranking().forEach((p, i) => {
    if (p.score !== last) { place = i + 1; last = p.score; }
    h += '<div class="prow2"><b class="muted" style="width:26px">' + place + '.</b>' + avatar(p, 32) + '<span style="flex:1;font-weight:700;font-size:17px">' + esc(p.name) +
      '</span><b class="gold num">' + (game.game === 'mahalle' && game.phase !== 'lobby' ? '₺' : '') + fmt(p.score) + '</b></div>';
  });
  return '<div class="plist2">' + h + '</div>';
}

function myPlace() {
  const r = ranking();
  let place = 0, last = null;
  for (let i = 0; i < r.length; i++) { if (r[i].score !== last) { place = i + 1; last = r[i].score; } if (r[i].id === pid) return place; }
  return 0;
}

function zwischenScreen(me) {
  const lang = L();
  return {
    main: top(me, t(lang, 'zwischenstand')) +
      card('<h1 class="ph1">' + esc(t(lang, 'deinPlatz', { n: myPlace() })) + '</h1>' + rankList(lang)) +
      (game.hostId === pid ? '<div class="pbottom">' + btn(t(lang, 'weiter'), '', { type: 'host:next' }, 'gold') + '</div>' : note(t(lang, 'gleichWeiter'))),
  };
}

function siegerScreen(me) {
  const lang = L();
  const r = ranking();
  const first = r[0], lastP = r[r.length - 1];
  return {
    main: top(me, t(lang, 'siegerehrung')) +
      card('<h1 class="ph1 gold">' + esc(t(lang, game.game === 'mahalle' ? 'mkKrali' : 'gewinnt', { name: first ? first.name : '' })) + '</h1>' +
        '<div class="psoft">' + esc(t(lang, 'deinPlatz', { n: myPlace() })) + '</div>' + rankList(lang) +
        (r.length > 1 ? '<div class="ph2">' + esc(t(lang, 'cay', { name: lastP.name })) + '</div>' : '')) +
      (game.hostId === pid ? '<div class="pbottom">' + btn(t(lang, 'nochmal'), '', { type: 'host:next' }, 'gold') + '</div>' : ''),
  };
}

function actAsFor(isHost) {
  if (!isHost || game.phase !== 'round' || !game.round) return null;
  const R = ROUNDS[game.round.id];
  const ap = R && R.activePid ? R.activePid(game) : null;
  if (!ap || ap === pid) return null;
  const p = byId(game.players, ap);
  return p && !p.online ? ap : null;
}

function hostSheet(me) {
  const lang = L();
  const g = game;
  let h = '<div class="sheet"><div class="sheet-in">' +
    '<div class="hs" style="--g:10px"><span style="display:inline-block;width:24px;height:24px">' + CROWN_SVG + '</span><h1 class="ph2 grow">' + t(lang, 'hostMenu') + '</h1>' +
    '<button type="button" class="mini" data-ui="menu">' + t(lang, 'schliessen') + '</button></div>';
  if (confirmUi) {
    h += card('<div class="ph2">' + esc(confirmUi.text) + '</div><div class="pduo">' +
      '<button type="button" class="pbtn ghost sm" data-ui="nope"><span class="pbtn-l small">' + t(lang, 'nein') + '</span></button>' +
      '<button type="button" class="pbtn red sm" data-ui="yes"><span class="pbtn-l small">' + t(lang, 'ja') + '</span></button></div>');
    return h + '</div></div>';
  }
  if (g.phase !== 'lobby') {
    h += g.paused ? btn(t(lang, 'fortsetzen'), '', { type: 'host:resume' }, 'gold') : btn(t(lang, 'pause'), '', { type: 'host:pause' }, 'dark');
    if (g.phase === 'intro' || g.phase === 'zwischen' || g.phase === 'sieger') h += btn(t(lang, 'weiter'), '', { type: 'host:next' }, 'gold');
    if (g.phase === 'round' || g.phase === 'intro') h += '<button type="button" class="pbtn ghost" data-ui="confirm" data-text="' + esc(t(lang, 'rundeSkip')) + '?" data-act2=\'' + esc(JSON.stringify({ type: 'host:skip' })) + '\'><span class="pbtn-l small">' + t(lang, 'rundeSkip') + '</span></button>';
  }
  const teams = g.phase === 'round' && g.round && g.round.teams;
  h += '<div class="plabel">' + t(lang, 'punkteKorr') + ' · ' + t(lang, 'spieler') + '</div>';
  g.players.forEach((p) => {
    h += '<div class="hrow">' + avatar(p, 32, { dim: !p.online }) + '<span class="nm">' + esc(p.name) + ' <span class="muted num" style="font-weight:500">' + fmt(p.score) + '</span>' +
      (teams && teams[p.id] ? ' <span class="tag">' + t(lang, 'team', { n: teams[p.id] }) + '</span>' : '') + '</span>' +
      '<button type="button" class="mini red" data-act=\'' + esc(JSON.stringify({ type: 'host:adjust', pid: p.id, delta: -100 })) + '\'>−100</button>' +
      '<button type="button" class="mini gold" data-act=\'' + esc(JSON.stringify({ type: 'host:adjust', pid: p.id, delta: 100 })) + '\'>+100</button></div>';
    let extra = '';
    if (teams && teams[p.id]) extra += '<button type="button" class="mini" data-act=\'' + esc(JSON.stringify({ type: 'host:team', pid: p.id })) + '\'>' + t(lang, 'teamWechsel') + '</button>';
    if (p.id !== pid) {
      extra += '<button type="button" class="mini" data-act=\'' + esc(JSON.stringify({ type: 'host:host', pid: p.id })) + '\'>' + t(lang, 'hostGeben') + '</button>';
      extra += '<button type="button" class="mini" data-ui="confirm" data-text="' + esc(p.name + ': ' + t(lang, 'entfernen')) + '?" data-act2=\'' + esc(JSON.stringify({ type: 'host:kick', pid: p.id })) + '\'>' + t(lang, 'entfernen') + '</button>';
    }
    if (extra) h += '<div class="hs" style="--g:8px;justify-content:flex-end;margin-top:6px">' + extra + '</div>';
  });
  if (g.phase !== 'lobby') {
    h += '<button type="button" class="pbtn red" data-ui="confirm" data-text="' + esc(t(lang, 'spielEndeSicher')) + '" data-act2=\'' + esc(JSON.stringify({ type: 'host:end' })) + '\'><span class="pbtn-l small">' + t(lang, 'spielEnde') + '</span></button>';
  }
  return h + '</div></div>';
}

function compute() {
  const lang = L();
  if (!room) return codeScreen();
  if (!gotState) return waitScreen(status === 'online' ? t(lang, 'verbinde') : t(lang, 'verbinde'));
  const me = byId(game.players, pid);
  if (!me || editing) return joinScreen();
  if (me.pending) return { main: top(me, t(lang, 'duBistDabei')) + card('<div class="psoft">' + t(lang, 'wartenNaechste') + '</div>') };
  let v;
  if (game.phase === 'lobby') v = lobbyScreen(me);
  else if (game.phase === 'intro') v = introScreen(me);
  else if (game.phase === 'zwischen') v = zwischenScreen(me);
  else if (game.phase === 'sieger') v = siegerScreen(me);
  else {
    const R = ROUNDS[game.round.id];
    v = R.phone(game, me, priv, { lang: lang, isHost: game.hostId === pid, actAs: actAsFor(game.hostId === pid), local: local });
  }
  if (game.paused) v.main = '<div class="pausebox">' + t(lang, 'paused') + ' – ' + t(lang, 'pausedHint') + '</div>' + v.main;
  return v;
}

// ---------- Zeichnen ----------
function render() {
  const v = compute();
  const me = game && byId(game.players, pid);
  const isHost = !!(me && game.hostId === pid && game.phase !== 'lobby' && !editing);
  let main = v.main;
  if (isHost) main += '<div class="hostbar"><button type="button" data-ui="menu">' + t(L(), 'hostMenu') + '</button></div>';
  if (isHost && menuOpen) main += hostSheet(me);
  document.body.className = isHost ? 'has-hostbar' : '';
  if (main !== lastMain) {
    // Eingaben und Fokus retten
    const saved = {};
    const inputs = app.querySelectorAll('input, textarea');
    for (let i = 0; i < inputs.length; i++) if (inputs[i].id) saved[inputs[i].id] = inputs[i].value;
    const ae = document.activeElement;
    const focusId = ae && ae.id;
    const sel = focusId && ae.selectionStart != null ? [ae.selectionStart, ae.selectionEnd] : null;
    app.innerHTML = main;
    lastMain = main;
    Object.keys(saved).forEach((id) => { const el = document.getElementById(id); if (el && saved[id] && !el.value) el.value = saved[id]; else if (el && saved[id]) el.value = saved[id]; });
    if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (sel) { try { el.setSelectionRange(sel[0], sel[1]); } catch (e) { /* egal */ } } } }
  }
  if (v.regions) {
    Object.keys(v.regions).forEach((k) => {
      const el = app.querySelector('[data-region="' + k + '"]');
      if (el && el.innerHTML !== v.regions[k]) el.innerHTML = v.regions[k];
    });
  }
  updateTimers();
  // Kurz vibrieren, wenn man dran ist
  const R = game && game.phase === 'round' && game.round ? ROUNDS[game.round.id] : null;
  const isActive = !!(R && R.activePid && R.activePid(game) === pid);
  if (isActive && !wasActive && navigator.vibrate) navigator.vibrate([120, 60, 120]);
  wasActive = isActive;
}

function updateTimers() {
  if (!game) return;
  const now = Date.now() + offset;
  const els = app.querySelectorAll('[data-timer]');
  for (let i = 0; i < els.length; i++) {
    const left = tLeft(game.timers, els[i].getAttribute('data-timer'), now);
    const txt = els[i].getAttribute('data-fmt') === 's' ? String(Math.ceil(left / 1000)) : clock(left);
    if (els[i].textContent !== txt) els[i].textContent = txt;
  }
}
setInterval(updateTimers, 250);

// ---------- Klicks ----------
app.addEventListener('click', onClick);
function onClick(e) {
  let el = e.target;
  while (el && el !== document.body && !el.getAttribute('data-act') && !el.getAttribute('data-ui')) el = el.parentNode;
  if (!el || el === document.body) return;
  if (el.disabled) return;
  const ui = el.getAttribute('data-ui');
  if (ui) { handleUi(ui, el); return; }
  const a = JSON.parse(el.getAttribute('data-act'));
  if (a.loc) {
    Object.keys(a.loc).forEach((k) => { a[k] = local[a.loc[k]]; });
    delete a.loc;
  }
  if (a.input) {
    const inp = document.getElementById(a.input);
    a.text = inp ? inp.value : '';
    if (!a.text.trim()) { if (inp) inp.focus(); return; }
    delete a.input;
  }
  const isHost = game && game.hostId === pid;
  const as = actAsFor(isHost);
  if (as && a.type.indexOf('host:') !== 0) a.as = as;
  send(a);
  if (navigator.vibrate) navigator.vibrate(15);
}

function handleUi(ui, el) {
  if (ui === 'lset' || ui === 'ladd' || ui === 'ltog') {
    const k = el.getAttribute('data-k');
    const v = JSON.parse(el.getAttribute('data-v'));
    if (ui === 'lset') local[k] = v;
    else if (ui === 'ladd') {
      const lo = parseFloat(el.getAttribute('data-min')), hi = parseFloat(el.getAttribute('data-max'));
      let x = (Number(local[k]) || 0) + v;
      if (!isNaN(hi)) x = Math.min(hi, x);
      if (!isNaN(lo)) x = Math.max(lo, x);
      local[k] = x;
    } else {
      const arr = Array.isArray(local[k]) ? local[k] : (local[k] = []);
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
    }
    const reset = el.getAttribute('data-reset');
    if (reset) reset.split(',').forEach((r) => { local[r] = Array.isArray(local[r]) ? [] : 0; });
    if (navigator.vibrate) navigator.vibrate(10);
    render();
    return;
  }
  if (ui === 'seg') {
    const name = el.getAttribute('data-name');
    let val = el.getAttribute('data-val');
    if (name === 'diff') val = parseInt(val, 10);
    const nameEl = document.getElementById('name');
    if (nameEl) profile.name = nameEl.value;
    profile[name] = val;
    render();
  } else if (ui === 'join') {
    const nameEl = document.getElementById('name');
    profile.name = (nameEl ? nameEl.value : '').trim().slice(0, 16);
    if (!profile.name) { joinError = t(profile.lang === 'tr' ? 'tr' : 'de', 'nameMissing'); render(); return; }
    localStorage.setItem(FKEY, JSON.stringify(profile));
    joinError = '';
    editing = false;
    send({ type: 'join', name: profile.name, lang: profile.lang, diff: profile.diff, pron: profile.pron });
    try { sessionStorage.setItem(jkey(), String(Date.now())); } catch (e) {}
    requestWake();
  } else if (ui === 'edit') {
    const me = byId(game.players, pid);
    if (me) { profile.name = me.name; profile.lang = me.lang; profile.diff = me.diff; profile.pron = me.pron || ''; }
    editing = true; render();
  } else if (ui === 'code') {
    const c = (document.getElementById('code').value || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (c.length === 4) { location.search = '?r=' + c + (tag ? '&p=' + tag : ''); }
  } else if (ui === 'menu') {
    menuOpen = !menuOpen; confirmUi = null; render();
  } else if (ui === 'confirm') {
    confirmUi = { text: el.getAttribute('data-text'), act: JSON.parse(el.getAttribute('data-act2')) };
    render();
  } else if (ui === 'yes') {
    if (confirmUi) send(confirmUi.act);
    confirmUi = null; menuOpen = false; render();
  } else if (ui === 'nope') {
    confirmUi = null; render();
  }
}

// Enter im Namensfeld = beitreten
app.addEventListener('keydown', function (e) {
  if (e.key === 'Enter' && e.target && e.target.id === 'name') { e.preventDefault(); handleUi('join', e.target); }
  if (e.key === 'Enter' && e.target && e.target.id === 'code') { e.preventDefault(); handleUi('code', e.target); }
});

// ---------- Bildschirm anlassen ----------
function requestWake() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      navigator.wakeLock.request('screen').then(function (w) { wakeLock = w; w.addEventListener('release', function () { wakeLock = null; }); }).catch(function () { /* egal */ });
    }
  } catch (e) { /* egal */ }
}
document.addEventListener('visibilitychange', function () {
  if (document.visibilityState === 'visible') { requestWake(); if (net) net.send('hello', { pid: pid }); }
});
document.addEventListener('click', requestWake, { once: true });

// ---------- Verbinden ----------
function start() {
  if (!room) { render(); return; }
  document.title = 'Aile Show · ' + room;
  net = connect(room, { id: pid, role: 'phone' });
  net.onStatus(function (s) {
    status = s;
    if (s === 'online') net.send('hello', { pid: pid });
    render();
  });
  net.onMessage(function (ev, data) {
    if (!data) return;
    if (ev === 'state') {
      game = data;
      offset = (data.now || Date.now()) - Date.now();
      gotState = true;
      const me = byId(game.players, pid);
      if (me && joinError) joinError = '';
      // Im Wartebereich nicht (mehr) in der Liste, obwohl beigetreten (Verbindung kurz weg, Fernseher neu geladen): still neu anmelden
      if (!me && !editing && profile.name && game.phase === 'lobby' && Date.now() - lastAutoJoin > 3000) {
        let joined = false;
        try { joined = !!sessionStorage.getItem(jkey()); } catch (e) {}  // im Wartebereich gibt es kein Entfernen, also immer neu anmelden
        if (joined) { lastAutoJoin = Date.now(); send({ type: 'join', name: profile.name, lang: profile.lang, diff: profile.diff, pron: profile.pron }); }
      }
      if (!me || game.hostId !== pid) { menuOpen = false; }
      render();
    } else if (ev === 'priv' && data.to === pid) {
      priv = data.data;
      render();
    } else if (ev === 'err' && data.to === pid) {
      const lang = profile.lang === 'tr' ? 'tr' : 'de';
      joinError = data.error === 'taken' ? t(lang, 'nameTaken') : data.error === 'full' ? t(lang, 'roomFull') : data.error === 'name' ? t(lang, 'nameMissing') : '';
      if (joinError) editing = true;
      render();
    }
  });
  // Solange kein Zustand kommt: regelmäßig nachfragen
  helloTimer = setInterval(function () {
    if (!gotState && net.isOnline()) net.send('hello', { pid: pid });
    if (!gotState && status === 'online' && Date.now() - startedAt > 8000) {
      app.innerHTML = waitScreen(t(L(), 'keinTV')).main; lastMain = '';
    }
  }, 2500);
  render();
}
const startedAt = Date.now();
fetch('content/mahalle.json', { cache: 'no-cache' }).then((r) => r.json()).then((d) => { useData(d); if (gotState) render(); }).catch(() => { /* später erneut */ });
start();
