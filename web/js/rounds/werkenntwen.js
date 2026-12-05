// Finale: Wer kennt wen? – Doppelte Punkte. Fragen über einen Spieler (den "Star").
import { byId, active, shuffle, esc, fmt, avatar, fillName, tStart, tClear, tDone } from '../util.js';
import { t, uiLang } from '../i18n.js';
import { CHECK_SVG } from '../tv/ui.js';
import { CROSS_SVG } from '../util.js';
import { top, btn, card, note, x2Pill, timerPill } from '../phone/ui.js';

const WRITE_MS = 60000;
const REVEAL_STEP = 2200;
const RESULT_MS = 5000;
const POINTS = 800; // 400, im Finale verdoppelt
const MAXLEN = 60;

function startQ(game, E, i) {
  const r = game.round;
  while (i < r.qs.length && !byId(game.players, r.qs[i].star)) i++;
  if (i >= r.qs.length) { E.endRound(); return; }
  r.qi = i;
  const q = r.qs[i];
  r._answers = {};
  r.cur = { star: q.star, de: q.de, tr: q.tr, sub: 'write', done: {}, tips: [], starAnswer: null, revealIdx: 0, judg: {}, gained: {} };
  game.timers = {};
  tStart(game, 'write', WRITE_MS);
  E.ctx.sound('whoosh');
}

function writers(game) { return active(game).filter((p) => p.online).map((p) => p.id); }

function checkAllDone(game, E) {
  const c = game.round.cur;
  const need = writers(game);
  if (need.length && need.every((id) => c.done[id])) toReveal(game, E);
}

function toReveal(game, E) {
  const r = game.round;
  const c = r.cur;
  tClear(game, 'write');
  c.sub = 'reveal';
  c.starAnswer = r._answers[c.star] || '';
  c.tips = shuffle(active(game).filter((p) => p.id !== c.star).map((p) => ({ pid: p.id, text: r._answers[p.id] || '' })));
  // Leere Tipps zählen automatisch als "passt nicht"
  c.tips.forEach((tp) => { if (!tp.text) c.judg[tp.pid] = false; });
  c.revealIdx = 0;
  tStart(game, 'rv', 1600);
  E.ctx.sound('drum');
}

function maybeFinish(game, E) {
  const c = game.round.cur;
  if (c.sub !== 'reveal' || c.revealIdx < c.tips.length) return;
  if (!c.tips.every((tp) => c.judg[tp.pid] !== undefined)) return;
  c.tips.forEach((tp) => {
    if (c.judg[tp.pid]) {
      const p = byId(game.players, tp.pid);
      if (p) { p.score += POINTS; c.gained[p.id] = POINTS; }
    }
  });
  c.sub = 'result';
  tClear(game, 'rv');
  tStart(game, 'res', RESULT_MS);
  E.ctx.sound(Object.keys(c.gained).length ? 'ding' : 'buzz');
}

export default {
  id: 'werkenntwen',
  title: { de: 'Wer kennt wen?', tr: 'Kim kimi tanıyor?' },

  setup(game, cfg, E) {
    const r = game.round;
    const ps = active(game);
    r.qs = [];
    for (let k = 0; k < cfg.fragen; k++) {
      ps.forEach((p) => {
        const f = E.ctx.content.draw('fragen', () => true);
        if (f) r.qs.push({ star: p.id, de: f.de, tr: f.tr });
      });
    }
    r.total = r.qs.length;
    startQ(game, E, 0);
  },

  activePid(game) {
    const c = game.round && game.round.cur;
    return c && c.sub === 'reveal' ? c.star : null;
  },

  onPeers(game, E) {
    const c = game.round && game.round.cur;
    if (c && c.sub === 'write') checkAllDone(game, E);
  },

  onAction(game, pid, a, E) {
    const r = game.round;
    const c = r.cur;
    if (!c) return;
    if (a.type === 'f:submit' && c.sub === 'write') {
      const text = String(a.text || '').trim().slice(0, MAXLEN);
      if (!text) return;
      r._answers[pid] = text;
      c.done[pid] = true;
      E.ctx.sound('pop');
      checkAllDone(game, E);
    } else if (a.type === 'f:edit' && c.sub === 'write') {
      delete c.done[pid];
    } else if (a.type === 'f:judge' && c.sub === 'reveal' && pid === c.star) {
      const idx = c.tips.map((x) => x.pid).indexOf(a.pid);
      if (idx >= 0 && idx < c.revealIdx && c.tips[idx].text) {
        c.judg[a.pid] = !!a.ok;
        E.ctx.sound(a.ok ? 'ding' : 'buzz');
        maybeFinish(game, E);
      }
    }
  },

  onTick(game, now, E) {
    const c = game.round.cur;
    if (!c) return;
    if (c.sub === 'write' && tDone(game, 'write')) toReveal(game, E);
    else if (c.sub === 'reveal' && c.revealIdx < c.tips.length && tDone(game, 'rv')) {
      c.revealIdx++;
      E.ctx.sound('pop');
      if (c.revealIdx < c.tips.length) tStart(game, 'rv', REVEAL_STEP); else tClear(game, 'rv');
      maybeFinish(game, E);
    } else if (c.sub === 'result' && tDone(game, 'res')) {
      tClear(game, 'res');
      startQ(game, E, game.round.qi + 1);
    }
  },

  onRemove(game, pid, E) {
    const r = game.round;
    const c = r.cur;
    if (!c) return;
    if (c.star === pid) { startQ(game, E, r.qi + 1); return; }
    c.tips = c.tips.filter((x) => x.pid !== pid);
    if (c.revealIdx > c.tips.length) c.revealIdx = c.tips.length;
    if (c.sub === 'write') checkAllDone(game, E); else maybeFinish(game, E);
  },

  priv(game, pid) {
    const r = game.round;
    const c = r.cur;
    if (!c || c.sub !== 'write') return null;
    return r._answers[pid] ? { mine: r._answers[pid] } : null;
  },

  // ---------------- Fernseher ----------------
  tv(game, L) {
    const r = game.round;
    const c = r.cur;
    if (!c) return { body: '' };
    const star = byId(game.players, c.star) || { name: '?' };
    const other = L === 'tr' ? 'de' : 'tr';
    const out = {
      chip: { p: star, text: t(L, 'frageUeber', { name: star.name }) },
      right: '<div class="hs" style="--g:14px"><span class="muted" style="font-size:18px">' + t(L, 'frageNvonM', { n: r.qi + 1, m: r.total }) +
        '</span><span class="gold-pill">' + t(L, 'x2') + '</span></div>',
      hi: c.star,
    };
    const many = c.tips.length > 4;
    const q = '<div class="vs center" style="--g:4px"><h2 class="question' + (many ? ' sm' : '') + '">' + esc(fillName(c[L], star, L)) + '</h2>' +
      '<div class="soft" lang="' + other + '" style="font-size:' + (many ? 18 : 22) + 'px;text-align:center">' + esc(fillName(c[other], star, other)) + '</div></div>';

    if (c.sub === 'write') {
      const ws = active(game);
      let dots = '';
      ws.forEach((p) => { dots += '<span class="vs center" style="--g:6px">' + avatar(p, 56, { dim: !c.done[p.id] }) +
        '<span style="font-size:15px;color:' + (c.done[p.id] ? '#FFC233' : '#A9B6DD') + '">' + (c.done[p.id] ? CHECK_SVG('#FFC233', 18) : '…') + '</span></span>'; });
      const n = ws.filter((p) => c.done[p.id]).length;
      out.right = '<div class="hs" style="--g:14px"><span class="gold-pill">' + t(L, 'x2') + '</span><div class="pill-red hs" style="--g:10px"><span class="num" data-timer="write">1:00</span></div></div>';
      out.body = q + '<div class="fill center vs" style="--g:22px"><div class="soft" style="font-size:26px">' + t(L, 'alleTippen') + '</div>' +
        '<div class="hs center" style="--g:22px">' + dots + '</div><div class="muted" style="font-size:20px">' + t(L, 'fertigN', { n: n, m: ws.length }) + '</div></div>';
      return out;
    }

    const gold = '<div class="goldcard vs center" style="--g:6px;padding:' + (many ? '14px 28px' : '22px 32px') + '">' +
      '<span style="font-size:16px;font-weight:700;color:#5C4300">' + esc(t(L, 'echteAntwort', { name: star.name })) + '</span>' +
      '<span class="gold-answer' + (many ? ' sm' : '') + '">' + (c.starAnswer ? '„' + esc(c.starAnswer) + '“' : esc(t(L, 'keineAntwort'))) + '</span></div>';

    const cols = c.tips.length > 6 ? 3 : 2;
    let tips = '<div class="tips" style="grid-template-columns:repeat(' + cols + ',minmax(0,1fr))">';
    c.tips.forEach((tp, i) => {
      const p = byId(game.players, tp.pid);
      if (!p) return;
      const shown = i < c.revealIdx;
      const j = c.judg[tp.pid];
      let mark = '<span class="mark wait"></span>';
      if (shown && j === true) mark = '<span class="vs center" style="--g:4px"><span class="mark ok">' + CHECK_SVG('#1A1300', 26) + '</span><span class="gold num" style="font-size:16px;font-weight:900">+' + fmt(POINTS) + '</span></span>';
      else if (shown && j === false) mark = '<span class="vs center" style="--g:4px"><span class="mark bad">' + CROSS_SVG('#FFFFFF', 26) + '</span><span class="muted num" style="font-size:15px">0</span></span>';
      tips += '<div class="tipcard' + (many ? ' sm' : '') + '"' + (shown && j === true ? ' style="box-shadow:inset 0 0 0 2px #FFC233"' : '') + '>' + avatar(p, many ? 36 : 44) +
        '<div style="min-width:0"><div class="muted" style="font-size:' + (many ? 13 : 15) + 'px">' + esc(t(L, 'hatGetippt', { name: p.name })) + '</div>' +
        '<div class="tiptext">' + (shown ? (tp.text ? '„' + esc(tp.text) + '“' : esc(t(L, 'keinTipp'))) : '• • •') + '</div></div>' + mark + '</div>';
    });
    tips += '</div>';
    out.body = q + gold + tips + '<p class="muted center" style="margin:0;font-size:16px">' + esc(t(L, 'starEntscheidet', { name: star.name })) + '</p>';
    return out;
  },

  // ---------------- Handy ----------------
  phone(game, me, priv, ctx) {
    const L = ctx.lang;
    const r = game.round;
    const c = r.cur;
    const title = t(L, 'r_werkenntwen_short');
    if (!c) return { main: top(me, title) };
    const star = byId(game.players, c.star) || { name: '?' };
    const isStar = c.star === me.id;
    const judgeAs = isStar || ctx.actAs === c.star;
    const qLang = me.lang === 'tr' ? 'tr' : 'de';
    const qText = fillName(c[qLang], star, qLang) + (me.lang === 'mix' ? '<div class="psoft small" lang="tr">' + esc(fillName(c.tr, star, 'tr')) + '</div>' : '');
    const qCard = card('<span class="pchip hs" style="--g:8px">' + avatar(star, 26) + esc(t(L, 'frageUeber', { name: star.name })) + '</span>' +
      '<h1 class="ph2">' + (me.lang === 'mix' ? esc(fillName(c.de, star, 'de')) + '</h1>' + '<div class="psoft small" lang="tr">' + esc(fillName(c.tr, star, 'tr')) + '</div>' : esc(fillName(c[qLang], star, qLang)) + '</h1>'));

    if (c.sub === 'write') {
      const head = top(me, t(L, 'r_werkenntwen_short'), timerPill('write') + x2Pill());
      // Wer ist fertig?
      let list = '';
      active(game).forEach((p) => {
        list += '<div class="hs" style="--g:12px">' + avatar(p, 32) + '<span class="grow" style="font-size:17px;font-weight:700">' + esc(p.name) + '</span>' +
          (c.done[p.id] ? '<span class="gold hs" style="--g:6px;font-size:15px">' + CHECK_SVG('#FFC233', 18) + (p.id === c.star ? t(L, 'echteDrin') : t(L, 'fertig')) + '</span>'
            : '<span class="muted" style="font-size:15px">' + t(L, 'tipptNoch') + '</span>') + '</div>';
      });
      const listCard = '<div class="pcard vs pfoot" style="--g:12px"><div class="muted" style="font-size:14px">' + t(L, 'werFertig') + '</div>' + list + '</div>';
      if (c.done[me.id]) {
        return {
          main: head + (isStar ? card('<div class="ph2">' + t(L, 'duBistStar') + '</div>') : '') + qCard +
            card('<div class="psoft small">' + esc(isStar ? t(L, 'deineAntwort') : t(L, 'deinTipp')) + '</div><div class="ph2">„' + esc(priv && priv.mine ? priv.mine : '') + '“</div><div class="psoft">' + t(L, 'gesendet') + '</div>') +
            '<button type="button" class="pbtn ghost" data-act=\'' + esc(JSON.stringify({ type: 'f:edit' })) + '\'><span class="pbtn-l small">' + t(L, 'aendern') + '</span></button>' +
            '<div data-region="fertig"></div>',
          regions: { fertig: listCard },
        };
      }
      return {
        main: head + (isStar ? '<div class="pbanner gold">' + t(L, 'duBistStar') + '</div>' : '') + qCard +
          '<div class="vs" style="--g:8px"><label for="tipp" class="psoft">' + esc(isStar ? t(L, 'deineAntwort') : t(L, 'deinTipp')) + ' · ' + t(L, 'maxZeichen') + '</label>' +
          '<textarea id="tipp" rows="3" maxlength="60" class="ptext">' + esc(priv && priv.mine ? priv.mine : '') + '</textarea></div>' +
          btn(isStar ? t(L, 'antwortSenden') : t(L, 'tippSenden'), '', { type: 'f:submit', input: 'tipp' }, 'gold') +
          '<div data-region="fertig"></div>',
        regions: { fertig: listCard },
      };
    }

    const head = top(me, t(L, 'r_werkenntwen_short'), x2Pill());
    if (c.sub === 'reveal' && judgeAs) {
      const forWho = ctx.actAs === c.star && !isStar ? '<div class="pbanner">' + esc(t(L, 'hostFuer', { name: star.name })) + '</div>' : '';
      let rows = '';
      c.tips.forEach((tp, i) => {
        const p = byId(game.players, tp.pid);
        if (!p || i >= c.revealIdx) return;
        const j = c.judg[tp.pid];
        rows += '<div class="pcard vs" style="--g:10px"><div class="hs" style="--g:10px">' + avatar(p, 32) + '<b>' + esc(p.name) + '</b></div>' +
          '<div class="ph2">' + (tp.text ? '„' + esc(tp.text) + '“' : esc(t(L, 'keinTipp'))) + '</div>' +
          (tp.text ? '<div class="pduo">' +
            '<button type="button" class="pbtn gold sm' + (j === true ? ' sel' : j === false ? ' unsel' : '') + '" data-act=\'' + esc(JSON.stringify({ type: 'f:judge', pid: tp.pid, ok: true })) + '\'><span class="pbtn-l small">' + t(L, 'passt') + '</span></button>' +
            '<button type="button" class="pbtn red sm' + (j === false ? ' sel' : j === true ? ' unsel' : '') + '" data-act=\'' + esc(JSON.stringify({ type: 'f:judge', pid: tp.pid, ok: false })) + '\'><span class="pbtn-l small">' + t(L, 'passtNicht') + '</span></button></div>' : '') + '</div>';
      });
      return { main: head + forWho + card('<div class="psoft small">' + esc(t(L, 'echteAntwort', { name: star.name })) + '</div><div class="ph2 gold">„' + esc(c.starAnswer || '–') + '“</div>') +
        note(t(L, 'bewerte')) + rows };
    }
    if (c.sub === 'result' || c.sub === 'reveal') {
      const mine = c.tips.filter((x) => x.pid === me.id)[0];
      const j = c.judg[me.id];
      let verdict = '';
      if (mine && c.sub === 'result') verdict = j ? '<div class="pbig num gold">+' + fmt(POINTS) + '</div>' : '<div class="pbig num muted">0</div>';
      return { main: head + qCard + card(
        (c.sub === 'reveal' ? '<div class="psoft">' + esc(isStar ? t(L, 'aufloesung') : t(L, 'starWertet', { name: star.name })) + '</div>' : '') +
        (mine ? '<div class="psoft small">' + t(L, 'deinTipp') + '</div><div class="ph2">' + (mine.text ? '„' + esc(mine.text) + '“' : esc(t(L, 'keinTipp'))) + '</div>' : '') +
        verdict, 'center') };
    }
    return { main: head + qCard };
  },
};
