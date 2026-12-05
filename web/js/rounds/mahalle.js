// Spiel: Mahalle Kralı – Läden kaufen, Miete kassieren, in 10 Runden fertig.
// Läuft im Spielleiter als einzige "Runde" (Plan = ['mahalle']). Alle Zahlen stehen in content/mahalle.json.
// Geheim (nur Fernseher): r._goals (Ziele), r._bids (Gebote), r._deck (Kartenstapel).
import { byId, shuffle, esc, fmt, avatar, tStart, tClear, tDone, color, CROWN_SVG, CHECK_SVG, CROSS_SVG } from '../util.js';
import { t } from '../i18n.js';
import { top, timerPill, btn, card, note } from '../phone/ui.js';

let M = null;
export function useData(d) { M = d; }
export function hasData() { return !!M; }

const SHOW = 3800;
const SHOW_SHORT = 2400;
const CARD_MS = 7000;
const AUC_RES = 6500;
const TRADE_RES = 3500;
const END_STEP = 2600;
const END_LAST = 10000;

// ---------------- Regeln ----------------
function RG() { return M.regeln; }
function dec() { return RG().entscheidungSek * 1000; }
function fd(f) { return M.felder[f]; }
function nF() { return M.felder.length; }
function shops() { const a = []; M.felder.forEach((x, i) => { if (x.typ === 'laden') a.push(i); }); return a; }
function groupOf(g) { return shops().filter((f) => fd(f).gruppe === g); }
function gcol(f) { return M.gruppen[fd(f).gruppe].farbe; }
function byName(n) { for (let i = 0; i < nF(); i++) if (fd(i).name === n) return i; return -1; }
function r10(x) { return Math.round(x / 10) * 10; }
function owned(r, pid) { return shops().filter((f) => r.own[f] === pid); }
function builds(r, pid) { return owned(r, pid).reduce((a, f) => a + (r.lvl[f] || 0), 0); }
function fullGroup(r, f) { const o = r.own[f]; return !!o && groupOf(fd(f).gruppe).every((x) => r.own[x] === o); }
function rentOf(r, f) {
  const x = fd(f);
  const lv = r.lvl[f] || 0;
  let v = x.miete[lv];
  if (lv === 0 && fullGroup(r, f)) v *= 2;
  if (r.fx.mac && x.gruppe === 'D') v *= 2;
  if (r.fx.strom && r.fx.strom.f === f) v = 0;
  return v;
}
function disc(r, pid, amt) { return r.pl[pid] && r.pl[pid].rabatt ? r10(amt * (1 - RG().rabatt)) : amt; }
function cashValue(c) { return c < 0 ? Math.round(c * RG().schuldenFaktor) : c; }
function wealth(r, pid) {
  const s = r.pl[pid];
  if (!s) return 0;
  let w = cashValue(s.cash);
  owned(r, pid).forEach((f) => { w += fd(f).preis + (r.lvl[f] || 0) * fd(f).ausbau; });
  return w;
}
function cheapestFree(r) {
  let best = null;
  shops().forEach((f) => { if (!r.own[f] && (best === null || fd(f).preis < fd(best).preis)) best = f; });
  return best;
}
function pay(r, from, to, amt) { if (from && r.pl[from]) r.pl[from].cash -= amt; if (to && r.pl[to]) r.pl[to].cash += amt; }
function money(n) { n = Math.round(n || 0); return (n < 0 ? '−₺' : '₺') + fmt(Math.abs(n)); }
function pn(game, pid) { const p = byId(game.players, pid); return p ? p.name : '?'; }
function log(r, k, p) { r.log.unshift({ k: k, p: p || {} }); if (r.log.length > 4) r.log.length = 4; }
function sync(game) {
  const r = game.round;
  if (!r || !r.pl || r.sub === 'end') return;
  r.order.forEach((pid) => { const p = byId(game.players, pid); if (p) p.score = wealth(r, pid); });
}
function goalById(id) { return M.ziele.filter((z) => z.id === id)[0] || null; }
function cardById(id) { return M.karten.filter((k) => k.id === id)[0] || null; }

function goalOk(r, pid, id) {
  const mine = owned(r, pid);
  const inGroup = (g) => mine.filter((f) => fd(f).gruppe === g).length;
  if (id === 'mz-freizeit2') return inGroup('D') >= 2;
  if (id === 'mz-essen3') return inGroup('C') >= 3;
  if (id === 'mz-dugun') return r.own[byName('Düğün Salonu')] === pid;
  if (id === 'mz-gruppen4') { const g = {}; mine.forEach((f) => { g[fd(f).gruppe] = 1; }); return Object.keys(g).length >= 4; }
  if (id === 'mz-ausbau3') return builds(r, pid) >= 3;
  if (id === 'mz-auktion2') return r.pl[pid].auk >= 2;
  if (id === 'mz-bargeld') return r.order.every((o) => r.pl[o].cash <= r.pl[pid].cash);
  if (id === 'mz-gruppe') return Object.keys(M.gruppen).some((g) => groupOf(g).every((f) => r.own[f] === pid));
  if (id === 'mz-laeden5') return mine.length >= 5;
  if (id === 'mz-keinchip') return r.pl[pid].used === 0;
  return false;
}

// ---------------- Ablauf ----------------
function finishGoals(game, E) {
  const r = game.round;
  const taken = {};
  const all = M.ziele.map((z) => z.id);
  r.order.slice().sort((a, b) => ((r._goals[a] && r._goals[a].at) || 9e15) - ((r._goals[b] && r._goals[b].at) || 9e15)).forEach((pid) => {
    const g = r._goals[pid];
    if (!g) return;
    let pick = g.pick || g.opts[0];
    if (taken[pick]) pick = g.opts.filter((x) => !taken[x])[0] || all.filter((x) => !taken[x])[0] || pick;
    g.pick = pick;
    taken[pick] = true;
  });
  r.turn = 0;
  startTurn(game, E);
}

function startTurn(game, E) {
  const r = game.round;
  if (!r.order.length) { E.endRound(); return; }
  if (r.turn < 0) r.turn = 0;
  if (r.turn >= r.order.length) { r.turn = 0; r.rnd++; }
  if (r.rnd > r.rounds) { startEnd(game, E); return; }
  const pid = r.order[r.turn];
  if (r.fx.mac && r.fx.mac.by === pid) delete r.fx.mac;
  if (r.fx.strom && r.fx.strom.by === pid) delete r.fx.strom;
  r.pid = pid;
  r.sub = 'start';
  r.tradeUsed = false;
  r.opts = null;
  r.dice = null;
  r.trade = null;
  r.auc = null;
  r.card = null;
  r.ev = null;
  game.timers = {};
  tStart(game, 'main', dec());
  E.ctx.sound('whoosh');
}
function nextTurn(game, E) { game.round.turn++; startTurn(game, E); }

function show(game, ms) {
  const r = game.round;
  r.sub = 'show';
  game.timers = {};
  tStart(game, 'show', ms || SHOW);
}

function roll(game, E) {
  const r = game.round;
  const s = r.pl[r.pid];
  const a = 1 + Math.floor(Math.random() * 6);
  const b = 1 + Math.floor(Math.random() * 6);
  r.dice = [a, b];
  const opts = [{ n: a + b, chip: false }];
  if (s.chips > 0) { opts.push({ n: a, chip: true, die: 0 }); if (b !== a) opts.push({ n: b, chip: true, die: 1 }); }
  opts.forEach((o) => { o.f = (s.pos + o.n) % nF(); o.pass = s.pos + o.n >= nF(); });
  r.opts = opts;
  game.timers = {};
  E.ctx.sound('pop');
  if (opts.length === 1) doMove(game, E, 0);
  else { r.sub = 'move'; tStart(game, 'main', dec()); }
}

function doMove(game, E, i) {
  const r = game.round;
  const o = r.opts[i] || r.opts[0];
  const s = r.pl[r.pid];
  s.pos = o.f;
  if (o.chip) { s.chips--; s.used++; }
  if (o.pass) s.cash += RG().maas;
  r.ev = { pid: r.pid, dice: r.dice, n: o.n, chip: o.chip, die: o.die, f: o.f, pass: o.pass };
  r.opts = null;
  resolve(game, E, o.f);
}

function resolve(game, E, f) {
  const r = game.round;
  const pid = r.pid;
  const s = r.pl[pid];
  const x = fd(f);
  const name = pn(game, pid);
  game.timers = {};
  if (x.typ === 'laden') {
    const o = r.own[f];
    if (!o) {
      const price = disc(r, pid, x.preis);
      if (s.cash >= price) { r.sub = 'buy'; r.ev.price = price; tStart(game, 'main', dec()); return; }
      startAuction(game, E, f, 'zuwenig');
      return;
    }
    if (o === pid) {
      const lv = r.lvl[f] || 0;
      if (lv >= 2) { r.ev.res = { k: 'mkVollAusgebaut', p: { feld: x.name } }; show(game, SHOW_SHORT); return; }
      const cost = disc(r, pid, x.ausbau);
      if (s.cash >= cost) { r.sub = 'build'; r.ev.cost = cost; tStart(game, 'main', dec()); return; }
      r.ev.res = { k: 'mkKeinGeldAusbau', p: {} };
      show(game, SHOW_SHORT);
      return;
    }
    const amt = rentOf(r, f);
    r.ev.top = { k: 'mkGehoert', p: { feld: x.name, name: pn(game, o) } };
    if (amt === 0) { r.ev.res = { k: 'mkStromKeineMiete', p: {} }; show(game); return; }
    pay(r, pid, o, amt);
    s.rentOut += amt;
    r.pl[o].rentIn += amt;
    r.ev.pay = { from: pid, to: o, amt: amt };
    r.ev.res = { k: 'mkMiete', p: { name: name, betrag: money(amt) } };
    log(r, 'logMiete', { name: name, to: pn(game, o), betrag: money(amt) });
    E.ctx.sound('buzz');
    show(game);
    return;
  }
  if (x.typ === 'karte') { drawCard(game, E); return; }
  if (x.typ === 'pause') { r.ev.res = { k: 'mkPauseRes', p: {} }; show(game, SHOW_SHORT); return; }
  if (x.typ === 'zabita') {
    const n = owned(r, pid).length;
    const fee = Math.max(RG().zabitaMin, Math.min(RG().zabitaMax, n * RG().zabitaProLaden));
    pay(r, pid, null, fee);
    r.ev.res = { k: 'mkZabitaRes', p: { name: name, betrag: money(fee) } };
    r.ev.top = { k: 'mkZabitaRegel', p: {} };
    log(r, 'logZabita', { name: name, betrag: money(fee) });
    E.ctx.sound('buzz');
    show(game);
    return;
  }
  if (x.typ === 'bayram') {
    const w = {};
    r.order.forEach((p) => { w[p] = wealth(r, p); });
    const minW = Math.min.apply(null, r.order.map((p) => w[p]));
    const poor = r.order.filter((p) => w[p] === minW);
    r.order.forEach((p) => { r.pl[p].cash += RG().bayram; });
    if (r.order.length > 1 && poor.length < r.order.length) poor.forEach((p) => { r.pl[p].cash += RG().bayramExtra; });
    r.ev.res = { k: 'mkBayramRes', p: { betrag: money(RG().bayram) } };
    if (r.order.length > 1 && poor.length < r.order.length) r.ev.top = { k: 'mkBayramExtra', p: { names: poor.map((p) => pn(game, p)).join(', '), betrag: money(RG().bayramExtra) } };
    log(r, 'logBayram', { betrag: money(RG().bayram) });
    E.ctx.sound('ding');
    show(game);
    return;
  }
  r.ev.res = { k: 'mkStartRes', p: {} };
  show(game, SHOW_SHORT);
}

// ---------------- Versteigerung ----------------
function startAuction(game, E, f, why) {
  const r = game.round;
  const bidders = r.order.filter((p) => r.pl[p].cash >= RG().mindestgebot);
  r.auc = { f: f, why: why || '', by: r.pid, bidders: bidders, done: [], res: null };
  r._bids = {};
  game.timers = {};
  if (!bidders.length) {
    r.auc.res = { bids: {}, winner: null, amt: 0 };
    r.sub = 'aucRes';
    tStart(game, 'show', SHOW);
    return;
  }
  r.sub = 'auction';
  tStart(game, 'main', dec());
  E.ctx.sound('start');
}

function resolveAuction(game, E) {
  const r = game.round;
  const a = r.auc;
  const bids = {};
  a.bidders.forEach((p) => { bids[p] = r._bids[p] || 0; });
  // Gleichstand: wer in der Zugreihenfolge zuerst nach dem aktiven Spieler kommt
  const i0 = r.order.indexOf(r.pid);
  let win = null;
  let best = 0;
  for (let k = 1; k <= r.order.length; k++) {
    const p = r.order[(i0 + k + r.order.length) % r.order.length];
    const b = bids[p] || 0;
    if (b > best) { best = b; win = p; }
  }
  if (win) {
    pay(r, win, null, best);
    r.own[a.f] = win;
    r.pl[win].auk++;
    log(r, 'logAuktion', { name: pn(game, win), feld: fd(a.f).name, betrag: money(best) });
    E.ctx.sound('ding');
  } else {
    E.ctx.sound('buzz');
  }
  a.res = { bids: bids, winner: win, amt: best };
  r._bids = {};
  r.sub = 'aucRes';
  game.timers = {};
  tStart(game, 'show', AUC_RES);
}

// ---------------- Karten ----------------
function drawCard(game, E) {
  const r = game.round;
  const pid = r.pid;
  const s = r.pl[pid];
  const name = pn(game, pid);
  if (!r._deck || !r._deck.length) r._deck = shuffle(M.karten.map((k) => k.id));
  const id = r._deck.pop();
  const k = cardById(id);
  const rows = {};
  const add = (p, d) => { rows[p] = (rows[p] || 0) + d; r.pl[p].cash += d; };
  const others = r.order.filter((p) => p !== pid);
  let after = null;
  let f = null;
  let nt = null;
  if (id === 'mk-dugun') {
    const o = r.own[byName('Düğün Salonu')];
    if (o) { r.order.forEach((p) => { if (p !== o) { add(p, -k.betrag); add(o, k.betrag); } }); nt = { k: 'mkDugunOwner', p: { name: pn(game, o) } }; }
    else { add(pid, k.ohneBesitzer); nt = { k: 'mkDugunFrei', p: {} }; }
  } else if (id === 'mk-mac') {
    r.fx.mac = { by: pid };
    nt = { k: 'mkBisZug', p: { name: name } };
  } else if (id === 'mk-bayramalis') {
    r.order.forEach((p) => { const n = owned(r, p).filter((x) => fd(x).gruppe === 'C').length; if (n) add(p, n * k.betrag); });
    if (!Object.keys(rows).length) nt = { k: 'mkNiemand', p: {} };
  } else if (id === 'mk-teyze') {
    others.forEach((p) => { add(p, -k.betrag); add(pid, k.betrag); });
    if (!others.length) nt = { k: 'mkNiemand', p: {} };
  } else if (id === 'mk-kontrol') {
    const cnt = r.order.map((p) => owned(r, p).length);
    const mx = Math.max.apply(null, cnt);
    if (mx > 0) r.order.forEach((p, i) => { if (cnt[i] === mx) add(p, -k.betrag); });
    else nt = { k: 'mkNiemand', p: {} };
  } else if (id === 'mk-strom') {
    const cand = shops().filter((x) => r.own[x] && r.own[x] !== pid);
    if (cand.length) { after = 'pick'; nt = { k: 'mkBisZug', p: { name: name } }; } else nt = { k: 'mkKeinFremder', p: {} };
  } else if (id === 'mk-rabatt') {
    s.rabatt = true;
    nt = { k: 'mkRabattNote', p: { name: name } };
  } else if (id === 'mk-bitpazari') {
    add(pid, k.betrag);
  } else if (id === 'mk-tasinma') {
    f = cheapestFree(r);
    if (f !== null) { after = 'move'; nt = { k: 'mkUmzugNote', p: { name: name, feld: fd(f).name } }; } else nt = { k: 'mkKeinFreier', p: {} };
  } else if (id === 'mk-tadilat') {
    const n = builds(r, pid);
    if (n) add(pid, -n * k.betrag); else nt = { k: 'mkKeineAusbauten', p: {} };
  } else if (id === 'mk-komsu') {
    f = cheapestFree(r);
    if (f !== null) { after = 'auction'; nt = { k: 'mkNachbarNote', p: { feld: fd(f).name } }; } else nt = { k: 'mkKeinFreier', p: {} };
  } else if (id === 'mk-hayir') {
    let hi = null, lo = null;
    r.order.forEach((p) => {
      const w = wealth(r, p);
      if (hi === null || w > wealth(r, hi)) hi = p;
      if (lo === null || w < wealth(r, lo)) lo = p;
    });
    if (hi && lo && hi !== lo) { add(hi, -k.betrag); add(lo, k.betrag); } else nt = { k: 'mkNiemand', p: {} };
  }
  r.card = { id: id, pid: pid, rows: Object.keys(rows).filter((p) => rows[p] !== 0).map((p) => ({ pid: p, d: rows[p] })), note: nt, after: after, f: f };
  log(r, 'logKarte', { name: name, karte: id });
  r.sub = 'card';
  game.timers = {};
  tStart(game, 'show', CARD_MS);
  E.ctx.sound('whoosh');
}

function afterCard(game, E) {
  const r = game.round;
  const c = r.card;
  if (c && c.after === 'pick') { r.sub = 'pick'; game.timers = {}; tStart(game, 'main', dec()); return; }
  if (c && c.after === 'move' && c.f !== null) {
    r.pl[r.pid].pos = c.f;
    r.ev = { pid: r.pid, f: c.f, moved: true };
    resolve(game, E, c.f);
    return;
  }
  if (c && c.after === 'auction' && c.f !== null) {
    r.ev = { pid: r.pid, f: r.pl[r.pid].pos };
    startAuction(game, E, c.f, 'nachbarn');
    return;
  }
  nextTurn(game, E);
}

function strom(game, E, f) {
  const r = game.round;
  r.fx.strom = { f: f, by: r.pid };
  r.ev = { pid: r.pid, f: r.pl[r.pid].pos, res: { k: 'mkStromRes', p: { feld: fd(f).name } } };
  log(r, 'logStrom', { feld: fd(f).name });
  E.ctx.sound('buzz');
  show(game, SHOW_SHORT);
}

// ---------------- Handel ----------------
function tradeEnd(game, res) {
  const r = game.round;
  if (r.trade) r.trade.res = res;
  r.sub = 'tradeRes';
  game.timers = {};
  tStart(game, 'show', TRADE_RES);
}

function execTrade(game, E) {
  const r = game.round;
  const T = r.trade;
  const A = r.pl[T.from], B = r.pl[T.to];
  const okShops = T.give.shops.every((f) => r.own[f] === T.from) && T.get.shops.every((f) => r.own[f] === T.to);
  if (!A || !B || !okShops || A.cash < T.give.cash || B.cash < T.get.cash) { tradeEnd(game, 'invalid'); E.ctx.sound('buzz'); return; }
  T.give.shops.forEach((f) => { r.own[f] = T.to; });
  T.get.shops.forEach((f) => { r.own[f] = T.from; });
  A.cash += T.get.cash - T.give.cash;
  B.cash += T.give.cash - T.get.cash;
  log(r, 'logHandel', { name: pn(game, T.from), to: pn(game, T.to) });
  E.ctx.sound('ding');
  tradeEnd(game, 'ok');
}

function parseOffer(game, from, to, a) {
  const r = game.round;
  if (!to || to === from || r.order.indexOf(to) < 0) return null;
  const int = (v) => Math.max(0, Math.floor(Number(v) || 0) - (Math.floor(Number(v) || 0) % 10));
  const list = (v, owner) => (Array.isArray(v) ? v : []).map((x) => parseInt(x, 10)).filter((f, i, arr) => arr.indexOf(f) === i && r.own[f] === owner);
  const give = { cash: Math.min(int(a.myCash), Math.max(0, r.pl[from].cash)), shops: list(a.myShops, from) };
  const get = { cash: Math.min(int(a.theirCash), Math.max(0, r.pl[to].cash)), shops: list(a.theirShops, to) };
  if (!give.cash && !give.shops.length && !get.cash && !get.shops.length) return null;
  return { from: from, to: to, give: give, get: get, counter: false, res: null };
}

// ---------------- Abrechnung ----------------
function startEnd(game, E) {
  const r = game.round;
  const rows = r.order.map((pid) => {
    const s = r.pl[pid];
    const mine = owned(r, pid);
    const g = r._goals[pid] && r._goals[pid].pick;
    const ok = g ? goalOk(r, pid, g) : false;
    const z = goalById(g);
    const row = {
      pid: pid, cash: s.cash, cashV: cashValue(s.cash), n: mine.length,
      shopV: mine.reduce((a, f) => a + fd(f).preis, 0),
      bV: mine.reduce((a, f) => a + (r.lvl[f] || 0) * fd(f).ausbau, 0),
      goal: g || null, ok: ok, bonus: ok && z ? z.bonus : 0,
    };
    row.total = row.cashV + row.shopV + row.bV + row.bonus;
    return row;
  });
  rows.sort((a, b) => a.total - b.total);
  const best = (key, low) => {
    let pick = null;
    r.order.forEach((p) => { const v = r.pl[p][key]; if (pick === null || (low ? v < r.pl[pick][key] : v > r.pl[pick][key])) pick = p; });
    return pick;
  };
  const titles = [];
  const hai = best('rentIn');
  if (hai && r.pl[hai].rentIn > 0) titles.push({ k: 'mkMietHai', sub: 'mkMietHaiSub', pid: hai, v: money(r.pl[hai].rentIn) });
  const auk = best('auk');
  if (auk && r.pl[auk].auk > 0) titles.push({ k: 'mkAuktionsKoenig', sub: 'mkAuktionSub', pid: auk, v: String(r.pl[auk].auk) + '×' });
  if (r.order.length > 1) { const aw = best('rentOut', true); titles.push({ k: 'mkAusweichProfi', sub: 'mkAusweichSub', pid: aw, v: money(r.pl[aw].rentOut) }); }
  r.fin = { rows: rows, step: 0, titles: titles };
  rows.forEach((x) => { const p = byId(game.players, x.pid); if (p) p.score = x.total; });
  r.sub = 'end';
  r.pid = null;
  game.timers = {};
  tStart(game, 'show', 3200);
  E.ctx.sound('whoosh');
}

// ---------------- Baustein ----------------
export default {
  id: 'mahalle',
  title: { de: 'Mahalle Kralı', tr: 'Mahalle Kralı' },

  setup(game, cfg, E) {
    if (!M && E.ctx.content && E.ctx.content.raw) M = E.ctx.content.raw.mahalle;
    const r = game.round;
    const ps = game.players.filter((p) => !p.pending);
    r.order = ps.map((p) => p.id);
    r.rnd = 1;
    r.rounds = RG().runden;
    r.turn = 0;
    r.pid = null;
    r.pl = {};
    ps.forEach((p) => { r.pl[p.id] = { cash: RG().startgeld, pos: 0, chips: RG().chips, used: 0, rentIn: 0, rentOut: 0, auk: 0, rabatt: false }; });
    r.own = {};
    r.lvl = {};
    r.fx = {};
    r.log = [];
    r.ev = null;
    r._deck = shuffle(M.karten.map((k) => k.id));
    const ids = shuffle(M.ziele.map((z) => z.id));
    r._goals = {};
    ps.forEach((p, i) => { r._goals[p.id] = { opts: [ids[(2 * i) % ids.length], ids[(2 * i + 1) % ids.length]], pick: null, at: 0 }; });
    r.goalsDone = [];
    r.sub = 'goals';
    tStart(game, 'main', RG().zielSek * 1000);
    sync(game);
  },

  activePid(game) {
    const r = game.round;
    if (!r || !r.sub) return null;
    if (['start', 'compose', 'move', 'buy', 'build', 'pick'].indexOf(r.sub) >= 0) return r.pid;
    if ((r.sub === 'trade' || r.sub === 'counterc' || r.sub === 'tradeans') && r.trade) return r.trade.to;
    return null;
  },

  onAction(game, pid, a, E) {
    const r = game.round;
    const s = r.pl[pid];
    if (!s) return;
    const sub = r.sub;
    const me = pid === r.pid;
    const name = pn(game, pid);

    if (a.type === 'm:goal' && sub === 'goals') {
      const g = r._goals[pid];
      if (!g || g.opts.indexOf(a.id) < 0) return;
      g.pick = a.id;
      g.at = Date.now();
      if (r.goalsDone.indexOf(pid) < 0) r.goalsDone.push(pid);
      E.ctx.sound('pop');
      if (r.order.every((p) => r.goalsDone.indexOf(p) >= 0)) finishGoals(game, E);
    } else if (a.type === 'm:roll' && sub === 'start' && me) {
      roll(game, E);
    } else if (a.type === 'm:compose' && sub === 'start' && me && !r.tradeUsed && r.order.length > 1) {
      r.sub = 'compose';
      game.timers = {};
      tStart(game, 'main', RG().handelSek * 1000);
    } else if (a.type === 'm:cancel' && sub === 'compose' && me) {
      r.sub = 'start';
      game.timers = {};
      tStart(game, 'main', dec());
    } else if (a.type === 'm:offer' && sub === 'compose' && me) {
      const T = parseOffer(game, pid, a.to, a);
      if (!T) return;
      r.tradeUsed = true;
      r.trade = T;
      r.sub = 'trade';
      game.timers = {};
      tStart(game, 'main', dec());
      E.ctx.sound('start');
    } else if (a.type === 'm:offer' && sub === 'counterc' && r.trade && pid === r.trade.to) {
      const T = parseOffer(game, pid, r.trade.from, a);
      if (!T) return;
      T.counter = true;
      r.trade = T;
      r.sub = 'tradeans';
      game.timers = {};
      tStart(game, 'main', dec());
      E.ctx.sound('start');
    } else if (a.type === 'm:tAccept' && (sub === 'trade' || sub === 'tradeans') && r.trade && pid === r.trade.to) {
      execTrade(game, E);
    } else if (a.type === 'm:tDecline' && (sub === 'trade' || sub === 'tradeans' || sub === 'counterc') && r.trade && pid === r.trade.to) {
      tradeEnd(game, 'no');
      E.ctx.sound('buzz');
    } else if (a.type === 'm:tCounter' && sub === 'trade' && r.trade && pid === r.trade.to) {
      r.sub = 'counterc';
      game.timers = {};
      tStart(game, 'main', RG().handelSek * 1000);
    } else if (a.type === 'm:move' && sub === 'move' && me) {
      const i = parseInt(a.i, 10);
      if (r.opts && r.opts[i]) doMove(game, E, i);
    } else if (a.type === 'm:buy' && sub === 'buy' && me) {
      const f = r.ev.f;
      if (a.yes) {
        const price = r.ev.price;
        if (s.cash < price || r.own[f]) return;
        pay(r, pid, null, price);
        r.own[f] = pid;
        if (s.rabatt && price < fd(f).preis) s.rabatt = false;
        r.ev.res = { k: 'mkGekauft', p: { name: name, feld: fd(f).name, betrag: money(price) } };
        log(r, 'logKauf', { name: name, feld: fd(f).name, betrag: money(price) });
        E.ctx.sound('ding');
        show(game, SHOW_SHORT + 600);
      } else {
        startAuction(game, E, f, 'abgelehnt');
      }
    } else if (a.type === 'm:build' && sub === 'build' && me) {
      const f = r.ev.f;
      if (a.yes) {
        const cost = r.ev.cost;
        if (s.cash < cost || r.own[f] !== pid || (r.lvl[f] || 0) >= 2) return;
        pay(r, pid, null, cost);
        r.lvl[f] = (r.lvl[f] || 0) + 1;
        if (s.rabatt && cost < fd(f).ausbau) s.rabatt = false;
        r.ev.res = { k: 'mkAusgebaut', p: { name: name, feld: fd(f).name } };
        log(r, 'logAusbau', { name: name, feld: fd(f).name });
        E.ctx.sound('ding');
        show(game, SHOW_SHORT + 600);
      } else {
        r.ev.res = { k: 'mkNichtAusgebaut', p: { name: name } };
        show(game, SHOW_SHORT);
      }
    } else if (a.type === 'm:pick' && sub === 'pick' && me) {
      const f = parseInt(a.f, 10);
      if (r.own[f] && r.own[f] !== pid) strom(game, E, f);
    } else if (a.type === 'm:bid' && sub === 'auction' && r.auc.bidders.indexOf(pid) >= 0 && r.auc.done.indexOf(pid) < 0) {
      let amt = Math.floor(Number(a.amount) || 0);
      if (amt > 0) amt = Math.max(RG().mindestgebot, Math.min(s.cash, amt));
      r._bids[pid] = amt > 0 ? amt : 0;
      r.auc.done.push(pid);
      E.ctx.sound('pop');
      if (r.auc.bidders.every((p) => r.auc.done.indexOf(p) >= 0)) resolveAuction(game, E);
    }
    sync(game);
  },

  onTick(game, now, E) {
    const r = game.round;
    if (!r || !r.sub) return;
    const sub = r.sub;
    if (sub === 'end') {
      if (!tDone(game, 'show')) return;
      if (r.fin.step < r.fin.rows.length) {
        r.fin.step++;
        E.ctx.sound(r.fin.step === r.fin.rows.length ? 'ding' : 'pop');
        tStart(game, 'show', r.fin.step === r.fin.rows.length ? END_LAST : END_STEP);
      } else {
        tClear(game, 'show');
        E.endRound();
      }
      return;
    }
    if (tDone(game, 'main')) {
      tClear(game, 'main');
      if (sub === 'goals') finishGoals(game, E);
      else if (sub === 'start') roll(game, E);
      else if (sub === 'compose') { r.sub = 'start'; tStart(game, 'main', dec()); }
      else if (sub === 'trade' || sub === 'tradeans' || sub === 'counterc') tradeEnd(game, 'no');
      else if (sub === 'move') doMove(game, E, 0);
      else if (sub === 'buy') startAuction(game, E, r.ev.f, 'abgelehnt');
      else if (sub === 'build') { r.ev.res = { k: 'mkNichtAusgebaut', p: { name: pn(game, r.pid) } }; show(game, SHOW_SHORT); }
      else if (sub === 'pick') {
        const cand = shops().filter((x) => r.own[x] && r.own[x] !== r.pid).sort((a, b) => rentOf(r, b) - rentOf(r, a));
        if (cand.length) strom(game, E, cand[0]); else nextTurn(game, E);
      } else if (sub === 'auction') resolveAuction(game, E);
    } else if (tDone(game, 'show')) {
      tClear(game, 'show');
      if (sub === 'show' || sub === 'aucRes') nextTurn(game, E);
      else if (sub === 'card') afterCard(game, E);
      else if (sub === 'tradeRes') { r.sub = 'start'; tStart(game, 'main', dec()); }
    }
    sync(game);
  },

  onRemove(game, pid, E) {
    const r = game.round;
    const i = r.order.indexOf(pid);
    if (i < 0) return;
    r.order.splice(i, 1);
    shops().forEach((f) => { if (r.own[f] === pid) { delete r.own[f]; delete r.lvl[f]; } });
    if (!r.order.length) { E.endRound(); return; }
    if (r.sub === 'goals') {
      r.goalsDone = r.goalsDone.filter((p) => p !== pid);
      if (r.order.every((p) => r.goalsDone.indexOf(p) >= 0)) finishGoals(game, E);
      return;
    }
    if (r.sub === 'end') { r.fin.rows = r.fin.rows.filter((x) => x.pid !== pid); return; }
    if (r.sub === 'auction' && r.auc) {
      r.auc.bidders = r.auc.bidders.filter((p) => p !== pid);
      r.auc.done = r.auc.done.filter((p) => p !== pid);
    }
    if (i < r.turn) r.turn--;
    else if (i === r.turn) {
      r.turn--;
      if (r.sub !== 'auction' && r.sub !== 'aucRes') { nextTurn(game, E); return; }
    }
    if (r.trade && (r.trade.from === pid || r.trade.to === pid) && (r.sub === 'trade' || r.sub === 'tradeans' || r.sub === 'counterc')) tradeEnd(game, 'no');
    if (r.sub === 'auction' && r.auc && r.auc.bidders.every((p) => r.auc.done.indexOf(p) >= 0)) resolveAuction(game, E);
    sync(game);
  },

  // Host korrigiert: Bargeld statt Punkte
  adjust(game, pid, delta) {
    const r = game.round;
    if (r && r.pl && r.pl[pid]) { r.pl[pid].cash += delta; sync(game); }
  },

  // Host überspringt: direkt zur Abrechnung
  onSkip(game, E) {
    const r = game.round;
    if (r.sub === 'end') E.endRound();
    else startEnd(game, E);
  },

  priv(game, pid) {
    const r = game.round;
    const g = r._goals && r._goals[pid];
    if (!g) return null;
    return { goal: g.pick, opts: r.sub === 'goals' ? g.opts : null, bid: r._bids && r._bids[pid] != null ? r._bids[pid] : null };
  },

  // ---------------- Fernseher ----------------
  tv(game, L) {
    const r = game.round;
    if (!M || !r || !r.sub) return { full: true, body: '' };
    if (r.sub === 'card') return { full: true, body: tvCard(game, L) };
    if (r.sub === 'auction' || r.sub === 'aucRes') return { full: true, body: tvAuction(game, L) };
    if (r.sub === 'trade' || r.sub === 'counterc' || r.sub === 'tradeans' || r.sub === 'tradeRes') return { full: true, body: tvTrade(game, L) };
    if (r.sub === 'end') return { full: true, body: tvEnd(game, L) };
    return { full: true, body: tvBoard(game, L) };
  },

  // ---------------- Handy ----------------
  phone(game, me, priv, ctx) {
    return phoneView(game, me, priv, ctx);
  },
};

// =====================================================================
// Darstellung
// =====================================================================
const CROWN_FILL = '<svg aria-hidden="true" width="{w}" height="{w}" viewBox="0 0 24 24" fill="{c}"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5L3 8z"/></svg>';
function crown(w, c) { return CROWN_FILL.replace(/\{w\}/g, w).replace('{c}', c || '#FFC233'); }

function tx(L, o) {
  if (!o) return '';
  const p = {};
  Object.keys(o.p || {}).forEach((k) => {
    if (k === 'karte') { const c = cardById(o.p[k]); p[k] = c ? c[L].titel : ''; } else p[k] = o.p[k];
  });
  return t(L, o.k, p);
}

const PIPS = { 1: [[42, 42]], 2: [[24, 24], [60, 60]], 3: [[24, 24], [42, 42], [60, 60]], 4: [[26, 26], [58, 26], [26, 58], [58, 58]], 5: [[24, 24], [60, 24], [42, 42], [24, 60], [60, 60]], 6: [[26, 22], [58, 22], [26, 42], [58, 42], [26, 62], [58, 62]] };
function die(n, size, dim) {
  let c = '';
  (PIPS[n] || []).forEach((q) => { c += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="7" fill="#0A1433"/>'; });
  return '<svg role="img" aria-label="' + n + '" width="' + size + '" height="' + size + '" viewBox="0 0 84 84"' + (dim ? ' style="opacity:.3"' : '') + '><rect x="2" y="2" width="80" height="80" rx="18" fill="#FFFFFF"/>' + c + '</svg>';
}

function headLeft(game, L) {
  const r = game.round;
  return '<div class="hs" style="--g:10px">' + crown(26) + '<span style="font-size:20px;font-weight:900">MAHALLE <span class="gold">KRALI</span></span>' +
    '<span class="muted" style="font-size:16px;margin-left:6px">' + esc(t(L, 'mkRunde', { n: Math.min(r.rnd, r.rounds), m: r.rounds })) + '</span></div>';
}

// Feld-Position im 8×6-Raster (im Uhrzeigersinn ab oben links)
function area(i) {
  if (i <= 7) return '1 / ' + (i + 1);
  if (i <= 11) return (i - 6) + ' / 8';
  if (i <= 19) return '6 / ' + (20 - i);
  return (26 - i) + ' / 1';
}

const ICON = {
  pause: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFC233" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8c0 3-1.5 4.5-1.5 7S16 14 16 17a4 4 0 0 1-4 4 4 4 0 0 1-4-4c0-3 1.5-4.5 1.5-7S8 6 8 3z"/><path d="M6 21h12"/></svg>',
  zabita: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#E8323C" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"/></svg>',
  bayram: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFC233" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="9" width="18" height="12" rx="2"/><path d="M3 13h18M12 9v12M12 9c-1.5-3-5-3.5-5-1.5S10 9 12 9zM12 9c1.5-3 5-3.5 5-1.5S14 9 12 9z"/></svg>',
  start: '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1A1300" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  bolt: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="#FFC233"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>',
};

function sq(n) { let h = ''; for (let i = 0; i < n; i++) h += '<span class="mk-bq"></span>'; return h; }
function chips(n, max, size) {
  let h = '';
  for (let i = 0; i < max; i++) h += '<span class="mk-chip' + (i < n ? '' : ' off') + '"' + (size ? ' style="width:' + size + 'px;height:' + size + 'px"' : '') + '></span>';
  return h;
}
function tok(p, on) { const c = color(p); return '<span class="mk-tk' + (on ? ' on' : '') + '" style="background:' + c.bg + ';color:' + c.fg + '">' + esc(p.name.charAt(0).toLocaleUpperCase('tr-TR')) + '</span>'; }
function ownerDot(game, pid) { const p = byId(game.players, pid); if (!p) return ''; const c = color(p); return '<span class="mk-o" style="background:' + c.bg + ';color:' + c.fg + '">' + esc(p.name.charAt(0).toLocaleUpperCase('tr-TR')) + '</span>'; }

function boardHtml(game, L) {
  const r = game.round;
  const here = {};
  r.order.forEach((pid) => { const s = r.pl[pid]; (here[s.pos] = here[s.pos] || []).push(pid); });
  let h = '';
  for (let i = 0; i < nF(); i++) {
    const x = fd(i);
    const ga = 'grid-area:' + area(i);
    let tk = '';
    if (here[i]) {
      tk = '<span class="mk-tks">' + here[i].map((pid) => { const p = byId(game.players, pid); return p ? tok(p, pid === r.pid) : ''; }).join('') + '</span>';
    }
    if (x.typ === 'laden') {
      const lv = r.lvl[i] || 0;
      const off = r.fx.strom && r.fx.strom.f === i;
      const mac = r.fx.mac && x.gruppe === 'D';
      h += '<div class="mk-f' + (off ? ' off' : '') + '" style="' + ga + '"><div class="s" style="background:' + gcol(i) + '"></div><div class="n">' + esc(x.name) + '</div>' +
        '<div class="p">₺' + fmt(x.preis) + ' ' + sq(lv) + '</div>' +
        (off ? '<span class="mk-fx">' + ICON.bolt + '</span>' : '') + (mac ? '<span class="mk-fx x2">×2</span>' : '') +
        (r.own[i] ? ownerDot(game, r.own[i]) : '') + tk + '</div>';
    } else if (x.typ === 'karte') {
      h += '<div class="mk-k" style="' + ga + '"><span style="font-size:26px;line-height:1">?</span>Mahalle<br>Kartı' + tk + '</div>';
    } else if (x.typ === 'start') {
      h += '<div class="mk-c gold" style="' + ga + '">' + ICON.start + '<span style="font-size:16px;font-weight:900">BAŞLA</span><span style="font-size:11px;font-weight:700">+₺' + fmt(RG().maas) + ' Maaş</span>' + tk + '</div>';
    } else {
      const sub = x.typ === 'pause' ? t(L, 'mkPauseKurz') : x.typ === 'zabita' ? t(L, 'mkZabitaKurz') : t(L, 'mkBayramKurz', { betrag: money(RG().bayram) });
      h += '<div class="mk-c" style="' + ga + '">' + ICON[x.typ] + '<span style="font-size:13px;font-weight:800">' + esc(x.name) + '</span><span style="font-size:11px;color:#A9B6DD">' + esc(sub) + '</span>' + tk + '</div>';
    }
  }
  return h;
}

function progress(r) {
  let h = '<div class="mk-prog" aria-hidden="true">';
  for (let i = 1; i <= r.rounds; i++) h += '<span class="' + (i < r.rnd ? 'd' : i === r.rnd ? 'c' : '') + '"></span>';
  return h + '</div>';
}

function centerHtml(game, L) {
  const r = game.round;
  const p = byId(game.players, r.pid);
  const nm = p ? p.name : '';
  let body = '';
  const timer = '<span class="pill-red hs" style="--g:8px;font-size:22px;padding:6px 14px">' + '<span class="num" data-timer="main">0:00</span></span>';
  const who = (txt, sub, right) => '<div class="hs" style="--g:14px">' + (p ? avatar(p, 52) : '') + '<div class="grow"><div style="font-size:26px;font-weight:800">' + esc(txt) + '</div>' +
    (sub ? '<div class="muted" style="font-size:17px;margin-top:2px">' + esc(sub) + '</div>' : '') + '</div>' + (right || '') + '</div>';

  if (r.sub === 'goals') {
    let ps = '';
    r.order.forEach((pid) => {
      const q = byId(game.players, pid);
      if (!q) return;
      const done = r.goalsDone.indexOf(pid) >= 0;
      ps += '<div class="vs center" style="--g:6px">' + avatar(q, 48, { dim: !done }) + '<span style="font-size:15px;font-weight:700">' + esc(q.name) + '</span>' + (done ? CHECK_SVG('#FFC233', 22) : '<span class="muted" style="font-size:13px">…</span>') + '</div>';
    });
    body = '<div class="vs center grow" style="--g:16px"><div style="font-size:28px;font-weight:800">' + esc(t(L, 'mkZiele')) + '</div>' +
      '<div class="muted" style="font-size:18px">' + esc(t(L, 'mkZieleSub')) + '</div><div class="hs center" style="--g:26px">' + ps + '</div>' + timer + '</div>';
  } else if (r.sub === 'start' || r.sub === 'compose') {
    body = '<div class="vs grow" style="--g:18px;justify-content:center">' +
      who(t(L, 'mkDran', { name: nm }), r.sub === 'compose' ? t(L, 'mkCompose', { name: nm }) : (r.tradeUsed || r.order.length < 2 ? t(L, 'mkDranSubKurz') : t(L, 'mkDranSub', { name: nm })), timer) + '</div>' +
      (r.ev ? '' : '');
  } else if (r.sub === 'move') {
    const opts = r.opts.map((o) => '<div class="mk-opt' + (o.chip ? ' chip' : '') + '"><b class="num">' + o.n + '</b><span>' + esc(fd(o.f).name) + '</span><span class="muted" style="font-size:13px">' + esc(o.chip ? t(L, 'mkChip') : t(L, 'mkSumme')) + '</span></div>').join('');
    body = '<div class="hs" style="--g:18px">' + die(r.dice[0], 72) + die(r.dice[1], 72) + '<div class="grow"><div style="font-size:24px;font-weight:800">' + esc(t(L, 'mkWuerfelt', { name: nm, a: r.dice[0], b: r.dice[1] })) + '</div>' +
      '<div class="muted" style="font-size:17px">' + esc(t(L, 'mkWaehlt')) + '</div></div>' + timer + '</div><div class="hs" style="--g:10px;margin-top:auto">' + opts + '</div>';
  } else {
    const ev = r.ev || {};
    let headline = '';
    if (ev.dice) {
      headline = '<div class="hs" style="--g:18px">' + die(ev.dice[0], 72, ev.chip && ev.die === 1) + die(ev.dice[1], 72, ev.chip && ev.die === 0) +
        '<div class="grow"><div class="hs" style="--g:10px">' + (p ? avatar(p, 36) : '') + '<span style="font-size:22px;font-weight:800">' + esc(t(L, ev.chip ? 'mkZiehtChip' : 'mkZieht', { name: nm, n: ev.n })) + '</span></div>' +
        '<div style="font-size:30px;font-weight:900;margin-top:6px">' + esc(fd(ev.f).name) + '</div>' +
        (ev.pass ? '<div class="gold" style="font-size:16px;font-weight:700;margin-top:2px">' + esc(t(L, 'mkUeberStart', { betrag: money(RG().maas) })) + '</div>' : '') + '</div></div>';
    } else if (ev.f !== undefined) {
      headline = who(nm + ' · ' + fd(ev.f).name, ev.moved ? t(L, 'mkUmzugKurz') : '');
    }
    let box = '';
    if (r.sub === 'buy') {
      const x = fd(ev.f);
      box = '<div class="mk-box"><span class="mk-stripe" style="background:' + gcol(ev.f) + '"></span><div class="grow"><div class="muted" style="font-size:14px">' + esc(t(L, 'mkFreiLaden', { feld: x.name })) + '</div>' +
        '<div style="font-size:22px;font-weight:800">' + esc(t(L, 'mkKaufFrage', { name: nm })) + ' <span class="gold">' + money(ev.price) + '</span></div>' +
        '<div class="muted" style="font-size:14px">' + esc(t(L, 'mkMieteInfo', { a: money(x.miete[0]), b: money(x.miete[1]), c: money(x.miete[2]) })) + '</div></div>' + timer + '</div>';
    } else if (r.sub === 'build') {
      const x = fd(ev.f);
      const lv = r.lvl[ev.f] || 0;
      box = '<div class="mk-box"><span class="mk-stripe" style="background:' + gcol(ev.f) + '"></span><div class="grow"><div class="muted" style="font-size:14px">' + esc(t(L, 'mkEigenLaden', { feld: x.name })) + '</div>' +
        '<div style="font-size:22px;font-weight:800">' + esc(t(L, 'mkAusbauFrage', { name: nm })) + ' <span class="gold">' + money(ev.cost) + '</span></div>' +
        '<div class="muted" style="font-size:14px">' + esc(t(L, 'mkMieteDanach', { betrag: money(x.miete[lv + 1]) })) + '</div></div>' + timer + '</div>';
    } else if (r.sub === 'pick') {
      box = '<div class="mk-box"><div class="grow" style="font-size:22px;font-weight:800">' + esc(t(L, 'mkPickTV', { name: nm })) + '</div>' + timer + '</div>';
    } else if (ev.res) {
      let arrow = '';
      if (ev.pay) {
        const a = byId(game.players, ev.pay.from), b = byId(game.players, ev.pay.to);
        if (a && b) arrow = avatar(a, 40) + '<svg aria-hidden="true" width="34" height="20" viewBox="0 0 34 20" fill="none" stroke="#FFC233" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 10h28M22 3l8 7-8 7"/></svg>' + avatar(b, 40);
      }
      box = '<div class="mk-box"><div class="grow">' + (ev.top ? '<div class="muted" style="font-size:14px">' + esc(tx(L, ev.top)) + '</div>' : '') +
        '<div style="font-size:22px;font-weight:800">' + esc(tx(L, ev.res)) + '</div></div>' + arrow + '</div>';
    }
    body = headline + box;
  }

  return '<div class="mk-center"><div class="hs" style="--g:10px">' + crown(30) + '<h1 style="margin:0;font-size:26px;font-weight:900;letter-spacing:-.3px">MAHALLE <span class="gold">KRALI</span></h1>' +
    '<span class="soft" style="margin-left:auto;font-size:16px;font-weight:700">' + esc(t(L, 'mkRunde', { n: Math.min(r.rnd, r.rounds), m: r.rounds })) + '</span></div>' +
    progress(r) + body + '</div>';
}

function sideHtml(game, L) {
  const r = game.round;
  const n = r.order.length;
  const sm = n >= 5;
  let h = '<div class="mk-side"><div class="hs" style="justify-content:space-between;font-size:15px;color:#A9B6DD"><span>' + esc(t(L, 'mkBargeld')) + '</span>' +
    '<span class="hs" style="--g:6px"><span class="mk-chip"></span><span>' + esc(t(L, 'mkChipLegende')) + '</span></span></div>';
  r.order.forEach((pid) => {
    const p = byId(game.players, pid);
    if (!p) return;
    const s = r.pl[pid];
    const mine = owned(r, pid);
    const c = color(p);
    const sqs = mine.map((f) => '<span class="mk-sq" style="background:' + gcol(f) + '"></span>').join('');
    h += '<div class="mk-pc' + (sm ? ' sm' : '') + '"' + (pid === r.pid ? ' style="box-shadow:inset 0 0 0 2px ' + c.bg + '"' : '') + '>' +
      '<div class="hs" style="--g:' + (sm ? 10 : 12) + 'px">' + avatar(p, sm ? 30 : 40, { dim: !p.online }) + '<span class="mk-pn">' + esc(p.name) + '</span>' +
      '<span class="mk-cash num' + (s.cash < 0 ? ' neg' : '') + '">' + money(s.cash) + '</span></div>' +
      '<div class="hs mk-pl" style="--g:5px"><span>' + esc(mine.length === 1 ? t(L, 'mkLaden1') : t(L, 'mkLaedenN', { n: mine.length })) + '</span>' + sqs +
      '<span class="hs" style="--g:4px;margin-left:auto" aria-label="' + s.chips + '">' + chips(s.chips, RG().chips) + '</span></div></div>';
  });
  const maxLog = n >= 5 ? 2 : 3;
  const lines = r.log.slice(0, maxLog).map((e) => '<div>' + esc(tx(L, e)) + '</div>').join('');
  h += '<div class="mk-log"><div class="muted" style="font-size:14px">' + esc(t(L, 'mkZuletzt')) + '</div>' + (lines || '<div class="muted">–</div>') + '</div>';
  return h + '</div>';
}

function tvBoard(game, L) {
  return '<div class="mk"><div class="mk-board">' + boardHtml(game, L) + centerHtml(game, L) + '</div>' + sideHtml(game, L) + '</div>';
}

function fullHead(game, L, mid, right) {
  return '<div class="mk-hd">' + headLeft(game, L) + (mid || '<span></span>') + '<div style="justify-self:end">' + (right || '') + '</div></div>';
}

function chipHead(p, text) {
  return '<div class="hs mk-chiphd" style="--g:12px">' + avatar(p, 44) + '<span>' + esc(text) + '</span></div>';
}

// ---- Karte ----
const CARD_ICON = {
  'mk-dugun': '<svg aria-hidden="true" width="96" height="70" viewBox="0 0 96 70" fill="none" stroke="#FFC233" stroke-width="7"><circle cx="34" cy="40" r="24"/><circle cx="62" cy="40" r="24"/><path d="M56 8l6-6 6 6" stroke-width="5" stroke-linejoin="round"/></svg>',
};
function tvCard(game, L) {
  const r = game.round;
  const c = r.card;
  const k = cardById(c.id);
  const p = byId(game.players, c.pid);
  const icon = CARD_ICON[c.id] || '<span class="mk-qbig">?</span>';
  let rows = '';
  c.rows.slice().sort((a, b) => a.d - b.d).forEach((x) => {
    const q = byId(game.players, x.pid);
    if (!q) return;
    const plus = x.d > 0;
    rows += '<div class="mk-row' + (plus ? ' plus' : '') + '">' + avatar(q, 48) + '<span style="font-size:22px;font-weight:' + (plus ? 800 : 700) + '">' + esc(q.name) + '</span>' +
      '<span class="num mk-amt">' + (plus ? '+' : '−') + '₺' + fmt(Math.abs(x.d)) + '</span></div>';
  });
  const right = '<div class="vs" style="--g:14px">' + (c.note ? '<div style="font-size:20px;color:#C9D3F2;line-height:1.4">' + esc(tx(L, c.note)) + '</div>' : '') + rows + '</div>';
  return '<div class="mk-full">' + fullHead(game, L, p ? chipHead(p, t(L, 'mkZiehtKarte', { name: p.name })) : '') +
    '<div class="mk-cardgrid"><div class="mk-cardw"><div class="mk-cardh"><span class="mk-q">?</span><span>MAHALLE KARTI</span></div>' +
    '<div class="vs center" style="--g:14px;padding:30px 34px 36px">' + icon + '<h1 class="mk-ctitle">' + esc(k[L].titel) + '</h1><p class="mk-ctext">' + esc(k[L].text) + '</p></div></div>' + right + '</div></div>';
}

// ---- Versteigerung ----
function shopCard(L, f) {
  const x = fd(f);
  return '<div class="mk-shop"><div class="mk-shoph" style="background:' + gcol(f) + '"><div style="font-size:13px;font-weight:700;letter-spacing:.5px">' + esc(t(L, 'mkLadenGross')) + '</div>' +
    '<div style="font-size:32px;font-weight:900;line-height:1.1">' + esc(x.name) + '</div></div>' +
    '<div class="vs" style="--g:10px;padding:20px 26px 24px;font-size:18px">' +
    '<div class="hs" style="justify-content:space-between"><span>' + esc(t(L, 'mkNormalpreis')) + '</span><b>' + money(x.preis) + '</b></div><div style="height:1px;background:#DDE3F3"></div>' +
    '<div class="hs" style="justify-content:space-between"><span>' + esc(t(L, 'mkMieteL')) + '</span><b>' + money(x.miete[0]) + '</b></div>' +
    '<div class="hs" style="justify-content:space-between"><span>' + esc(t(L, 'mkMit1')) + '</span><b>' + money(x.miete[1]) + '</b></div>' +
    '<div class="hs" style="justify-content:space-between"><span>' + esc(t(L, 'mkMit2')) + '</span><b>' + money(x.miete[2]) + '</b></div>' +
    '<div class="mk-shopnote">' + esc(M.gruppen[x.gruppe][L]) + '</div></div></div>';
}

function tvAuction(game, L) {
  const r = game.round;
  const a = r.auc;
  const x = fd(a.f);
  const by = pn(game, a.by);
  const why = a.why === 'abgelehnt' ? t(L, 'mkWhyAbgelehnt') : a.why === 'zuwenig' ? t(L, 'mkWhyZuwenig', { name: by }) : a.why === 'nachbarn' ? t(L, 'mkWhyNachbarn') : '';
  const res = a.res;
  let tiles = '';
  const ps = a.bidders.length ? a.bidders : r.order;
  ps.forEach((pid) => {
    const q = byId(game.players, pid);
    if (!q) return;
    const win = res && res.winner === pid;
    let val;
    if (res) val = res.bids[pid] ? money(res.bids[pid]) : '–';
    else val = a.done.indexOf(pid) >= 0 ? CHECK_SVG('#FFC233', 44) : '<span class="muted live" style="font-size:22px">' + esc(t(L, 'mkUeberlegt')) + '</span>';
    tiles += '<div class="mk-bid' + (win ? ' win' : '') + '">' + (win ? '<span class="mk-bidcrown">' + crown(40, '#1A1300') + '</span>' : '') + avatar(q, 56) +
      '<span style="font-size:20px;font-weight:' + (win ? 800 : 700) + '">' + esc(q.name) + '</span><span class="num mk-bidv">' + val + '</span></div>';
  });
  const cols = Math.min(Math.max(ps.length, 2), 3);
  let bottom;
  if (res && res.winner) {
    bottom = '<div class="mk-resbar"><svg aria-hidden="true" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#FFC233" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l6 6M11 7l6 6M4 20l8-8M12.5 5.5l6 6-3 3-6-6z"/><path d="M3 21h8"/></svg>' +
      '<div class="grow"><div style="font-size:26px;font-weight:800">' + esc(t(L, 'mkErsteigert', { name: pn(game, res.winner), feld: x.name })) + ' <span class="gold">' + money(res.amt) + '</span>!</div>' +
      '<div class="muted" style="font-size:16px">' + esc(t(L, 'mkNurGewinner')) + '</div></div></div>';
  } else if (res) {
    bottom = '<div class="mk-resbar"><div class="grow" style="font-size:24px;font-weight:800">' + esc(t(L, 'mkKeinGebot')) + '</div></div>';
  } else {
    bottom = '<div class="mk-resbar"><div class="grow" style="font-size:22px;font-weight:700">' + esc(t(L, 'mkBietenAlle', { betrag: money(RG().mindestgebot) })) + '</div>' +
      '<span class="pill-red hs" style="--g:8px"><span class="num" data-timer="main">0:00</span></span></div>';
  }
  return '<div class="mk-full">' + fullHead(game, L, '<h1 class="mk-redpill">' + esc(t(L, 'mkVersteigerung')) + '</h1>', '<span class="muted" style="font-size:16px">' + esc(why) + '</span>') +
    '<div class="mk-aucgrid">' + shopCard(L, a.f) + '<div class="vs" style="--g:16px"><div class="soft" style="font-size:18px">' + esc(res ? t(L, 'mkGebote') : t(L, 'mkGeheim')) + '</div>' +
    '<div class="mk-bids" style="grid-template-columns:repeat(' + cols + ',minmax(0,1fr))">' + tiles + '</div></div></div>' + bottom + '</div>';
}

// ---- Handel ----
function tradeSide(game, L, pid, give) {
  const q = byId(game.players, pid);
  let items = '';
  if (give.cash) items += '<div class="mk-titem"><span class="mk-coin">₺</span><span class="num gold" style="font-size:30px;font-weight:900">' + money(give.cash) + '</span></div>';
  give.shops.forEach((f) => {
    const lv = game.round.lvl[f] || 0;
    items += '<div class="mk-titem"><span class="mk-stripe" style="background:' + gcol(f) + ';height:40px"></span><span style="font-size:26px;font-weight:800">' + esc(fd(f).name) + '</span>' + (lv ? '<span class="hs" style="--g:4px">' + sq(lv) + '</span>' : '') + '</div>';
  });
  if (!items) items = '<div class="muted" style="font-size:22px">' + esc(t(L, 'mkNichts')) + '</div>';
  return '<div class="card vs" style="--g:14px;padding:24px 28px"><div class="hs" style="--g:12px">' + (q ? avatar(q, 48) : '') + '<span style="font-size:22px;font-weight:700">' + esc(t(L, 'mkGibt', { name: q ? q.name : '?' })) + '</span></div>' + items + '</div>';
}

function tvTrade(game, L) {
  const r = game.round;
  const T = r.trade;
  if (!T) return tvBoard(game, L);
  let status;
  if (r.sub === 'counterc') status = t(L, 'mkGegenCompose', { name: pn(game, T.to) });
  else if (r.sub === 'tradeRes') status = T.res === 'ok' ? t(L, 'mkTradeOk') : T.res === 'invalid' ? t(L, 'mkTradeInvalid') : t(L, 'mkTradeNo');
  else status = t(L, 'mkAntwortet', { name: pn(game, T.to) });
  const timer = r.sub === 'tradeRes' ? '' : '<span class="pill-red hs" style="--g:8px"><span class="num" data-timer="main">0:00</span></span>';
  const arrows = '<svg aria-hidden="true" width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="#C9D3F2" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4"/></svg>';
  const ok = r.sub === 'tradeRes' && T.res === 'ok';
  return '<div class="mk-full">' + fullHead(game, L, '<h1 class="mk-redpill">' + esc(T.counter ? t(L, 'mkGegen') : t(L, 'mkHandel')) + '</h1>') +
    '<div class="mk-tradegrid">' + tradeSide(game, L, T.from, T.give) + arrows + tradeSide(game, L, T.to, T.get) + '</div>' +
    '<div class="mk-resbar"' + (ok ? '' : r.sub === 'tradeRes' ? ' style="box-shadow:inset 0 0 0 2px #E8323C"' : '') + '><div class="grow" style="font-size:26px;font-weight:800">' + esc(status) + '</div>' + timer + '</div></div>';
}

// ---- Abrechnung ----
function tvEnd(game, L) {
  const r = game.round;
  const f = r.fin;
  const n = f.rows.length;
  const byPlace = f.rows.slice().reverse();
  let rows = '';
  byPlace.forEach((x, i) => {
    const place = i + 1;
    const shown = n - i <= f.step;
    const q = byId(game.players, x.pid);
    if (!q) return;
    if (!shown) {
      rows += '<div class="mk-er hidden"><span class="rankno">' + place + '.</span><span class="mk-qs">?</span><span class="muted" style="font-size:22px">…</span><span></span><span></span><span></span><span></span><span></span></div>';
      return;
    }
    const z = goalById(x.goal);
    rows += '<div class="mk-er' + (place === 1 && f.step >= n ? ' first' : '') + '"><span class="rankno">' + place + '.</span>' + avatar(q, 40, { crown: place === 1 && f.step >= n }) +
      '<span class="mk-ern">' + esc(q.name) + '</span>' +
      '<span class="num' + (x.cash < 0 ? ' red' : '') + '">' + money(x.cashV) + '</span><span class="num">' + money(x.shopV) + '</span><span class="num">' + money(x.bV) + '</span>' +
      '<span class="mk-goal' + (x.ok ? ' ok' : '') + '">' + (x.ok ? CHECK_SVG('#1A1300', 16) : CROSS_SVG('#FF7A82', 14)) + '<span>' + esc(z ? z[L] : '–') + '</span><b class="num">' + (x.ok ? '+' + money(x.bonus) : '') + '</b></span>' +
      '<span class="num gold mk-tot">' + money(x.total) + '</span></div>';
  });
  let titles = '';
  if (f.step >= n) {
    titles = '<div class="hs" style="--g:14px">' + f.titles.map((x) => {
      const q = byId(game.players, x.pid);
      return q ? '<div class="mk-title">' + avatar(q, 36) + '<div class="grow"><div style="font-size:18px;font-weight:800">' + esc(t(L, x.k)) + ' · ' + esc(q.name) + '</div><div class="muted" style="font-size:14px">' + esc(t(L, x.sub)) + ' · ' + esc(x.v) + '</div></div></div>' : '';
    }).join('') + '</div>';
  }
  const winner = f.step >= n ? byId(game.players, f.rows[n - 1].pid) : null;
  return '<div class="mk-full">' + fullHead(game, L, '<h1 class="mk-redpill">' + esc(t(L, 'mkAbrechnung')) + '</h1>', '<span class="muted" style="font-size:15px">' + esc(t(L, 'mkSchulden')) + '</span>') +
    (winner ? '<div class="logo" style="font-size:52px;text-align:center">' + esc(t(L, 'mkKrali', { name: winner.name })) + '</div>' : '') +
    '<div class="vs" style="--g:8px"><div class="mk-er head"><span></span><span></span><span></span><span>' + esc(t(L, 'mkBargeld')) + '</span><span>' + esc(t(L, 'mkLaedenWert')) + '</span><span>' + esc(t(L, 'mkAusbauten')) + '</span><span>' + esc(t(L, 'mkZiel')) + '</span><span>' + esc(t(L, 'mkGesamt')) + '</span></div>' + rows + '</div>' +
    titles + '</div>';
}

// ---------------- Handy ----------------
function cashPill(s) { return '<span class="mk-ppill num' + (s.cash < 0 ? ' neg' : '') + '">' + money(s.cash) + '</span>'; }

function folge(game, L, pid, o) {
  const r = game.round;
  const x = fd(o.f);
  const s = r.pl[pid];
  const cash = s.cash + (o.pass ? RG().maas : 0);
  let txt = '', bad = false;
  if (x.typ === 'laden') {
    const ow = r.own[o.f];
    if (!ow) { const pr = disc(r, pid, x.preis); txt = t(L, cash >= pr ? 'mkFolgeKaufen' : 'mkFolgeTeuer', { betrag: money(pr) }); }
    else if (ow === pid) { const lv = r.lvl[o.f] || 0; txt = lv >= 2 ? t(L, 'mkFolgeEigenVoll') : t(L, 'mkFolgeEigen', { betrag: money(disc(r, pid, x.ausbau)) }); }
    else { const m = rentOf(r, o.f); txt = t(L, 'mkFolgeMiete', { name: pn(game, ow), betrag: money(m) }); bad = m > 0; }
  } else if (x.typ === 'karte') txt = t(L, 'mkFolgeKarte');
  else if (x.typ === 'pause') txt = t(L, 'mkFolgePause');
  else if (x.typ === 'zabita') { const n = owned(r, pid).length; txt = t(L, 'mkFolgeZabita', { betrag: money(Math.max(RG().zabitaMin, Math.min(RG().zabitaMax, n * RG().zabitaProLaden))) }); bad = true; }
  else if (x.typ === 'bayram') txt = t(L, 'mkFolgeBayram', { betrag: money(RG().bayram) });
  else txt = t(L, 'mkFolgeStart');
  if (o.pass && x.typ !== 'start') txt = t(L, 'mkFolgeUeber', { betrag: money(RG().maas) }) + ' · ' + txt;
  return { txt: txt, bad: bad };
}

function goalBox(L, priv) {
  const z = priv && goalById(priv.goal);
  if (!z) return '';
  return '<div class="mk-goalbox"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#FFC233" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>' +
    '<div class="grow"><div style="font-size:13px;color:#FFC233;font-weight:700">' + esc(t(L, 'mkGeheimZiel')) + '</div><div style="font-size:16px;font-weight:700">' + esc(z[L]) + ' · +' + money(z.bonus) + '</div></div></div>';
}

function chipLine(L, s) {
  return '<div class="hs" style="--g:10px;font-size:15px;color:#C9D3F2"><span class="hs" style="--g:5px">' + chips(s.chips, RG().chips, 14) + '</span><span>' + esc(t(L, 'mkChipsLeft', { n: s.chips, m: RG().chips })) + '</span></div>';
}

function shopPill(game, f, on, ui) {
  const lv = game.round.lvl[f] || 0;
  return '<button type="button" class="mk-sp' + (on ? ' on' : '') + '" ' + ui + '><span class="mk-stripe" style="background:' + gcol(f) + '"></span><span class="grow">' + esc(fd(f).name) + '</span>' + (lv ? '<span class="hs" style="--g:3px">' + sq(lv) + '</span>' : '') + '<span class="muted small">' + money(fd(f).preis) + '</span></button>';
}

function lui(kind, k, v, extra) { return 'data-ui="' + kind + '" data-k="' + k + '" data-v=\'' + esc(JSON.stringify(v)) + '\'' + (extra || ''); }

function composer(game, me, L, local, toFixed, base) {
  const r = game.round;
  const key = 'tr' + r.rnd + '.' + r.turn + '.' + r.sub;
  if (local.trKey !== key) {
    local.trKey = key;
    if (base) { local.to = base.from; local.myShops = base.get.shops.slice(); local.theirShops = base.give.shops.slice(); local.myCash = base.get.cash; local.theirCash = base.give.cash; }
    else { local.to = toFixed || r.order.filter((p) => p !== me.id)[0]; local.myShops = []; local.theirShops = []; local.myCash = 0; local.theirCash = 0; }
  }
  const s = r.pl[me.id];
  const to = toFixed || local.to;
  const other = r.pl[to];
  let h = '';
  if (!toFixed) {
    h += '<div class="plabel">' + esc(t(L, 'mkMitWem')) + '</div><div class="seg">' + r.order.filter((p) => p !== me.id).map((p) =>
      '<button type="button" class="' + (p === to ? 'on' : '') + '" ' + lui('lset', 'to', p, ' data-reset="theirShops,theirCash"') + '>' + esc(pn(game, p)) + '</button>').join('') + '</div>';
  }
  const mine = owned(r, me.id);
  const theirs = owned(r, to);
  const money5 = (k, max) => '<div class="mk-money"><button type="button" class="mini" ' + lui('ladd', k, -50, ' data-min="0" data-max="' + max + '"') + '>−50</button>' +
    '<span class="num gold" style="font-size:26px;font-weight:900;flex:1;text-align:center">' + money(local[k] || 0) + '</span>' +
    '<button type="button" class="mini" ' + lui('ladd', k, 50, ' data-min="0" data-max="' + max + '"') + '>+50</button></div>';
  h += card('<div class="ph2" style="font-size:20px">' + esc(t(L, 'mkDuGibst')) + '</div>' +
    (mine.length ? '<div class="vs" style="--g:8px">' + mine.map((f) => shopPill(game, f, local.myShops.indexOf(f) >= 0, lui('ltog', 'myShops', f))).join('') + '</div>' : '<div class="psoft small">' + esc(t(L, 'mkKeineLaeden')) + '</div>') +
    '<div class="plabel">' + esc(t(L, 'mkGeld')) + '</div>' + money5('myCash', Math.max(0, s.cash)));
  h += card('<div class="ph2" style="font-size:20px">' + esc(t(L, 'mkDuBekommst', { name: pn(game, to) })) + '</div>' +
    (theirs.length ? '<div class="vs" style="--g:8px">' + theirs.map((f) => shopPill(game, f, local.theirShops.indexOf(f) >= 0, lui('ltog', 'theirShops', f))).join('') + '</div>' : '<div class="psoft small">' + esc(t(L, 'mkKeineLaedenX', { name: pn(game, to) })) + '</div>') +
    '<div class="plabel">' + esc(t(L, 'mkGeld')) + ' · ' + esc(t(L, 'mkHat', { name: pn(game, to), betrag: money(other ? other.cash : 0) })) + '</div>' + money5('theirCash', Math.max(0, other ? other.cash : 0)));
  const act = { type: 'm:offer', to: to, loc: { myShops: 'myShops', theirShops: 'theirShops', myCash: 'myCash', theirCash: 'theirCash' } };
  const empty = !local.myShops.length && !local.theirShops.length && !local.myCash && !local.theirCash;
  return h + '<div class="pbottom">' + btn(t(L, 'mkSchicken'), '', act, 'gold', empty) +
    (base ? btn(t(L, 'mkAblehnen'), '', { type: 'm:tDecline' }, 'ghost') : btn(t(L, 'mkAbbrechen'), '', { type: 'm:cancel' }, 'ghost')) + '</div>';
}

function offerView(game, L, T, mine) {
  const side = (title, give) => {
    let items = '';
    if (give.cash) items += '<span class="num gold" style="font-size:28px;font-weight:900">' + money(give.cash) + '</span>';
    give.shops.forEach((f) => { items += '<span class="hs" style="--g:6px;font-size:20px;font-weight:800"><span class="mk-stripe" style="background:' + gcol(f) + '"></span>' + esc(fd(f).name) + ' ' + sq(game.round.lvl[f] || 0) + '</span>'; });
    if (!items) items = '<span class="muted">' + esc(t(L, 'mkNichts')) + '</span>';
    return '<div class="pcard center" style="padding:16px 12px"><span class="psoft small">' + esc(title) + '</span>' + items + '</div>';
  };
  if (mine) return '<div class="mk-offer">' + side(t(L, 'mkDuGibstKurz'), T.give) +
    '<svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#C9D3F2" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4"/></svg>' +
    side(t(L, 'mkDuBekommst', { name: pn(game, T.to) }), T.get) + '</div>';
  return '<div class="mk-offer">' + side(t(L, 'mkGibtDir', { name: pn(game, T.from) }), T.give) +
    '<svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#C9D3F2" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h14l-4-4M20 16H6l4 4"/></svg>' +
    side(t(L, 'mkDuGibstKurz'), T.get) + '</div>';
}

function waitingView(game, me, priv, L, msg) {
  const r = game.round;
  const mine = owned(r, me.id);
  const list = mine.length ? mine.map((f) => '<div class="hs" style="--g:8px"><span class="mk-stripe" style="background:' + gcol(f) + '"></span><span class="grow" style="font-weight:700">' + esc(fd(f).name) + '</span>' + sq(r.lvl[f] || 0) +
    '<span class="muted small">' + esc(t(L, 'mkMieteKurz', { betrag: money(rentOf(r, f)) })) + '</span></div>').join('') : '<div class="psoft small">' + esc(t(L, 'mkKeineLaeden')) + '</div>';
  return card('<h1 class="ph2">' + esc(msg) + '</h1><div class="psoft">' + esc(t(L, 'mkSchauTV')) + '</div>') +
    card('<div class="plabel">' + esc(t(L, 'mkDeineLaeden')) + '</div><div class="vs" style="--g:10px">' + list + '</div>') +
    chipLine(L, r.pl[me.id]) + goalBox(L, priv);
}

function phoneView(game, me, priv, ctx) {
  const L = ctx.lang;
  const r = game.round;
  const local = ctx.local || {};
  if (!M || !r || !r.sub) return { main: top(me, 'Mahalle Kralı') + card('<div class="psoft live">…</div>') };
  const s = r.pl[me.id];
  if (!s) return { main: top(me, 'Mahalle Kralı') + card('<div class="psoft">' + esc(t(L, 'mkZuschauer')) + '</div>') };
  const sub = r.sub;
  const head = (extra, right) => top(me, 'Mahalle Kralı · ' + (extra || t(L, 'mkRunde', { n: Math.min(r.rnd, r.rounds), m: r.rounds })), right || cashPill(s));
  const actP = byId(game.players, r.pid);
  const actName = actP ? actP.name : '';
  const isMe = r.pid === me.id || (ctx.actAs && ctx.actAs === r.pid);
  const forWho = ctx.actAs && ctx.actAs !== me.id ? '<div class="pbanner">' + esc(t(L, 'hostFuer', { name: pn(game, ctx.actAs) })) + '</div>' : '';

  if (sub === 'goals') {
    if (priv && priv.opts && r.goalsDone.indexOf(me.id) < 0) {
      const opts = priv.opts.map((id) => { const z = goalById(id); return z ? '<button type="button" class="mk-gbtn" data-act=\'' + esc(JSON.stringify({ type: 'm:goal', id: id })) + '\'><span class="grow">' + esc(z[L]) + '</span><b class="gold num">+' + money(z.bonus) + '</b></button>' : ''; }).join('');
      return { main: head('', timerPill('main')) + card('<h1 class="ph1">' + esc(t(L, 'mkZielWaehlen')) + '</h1><div class="psoft">' + esc(t(L, 'mkZielHint')) + '</div>') + '<div class="vs" style="--g:12px">' + opts + '</div>' };
    }
    return { main: head() + card('<h1 class="ph2">' + esc(t(L, 'mkZielGewaehlt')) + '</h1>', 'center') + goalBox(L, priv) };
  }

  if (sub === 'auction' || sub === 'aucRes') {
    const a = r.auc;
    const x = fd(a.f);
    if (sub === 'aucRes') {
      const res = a.res;
      const won = res.winner === me.id;
      return { main: head(t(L, 'mkVersteigerung')) + card('<h1 class="ph2">' + esc(res.winner ? t(L, 'mkErsteigert', { name: pn(game, res.winner), feld: x.name }) + ' ' + money(res.amt) : t(L, 'mkKeinGebot')) + '</h1>' +
        (won ? '<div class="pbig gold">' + crown(56) + '</div>' : (priv && priv.bid ? '<div class="psoft">' + esc(t(L, 'mkGebotWar', { betrag: money(priv.bid) })) + '</div>' : '')), 'center') };
    }
    const shopHead = '<div class="mk-pshop"><div style="height:10px;background:' + gcol(a.f) + '"></div><div class="vs" style="--g:6px;padding:16px 20px 18px"><h1 style="margin:0;font-size:28px;font-weight:900">' + esc(x.name) + '</h1>' +
      '<div class="hs" style="justify-content:space-between;font-size:16px;color:#C9D3F2"><span>' + esc(t(L, 'mkNormalpreis')) + '</span><b style="color:#fff">' + money(x.preis) + '</b></div>' +
      '<div class="hs" style="justify-content:space-between;font-size:16px;color:#C9D3F2"><span>' + esc(t(L, 'mkDeinGeld')) + '</span><b style="color:#fff">' + money(s.cash) + '</b></div></div></div>';
    let others = '';
    a.bidders.filter((p) => p !== me.id).forEach((p) => {
      const q = byId(game.players, p);
      if (!q) return;
      const d = a.done.indexOf(p) >= 0;
      others += '<div class="hs" style="--g:10px">' + avatar(q, 28) + '<span style="font-size:16px;font-weight:700">' + esc(q.name) + '</span><span style="margin-left:auto;font-size:14px;color:' + (d ? '#FFC233' : '#A9B6DD') + '">' + (d ? esc(t(L, 'mkGeboten')) : esc(t(L, 'mkUeberlegt'))) + '</span></div>';
    });
    const othersBox = others ? '<div class="pcard" style="padding:12px 16px">' + others + '</div>' : '';
    if (a.bidders.indexOf(me.id) < 0) {
      return { main: head(t(L, 'mkVersteigerung'), timerPill('main')) + shopHead + card('<div class="psoft">' + esc(t(L, 'mkKeinGeldBieten')) + '</div>') + othersBox };
    }
    if (a.done.indexOf(me.id) >= 0) {
      return { main: head(t(L, 'mkVersteigerung'), timerPill('main')) + shopHead + card('<h1 class="ph2">' + esc(priv && priv.bid ? t(L, 'mkGebotWar', { betrag: money(priv.bid) }) : t(L, 'mkNichtGeboten')) + '</h1><div class="psoft">' + esc(t(L, 'mkWarteGebote')) + '</div>', 'center') + othersBox };
    }
    const key = 'auc' + r.rnd + '.' + r.turn + '.' + a.f;
    const max = Math.max(RG().mindestgebot, Math.floor(s.cash / 10) * 10);
    if (local.bidKey !== key) { local.bidKey = key; local.bid = Math.min(max, Math.max(RG().mindestgebot, r10(x.preis / 2))); }
    const stepBtn = (d) => '<button type="button" class="mk-step" ' + lui('ladd', 'bid', d, ' data-min="' + RG().mindestgebot + '" data-max="' + max + '"') + '>' + (d > 0 ? '+' : '−') + Math.abs(d) + '</button>';
    return {
      main: head(t(L, 'mkVersteigerung'), timerPill('main')) + shopHead +
        '<div class="vs center" style="--g:12px"><div class="soft" style="font-size:16px">' + esc(t(L, 'mkDeinGebot')) + '</div><div class="num gold" style="font-size:64px;font-weight:900;line-height:1">' + money(local.bid) + '</div>' +
        '<div class="mk-steps">' + stepBtn(-50) + stepBtn(-10) + stepBtn(10) + stepBtn(50) + '</div></div>' +
        note(esc(t(L, 'mkGebotHint'))) +
        '<div class="pbottom">' + othersBox + btn(t(L, 'mkGebotAbgeben'), '', { type: 'm:bid', loc: { amount: 'bid' } }, 'gold') + btn(t(L, 'mkNichtBieten'), '', { type: 'm:bid', amount: 0 }, 'ghost') + '</div>',
    };
  }

  if (sub === 'trade' || sub === 'counterc' || sub === 'tradeans' || sub === 'tradeRes') {
    const T = r.trade;
    if (!T) return { main: head() };
    const answering = T.to === me.id || (ctx.actAs && ctx.actAs === T.to);
    if (sub === 'tradeRes') {
      return { main: head(t(L, 'mkHandel')) + card('<h1 class="ph2">' + esc(T.res === 'ok' ? t(L, 'mkTradeOk') : T.res === 'invalid' ? t(L, 'mkTradeInvalid') : t(L, 'mkTradeNo')) + '</h1>', 'center') };
    }
    if (sub === 'counterc' && answering) {
      return { main: head(t(L, 'mkGegen'), timerPill('main')) + forWho + composer(game, me, L, local, T.from, T) };
    }
    if ((sub === 'trade' || sub === 'tradeans') && answering) {
      const from = byId(game.players, T.from);
      return {
        main: head(T.counter ? t(L, 'mkGegen') : t(L, 'mkHandel'), timerPill('main')) + forWho +
          '<div class="hs" style="--g:12px">' + (from ? avatar(from, 40) : '') + '<h1 class="ph2" style="font-size:24px">' + esc(t(L, T.counter ? 'mkGegenVon' : 'mkWillDein', { name: pn(game, T.from) })) + '</h1></div>' +
          offerView(game, L, T) +
          '<div class="pbottom">' + btn(t(L, 'mkAnnehmen'), '', { type: 'm:tAccept' }, 'gold') +
          (sub === 'trade' ? btn(t(L, 'mkGegenMachen'), '', { type: 'm:tCounter' }, 'dark') : '') +
          btn(t(L, 'mkAblehnen'), '', { type: 'm:tDecline' }, 'ghost') + '</div>',
      };
    }
    const waitFor = sub === 'counterc' ? t(L, 'mkGegenCompose', { name: pn(game, T.to) }) : t(L, 'mkAntwortet', { name: pn(game, T.to) });
    return { main: head(t(L, 'mkHandel'), timerPill('main')) + card('<h1 class="ph2">' + esc(waitFor) + '</h1>') + (T.from === me.id && sub !== 'counterc' ? offerView(game, L, T, true) : '') };
  }

  if (isMe) {
    const pos = fd(s.pos).name;
    if (sub === 'start') {
      const canTrade = !r.tradeUsed && r.order.length > 1;
      return {
        main: head('', timerPill('main')) + forWho +
          card('<h1 class="ph1">' + esc(t(L, 'mkDuDran')) + '</h1><div class="psoft">' + esc(t(L, 'mkDuStehst', { feld: pos })) + '</div>') +
          chipLine(L, s) + goalBox(L, priv) +
          '<div class="pbottom">' + btn(t(L, 'mkWuerfeln'), '', { type: 'm:roll' }, 'gold') + (canTrade ? btn(t(L, 'mkHandelAnbieten'), t(L, 'mkHandelSub'), { type: 'm:compose' }, 'dark') : '') + '</div>',
      };
    }
    if (sub === 'compose') return { main: head(t(L, 'mkHandel'), timerPill('main')) + forWho + composer(game, me, L, local, null, null) };
    if (sub === 'move') {
      const opts = r.opts.map((o, i) => {
        const fo = folge(game, L, r.pid, o);
        return '<button type="button" class="mk-mv' + (fo.bad ? ' bad' : '') + '" data-act=\'' + esc(JSON.stringify({ type: 'm:move', i: i })) + '\'><span class="mk-mvn">' + o.n + '</span><span class="vs" style="--g:2px;min-width:0;text-align:left">' +
          '<span style="font-size:13px;font-weight:700;color:' + (o.chip ? '#FFC233' : '#A9B6DD') + '">' + esc(o.chip ? t(L, 'mkChipEinsetzen') : t(L, 'mkSummeNormal')) + '</span>' +
          '<span style="font-size:20px;font-weight:800">' + esc(fd(o.f).name) + '</span><span style="font-size:15px;color:' + (fo.bad ? '#FF7A82' : '#C9D3F2') + '">' + esc(fo.txt) + '</span></span></button>';
      }).join('');
      return {
        main: head('', timerPill('main')) + forWho +
          '<div class="pcard hs" style="--g:16px;padding:16px 20px"><div class="grow"><h1 style="margin:0;font-size:24px;font-weight:900">' + esc(t(L, 'mkDuDran')) + '</h1><div class="psoft small">' + esc(t(L, 'mkDuStehst', { feld: pos })) + '</div></div>' + die(r.dice[0], 56) + die(r.dice[1], 56) + '</div>' +
          '<div style="font-size:16px;font-weight:700;color:#C9D3F2">' + esc(t(L, 'mkWohin')) + '</div><div class="vs" style="--g:10px">' + opts + '</div>' + chipLine(L, s) + goalBox(L, priv),
      };
    }
    if (sub === 'buy') {
      const f = r.ev.f;
      const x = fd(f);
      return {
        main: head('', timerPill('main')) + forWho +
          '<div class="mk-pshop"><div style="height:10px;background:' + gcol(f) + '"></div><div class="vs" style="--g:8px;padding:16px 20px 18px"><div class="psoft small">' + esc(M.gruppen[x.gruppe][L]) + ' · ' + esc(t(L, 'mkFrei')) + '</div><h1 style="margin:0;font-size:30px;font-weight:900">' + esc(x.name) + '</h1>' +
          '<div class="psoft">' + esc(t(L, 'mkMieteInfo', { a: money(x.miete[0]), b: money(x.miete[1]), c: money(x.miete[2]) })) + '</div>' +
          (s.rabatt ? '<div class="pbanner gold">' + esc(t(L, 'mkRabattAktiv')) + '</div>' : '') + '</div></div>' + goalBox(L, priv) +
          '<div class="pbottom">' + btn(t(L, 'mkKaufen', { betrag: money(r.ev.price) }), t(L, 'mkDuHast', { betrag: money(s.cash) }), { type: 'm:buy', yes: true }, 'gold') +
          btn(t(L, 'mkNichtKaufen'), t(L, 'mkNichtKaufenSub'), { type: 'm:buy', yes: false }, 'ghost') + '</div>',
      };
    }
    if (sub === 'build') {
      const f = r.ev.f;
      const x = fd(f);
      const lv = r.lvl[f] || 0;
      return {
        main: head('', timerPill('main')) + forWho +
          '<div class="mk-pshop"><div style="height:10px;background:' + gcol(f) + '"></div><div class="vs" style="--g:8px;padding:16px 20px 18px"><div class="psoft small">' + esc(t(L, 'mkDeinLaden')) + '</div><h1 style="margin:0;font-size:30px;font-weight:900">' + esc(x.name) + ' ' + sq(lv) + '</h1>' +
          '<div class="psoft">' + esc(t(L, 'mkMieteJetztDanach', { a: money(rentOf(r, f)), b: money(x.miete[lv + 1]) })) + '</div>' +
          (s.rabatt ? '<div class="pbanner gold">' + esc(t(L, 'mkRabattAktiv')) + '</div>' : '') + '</div></div>' + goalBox(L, priv) +
          '<div class="pbottom">' + btn(t(L, 'mkAusbauen', { betrag: money(r.ev.cost) }), t(L, 'mkDuHast', { betrag: money(s.cash) }), { type: 'm:build', yes: true }, 'gold') +
          btn(t(L, 'mkNichtAusbauen'), '', { type: 'm:build', yes: false }, 'ghost') + '</div>',
      };
    }
    if (sub === 'pick') {
      const cand = shops().filter((x) => r.own[x] && r.own[x] !== r.pid);
      const list = cand.map((f) => '<button type="button" class="mk-sp" data-act=\'' + esc(JSON.stringify({ type: 'm:pick', f: f })) + '\'><span class="mk-stripe" style="background:' + gcol(f) + '"></span><span class="grow">' + esc(fd(f).name) +
        ' <span class="muted small">' + esc(pn(game, r.own[f])) + '</span></span><span class="small" style="color:#FF7A82">' + esc(t(L, 'mkMieteKurz', { betrag: money(rentOf(r, f)) })) + '</span></button>').join('');
      return { main: head('', timerPill('main')) + forWho + card('<h1 class="ph2">' + esc(t(L, 'mkPickPhone')) + '</h1>') + '<div class="vs" style="--g:8px">' + list + '</div>' };
    }
  }

  // Zuschauen
  let msg = t(L, 'mkDran', { name: actName });
  if (sub === 'card' && r.card) { const k = cardById(r.card.id); msg = t(L, 'mkZiehtKarte', { name: actName }) + (k ? ': ' + k[L].titel : ''); }
  else if (sub === 'show' && r.ev && r.ev.res) msg = tx(L, r.ev.res);
  const mineRow = sub === 'card' && r.card ? r.card.rows.filter((x) => x.pid === me.id)[0] : null;
  const extra = mineRow ? card('<div class="pbig num ' + (mineRow.d > 0 ? 'gold' : 'red') + '">' + (mineRow.d > 0 ? '+' : '−') + '₺' + fmt(Math.abs(mineRow.d)) + '</div>', 'center') : '';
  return { main: head() + extra + waitingView(game, me, priv, L, msg) };
}
