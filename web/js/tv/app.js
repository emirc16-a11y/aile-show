// Fernseher: Spielleiter. Hält den Zustand, zeichnet die Bühne, sendet an die Handys.
import { connect, ligaSave, ligaLoad, ping } from '../net.js';
import { createEngine, newGame, loadSaved, save, publicState, currentRound } from '../state.js';
import { loadContent, resetHistory, historyCount } from '../content.js';
import { play, setVolume, unlock } from '../sound.js';
import { tLeft, clock, byId } from '../util.js';
import { t } from '../i18n.js';
import * as S from './screens.js';
import { roundFrame } from './screens.js';
import { useData } from '../rounds/mahalle.js';

const SKEY = 'aile.settings';
const settings = Object.assign({ anfaenger: false, lautstaerke: 'normal', tvLang: 'de' }, readJSON(SKEY));
setVolume(settings.lautstaerke);

function readJSON(k) { try { return JSON.parse(localStorage.getItem(k) || '{}') || {}; } catch (e) { return {}; } }
function saveSettings() { try { localStorage.setItem(SKEY, JSON.stringify(settings)); } catch (e) { /* egal */ } }

const wrap = document.getElementById('wrap');
const stage = document.getElementById('stage');
const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '');

let view = 'loading'; // loading | error | game | liga | settings
let dialog = null;    // { title, text, yes, no, onYes }
let toastText = '';
let toastTimer = null;
let liga = { state: 'idle', stats: null };
let champion = null;
let engine = null;
let net = null;
let content = null;
let lastHtml = '';
let lastPriv = {};
let sendTimer = null;
let lastTickSec = {};

// ---------- Bühne einpassen (5 % Rand gegen Overscan) ----------
function fit() {
  // clientWidth/visualViewport statt innerWidth: der Fire-TV-WebView meldet bei
  // überstehendem Inhalt eine zu große innerWidth und die Bühne wird zu groß.
  const de = document.documentElement;
  const vv = window.visualViewport;
  const w = (vv && vv.width) || de.clientWidth || window.innerWidth;
  const h = (vv && vv.height) || de.clientHeight || window.innerHeight;
  const s = Math.min(w / 1280, h / 720) * 0.95;
  wrap.style.transform = 'translate(' + Math.round((w - 1280 * s) / 2) + 'px,' + Math.round((h - 720 * s) / 2) + 'px) scale(' + s + ')';
}
window.addEventListener('resize', fit);
window.addEventListener('load', fit);
if (window.visualViewport) window.visualViewport.addEventListener('resize', fit);
fit();
setTimeout(fit, 500);

function L() { return settings.tvLang; }

// ---------- Zeichnen ----------
function screenHtml() {
  const lang = L();
  if (view === 'loading') return S.loadingScreen(lang);
  if (view === 'error') return S.errorScreen(lang);
  if (view === 'liga') return S.ligaScreen(lang, liga);
  if (view === 'settings') return S.settingsScreen(lang, settings, historyCount());
  const g = engine.game;
  const x = { champion: champion, settings: settings, joinUrl: base + 'play.html?r=' + g.room };
  let h;
  if (g.phase === 'lobby') h = S.lobby(g, lang, x);
  else if (g.phase === 'intro') h = S.intro(g, lang, x);
  else if (g.phase === 'round') h = roundFrame(g, lang, x);
  else if (g.phase === 'zwischen') h = S.zwischen(g, lang, x);
  else h = S.sieger(g, lang, x);
  if (g.paused) h += S.pauseOverlay(g, lang);
  return h;
}

function render() {
  let h = screenHtml();
  if (dialog) h += S.confirmDialog(L(), dialog.title, dialog.text, dialog.yes, dialog.no);
  if (toastText) h += '<div class="toast">' + toastText + '</div>';
  if (h !== lastHtml) {
    const focused = document.activeElement && document.activeElement.getAttribute('data-cmd');
    stage.innerHTML = h;
    lastHtml = h;
    restoreFocus(focused);
  }
  updateTimers();
}

function restoreFocus(cmd) {
  const els = focusables();
  if (!els.length) return;
  let el = null;
  if (cmd) el = els.filter((e) => e.getAttribute('data-cmd') === cmd)[0];
  if (!el && dialog) el = els.filter((e) => e.getAttribute('data-cmd') === 'dlg:no')[0];
  (el || els[0]).focus();
}

function updateTimers() {
  if (!engine) return;
  const g = engine.game;
  const now = Date.now();
  const els = stage.querySelectorAll('[data-timer]');
  for (let i = 0; i < els.length; i++) {
    const name = els[i].getAttribute('data-timer');
    const left = tLeft(g.timers, name, now);
    const txt = els[i].getAttribute('data-fmt') === 's' ? String(Math.ceil(left / 1000)) : clock(left);
    if (els[i].textContent !== txt) els[i].textContent = txt;
  }
  const rings = stage.querySelectorAll('[data-ring]');
  for (let i = 0; i < rings.length; i++) {
    const name = rings[i].getAttribute('data-ring');
    const tm = g.timers && g.timers[name];
    const circ = parseFloat(rings[i].getAttribute('data-circ'));
    const frac = tm ? tLeft(g.timers, name, now) / tm.total : 1;
    rings[i].setAttribute('stroke-dashoffset', String((circ * (1 - frac)).toFixed(1)));
  }
  // Ticken in den letzten 5 Sekunden
  ['main', 'play', 'write'].forEach((name) => {
    const tm = g.timers && g.timers[name];
    if (!tm || !tm.endsAt || g.paused) return;
    const sec = Math.ceil((tm.endsAt - now) / 1000);
    if (sec <= 5 && sec >= 1 && lastTickSec[name] !== sec) { lastTickSec[name] = sec; play('tick'); }
  });
}

// ---------- Senden ----------
function broadcast(force) {
  clearTimeout(sendTimer);
  sendTimer = setTimeout(function () {
    const g = engine.game;
    net.send('state', publicState(g));
    g.players.forEach((p) => {
      const pv = engine.priv(p.id);
      const key = JSON.stringify(pv);
      if (force || lastPriv[p.id] !== key) {
        lastPriv[p.id] = key;
        net.send('priv', { to: p.id, data: pv });
      }
    });
  }, force ? 0 : 40);
}

function toast(text) {
  toastText = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { toastText = ''; render(); }, 2500);
  render();
}

// ---------- Liga ----------
function refreshLiga() {
  liga.state = 'loading';
  return ligaLoad().then(function (rows) {
    liga.stats = S.ligaStats(rows || []);
    liga.state = 'ok';
    champion = liga.stats.champion;
    render();
  }).catch(function () { liga.state = 'error'; render(); });
}

// ---------- Start ----------
function startNet() {
  const g = engine.game;
  if (net) net.close();
  lastPriv = {};
  net = connect(g.room, { id: 'tv', role: 'tv' });
  net.onMessage(function (ev, data) {
    if (!data) return;
    if (ev === 'hello') {
      broadcast(true);
    } else if (ev === 'act') {
      const res = engine.action(data.from, data.a);
      if (res && res.error) net.send('err', { to: data.from, error: res.error });
      if (res && res.ok) net.send('ok', { to: data.from, type: data.a.type });
      tick();
    }
  });
  net.onPeers(function (keys) { engine.setPeers(keys); tick(); });
}

function boot() {
  view = 'loading';
  render();
  Promise.all([loadContent(base), ping()]).then(function (res) {
    content = res[0];
    useData(content.raw.mahalle);
    const saved = loadSaved();
    const g = saved || newGame();
    engine = createEngine(g, {
      settings: settings,
      content: content,
      sound: play,
      saveLiga: function (row) { ligaSave(row).then(refreshLiga).catch(function () { /* offline */ }); },
    });
    view = 'game';
    startNet();
    refreshLiga();
    engine.dirty = true;
    tick();
  }).catch(function (e) {
    console.error(e);
    view = 'error';
    render();
  });
}

function tick() {
  if (!engine) return;
  engine.tick();
  if (engine.dirty) {
    engine.dirty = false;
    save(engine.game);
    broadcast(false);
    render();
  } else {
    updateTimers();
  }
}
setInterval(tick, 250);

// ---------- Fernbedienung ----------
function focusables() {
  return Array.prototype.slice.call(stage.querySelectorAll('[data-focus]')).filter((e) => e.offsetParent !== null || true);
}

function moveFocus(dx, dy) {
  const els = focusables();
  if (!els.length) return;
  const cur = document.activeElement;
  if (els.indexOf(cur) < 0) { els[0].focus(); return; }
  const r0 = cur.getBoundingClientRect();
  const c0 = { x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 };
  let best = null, bestD = Infinity;
  els.forEach((e) => {
    if (e === cur) return;
    const r = e.getBoundingClientRect();
    const c = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const vx = c.x - c0.x, vy = c.y - c0.y;
    if (dx && Math.sign(vx) !== dx) return;
    if (dy && Math.sign(vy) !== dy) return;
    if (dx && Math.abs(vx) < 4) return;
    if (dy && Math.abs(vy) < 4) return;
    const d = (dx ? Math.abs(vx) + Math.abs(vy) * 2 : Math.abs(vy) + Math.abs(vx) * 2);
    if (d < bestD) { bestD = d; best = e; }
  });
  if (best) best.focus();
}

function command(cmd) {
  unlock();
  if (!cmd) return;
  if (cmd === 'dlg:no') { dialog = null; render(); return; }
  if (cmd === 'dlg:yes') { const d = dialog; dialog = null; if (d && d.onYes) d.onYes(); render(); return; }
  if (cmd === 'retry') { boot(); return; }
  if (cmd === 'liga') { view = 'liga'; refreshLiga(); render(); return; }
  if (cmd === 'settings') { view = 'settings'; render(); return; }
  if (cmd === 'close') { view = 'game'; render(); return; }
  if (cmd === 'new') {
    const lang = L();
    dialog = { title: t(lang, 'newGame'), text: t(lang, 'neuSicher'), yes: t(lang, 'ja'), no: t(lang, 'nein'), onYes: newRoom };
    render(); return;
  }
  if (cmd === 'next') { engine.next(); tick(); return; }
  if (cmd.indexOf('anf:') === 0) { settings.anfaenger = cmd === 'anf:1'; saveSettings(); render(); return; }
  if (cmd.indexOf('vol:') === 0) { settings.lautstaerke = cmd.slice(4); setVolume(settings.lautstaerke); saveSettings(); play('ding'); render(); return; }
  if (cmd.indexOf('lang:') === 0) { settings.tvLang = cmd.slice(5); saveSettings(); render(); return; }
  if (cmd === 'reset') { resetHistory(); toast(t(L(), 'verlaufWeg')); return; }
}

function newRoom() {
  const g = newGame(engine.game);
  engine.setGame(g);
  content.newGame();
  startNet();
  tick();
}

// Zurück-Taste: gibt true zurück, wenn die Web-App sie verarbeitet hat
window.aileBack = function () {
  if (dialog) { dialog = null; render(); return true; }
  if (view === 'liga' || view === 'settings') { view = 'game'; render(); return true; }
  const g = engine && engine.game;
  if (g && g.phase !== 'lobby') {
    const lang = L();
    dialog = {
      title: t(lang, 'beendenFrage'), text: t(lang, 'beendenText'), yes: t(lang, 'appBeenden'), no: t(lang, 'weiterSpielen'),
      onYes: function () { if (window.AileApp && window.AileApp.exit) window.AileApp.exit(); },
    };
    render();
    return true;
  }
  return false;
};

document.addEventListener('keydown', function (e) {
  const k = e.key || '';
  const code = e.keyCode;
  if (k === 'ArrowLeft' || code === 37) { moveFocus(-1, 0); e.preventDefault(); }
  else if (k === 'ArrowRight' || code === 39) { moveFocus(1, 0); e.preventDefault(); }
  else if (k === 'ArrowUp' || code === 38) { moveFocus(0, -1); e.preventDefault(); }
  else if (k === 'ArrowDown' || code === 40) { moveFocus(0, 1); e.preventDefault(); }
  else if (k === 'Enter' || code === 13 || code === 23) {
    const el = document.activeElement;
    if (el && el.getAttribute('data-cmd')) { command(el.getAttribute('data-cmd')); e.preventDefault(); }
  } else if (k === 'Escape' || k === 'Backspace' || k === 'GoBack' || code === 27 || code === 8) {
    if (window.aileBack()) e.preventDefault();
  } else if (k === 'MediaPlayPause' || code === 179 || code === 85) {
    if (engine && engine.game.phase !== 'lobby') { if (engine.game.paused) engine.resume(); else engine.pause(); tick(); }
  }
});

stage.addEventListener('click', function (e) {
  let el = e.target;
  while (el && el !== stage && !el.getAttribute('data-cmd')) el = el.parentNode;
  if (el && el !== stage) command(el.getAttribute('data-cmd'));
});
document.addEventListener('click', unlock, { once: true });

boot();
