// Runde: Kelime Oyunu – Begriff anhand einer Umschreibung erraten. Es spielt immer einer allein.
import { byId, active, shuffle, upper, fmt, esc, tStart, tStop, tResume, tClear, tDone, tLeft } from '../util.js';
import { t, uiLang } from '../i18n.js';
import { tiles, clockPill, langTag, bigCard, CHECK_SVG } from '../tv/ui.js';
import { top, timerPill, btn, miniTiles, card, note } from '../phone/ui.js';

const ANSWER_MS = 10000;
const VOTE_MS = 25000;
const RESULT_MS = 3500;
const TURNEND_MS = 5000;

function diffOk(pd) {
  if (pd === 1) return [1];
  if (pd === 3) return [2, 3];
  return [1, 2];
}

function drawWords(game, E, p) {
  const r = game.round;
  const words = [];
  let useTr = p.lang === 'tr' ? true : p.lang === 'de' ? false : Math.random() < 0.5;
  const ok = diffOk(p.diff || 2);
  r.cfg.lens.forEach((len) => {
    const lang = useTr ? 'tr' : 'de';
    const file = 'kelime_' + lang;
    const loc = lang === 'tr' ? 'tr-TR' : 'de-DE';
    const lenOf = (w) => [...w.antwort.toLocaleUpperCase(loc)].length;
    const w = E.ctx.content.draw(file, (x) => lenOf(x) === len, (x) => ok.indexOf(x.schwierigkeit) >= 0);
    if (w) {
      words.push({ id: w.id, a: [...upper(w.antwort, lang)], lang: lang, desc: w.umschreibung, len: len });
    }
    if (p.lang === 'mix') useTr = !useTr;
  });
  return words;
}

function startTurn(game, E, i) {
  const r = game.round;
  // Spieler überspringen, die nicht mehr da sind
  while (i < r.order.length && !byId(game.players, r.order[i])) i++;
  if (i >= r.order.length) { E.endRound(); return; }
  const p = byId(game.players, r.order[i]);
  r.turn = i;
  r._words = drawWords(game, E, p);
  if (!r._words.length) { startTurn(game, E, i + 1); return; }
  r.cur = {
    pid: p.id, n: r._words.length, idx: 0, lens: r._words.map((w) => w.len),
    sub: 'ready', earned: 0, revealed: {}, value: 0, votes: {}, voters: [], answer: null, result: null,
  };
  game.timers = {};
  game.timers.main = { endsAt: null, left: r.cfg.kelimeMs, total: r.cfg.kelimeMs };
  E.ctx.sound('whoosh');
}

function loadWord(game, idx) {
  const c = game.round.cur;
  const w = game.round._words[idx];
  c.idx = idx;
  c.len = w.len;
  c.lang = w.lang;
  c.desc = w.desc;
  c.revealed = {};
  c.value = w.len * 100;
  c.votes = {};
  c.voters = [];
  c.answer = null;
  c.result = null;
}

function toVote(game, E) {
  const c = game.round.cur;
  tClear(game, 'cd');
  c.sub = 'vote';
  c.answer = game.round._words[c.idx].a.join('');
  c.voters = active(game).filter((p) => p.id !== c.pid && p.online).map((p) => p.id);
  if (!c.voters.length) { resolve(game, E); return; }
  tStart(game, 'vote', VOTE_MS);
  E.ctx.sound('drum');
}

function resolve(game, E) {
  const r = game.round;
  const c = r.cur;
  tClear(game, 'vote');
  let yes = 0, no = 0;
  Object.keys(c.votes).forEach((k) => { if (c.votes[k]) yes++; else no++; });
  const ok = yes >= no; // Gleichstand zählt als richtig
  const delta = ok ? c.value : (r.cfg.anfaenger ? 0 : -c.value);
  const p = byId(game.players, c.pid);
  if (p) p.score += delta;
  c.earned += delta;
  c.answer = r._words[c.idx].a.join('');
  c.result = { ok: ok, delta: delta, yes: yes, no: no };
  c.sub = 'result';
  tStart(game, 'res', RESULT_MS);
  E.ctx.sound(ok ? 'ding' : 'buzz');
}

function endTurn(game, E, timeup) {
  const c = game.round.cur;
  tStop(game, 'main');
  tClear(game, 'cd'); tClear(game, 'vote'); tClear(game, 'res');
  if (timeup) { c.answer = game.round._words[c.idx].a.join(''); E.ctx.sound('buzz'); }
  c.sub = 'turnEnd';
  c.timeup = !!timeup;
  tStart(game, 'end', TURNEND_MS);
}

export default {
  id: 'kelime',
  title: { de: 'Kelime Oyunu', tr: 'Kelime Oyunu' },

  setup(game, cfg, E) {
    const r = game.round;
    r.cfg = { lens: cfg.lens, kelimeMs: cfg.kelimeMs, anfaenger: cfg.anfaenger };
    const ps = active(game).map((p) => p.id);
    const rot = (cfg.nth - 1) % Math.max(1, ps.length);
    r.order = ps.slice(rot).concat(ps.slice(0, rot));
    startTurn(game, E, 0);
  },

  activePid(game) {
    const c = game.round && game.round.cur;
    return c && ['ready', 'guess', 'answer'].indexOf(c.sub) >= 0 ? c.pid : null;
  },

  onAction(game, pid, a, E) {
    const r = game.round;
    const c = r.cur;
    if (!c) return;
    if (pid === c.pid) {
      if (a.type === 'k:start' && c.sub === 'ready') {
        loadWord(game, 0);
        c.sub = 'guess';
        tResume(game, 'main');
        E.ctx.sound('start');
      } else if (a.type === 'k:harf' && c.sub === 'guess') {
        const hidden = [];
        for (let i = 0; i < c.len; i++) if (!c.revealed[i]) hidden.push(i);
        if (hidden.length > 1) {
          const i = shuffle(hidden)[0];
          c.revealed[i] = r._words[c.idx].a[i];
          c.value -= 100;
          E.ctx.sound('pop');
        }
      } else if (a.type === 'k:cevap' && c.sub === 'guess') {
        tStop(game, 'main');
        c.sub = 'answer';
        tStart(game, 'cd', ANSWER_MS);
        E.ctx.sound('start');
      } else if (a.type === 'k:said' && c.sub === 'answer') {
        toVote(game, E);
      }
    }
    if (a.type === 'k:vote' && c.sub === 'vote' && c.voters.indexOf(pid) >= 0 && c.votes[pid] === undefined) {
      c.votes[pid] = !!a.ok;
      if (Object.keys(c.votes).length >= c.voters.length) resolve(game, E);
    }
  },

  onTick(game, now, E) {
    const c = game.round.cur;
    if (!c) return;
    if (c.sub === 'guess' && tDone(game, 'main')) endTurn(game, E, true);
    else if (c.sub === 'answer' && tDone(game, 'cd')) toVote(game, E);
    else if (c.sub === 'vote' && tDone(game, 'vote')) resolve(game, E);
    else if (c.sub === 'result' && tDone(game, 'res')) {
      tClear(game, 'res');
      if (c.idx + 1 < c.n && tLeft(game.timers, 'main', now) > 0) {
        loadWord(game, c.idx + 1);
        c.sub = 'guess';
        tResume(game, 'main');
      } else {
        endTurn(game, E, false);
      }
    } else if (c.sub === 'turnEnd' && tDone(game, 'end')) {
      tClear(game, 'end');
      startTurn(game, E, game.round.turn + 1);
    }
    // Uhr während der Abstimmung/Antwort ist gestoppt, läuft nur bei "guess"
  },

  onRemove(game, pid, E) {
    const r = game.round;
    const c = r.cur;
    r.order = r.order.filter((x) => x !== pid || (c && c.pid === pid));
    if (!c) return;
    if (c.pid === pid) { startTurn(game, E, r.turn + 1); return; }
    if (c.sub === 'vote') {
      c.voters = c.voters.filter((x) => x !== pid);
      delete c.votes[pid];
      if (Object.keys(c.votes).length >= c.voters.length) resolve(game, E);
    }
  },

  // ---------------- Fernseher ----------------
  tv(game, L) {
    const r = game.round;
    const c = r.cur;
    if (!c) return { body: '' };
    const p = byId(game.players, c.pid) || { name: '?' };
    const out = { chip: { p: p, text: t(L, 'kelimeDran', { name: p.name }) }, right: clockPill('main'), hi: c.pid };

    // Leiste mit Buchstabenzahlen
    let bar = '<div class="hs lenbar" style="--g:10px"><span class="muted" style="font-size:15px;margin-right:6px;white-space:nowrap">' +
      t(L, 'wortNvonM', { n: Math.min(c.idx + 1, c.n), m: c.n }) + '</span>';
    c.lens.forEach((len, i) => {
      const done = i < c.idx || (i === c.idx && (c.sub === 'result' || c.sub === 'turnEnd') && !c.timeup);
      const cur = i === c.idx && !done && c.sub !== 'ready';
      bar += '<span class="lb' + (done ? ' done' : cur ? ' cur' : '') + '">' + len + (done ? ' ' + CHECK_SVG('#1A1300', 16) : '') + '</span>';
    });
    bar += '<span class="muted" style="margin-left:auto;font-size:15px;white-space:nowrap">' + t(L, 'buchstabenProWort') + '</span></div>';

    if (c.sub === 'ready') {
      out.body = bar + '<div class="fill center">' +
        bigCard(esc(t(L, 'kelimeReady', { name: p.name })), esc(t(L, 'kelimeReadySub', { name: p.name })),
          '<div class="warn-pill">' + t(L, 'nichtVorsagen') + '</div>') + '</div>';
      return out;
    }

    if (c.sub === 'turnEnd') {
      const sum = '<div class="num" style="font-size:72px;font-weight:900;color:' + (c.earned >= 0 ? '#FFC233' : '#E8323C') + '">' +
        (c.earned > 0 ? '+' : '') + fmt(c.earned) + '</div>';
      let extra = sum;
      if (c.timeup && c.answer) {
        extra = '<div class="muted" style="font-size:18px">' + t(L, 'loesung') + '</div>' + tiles(c.len, c.answer.split(''), { size: 72 }) +
          '<div class="soft" style="font-size:20px">' + t(L, 'restNull') + '</div>' + sum;
      }
      out.body = bar + '<div class="fill center">' + bigCard(esc(c.timeup ? t(L, 'zeitUm') : t(L, 'zugEnde')),
        esc(t(L, 'zugPunkte', { name: p.name })), extra) + '</div>';
      return out;
    }

    const showAll = c.sub === 'vote' || c.sub === 'result';
    const rev = showAll && c.answer ? c.answer.split('') : c.revealed;
    const descCard = '<div class="card vs" style="--g:10px;padding:24px 32px">' +
      '<div class="hs" style="--g:10px">' + langTag(c.lang, L, c.lang === 'tr') + '<span class="tag">' + t(L, 'nHarf', { n: c.len }) + '</span></div>' +
      '<p class="desc" lang="' + c.lang + '">' + esc(c.desc) + '</p></div>';

    let bottom = '';
    if (c.sub === 'guess') {
      bottom = '<div class="hs center" style="--g:14px;align-items:baseline"><span class="gold num" style="font-size:30px;font-weight:900">' +
        fmt(c.value) + ' ' + t(L, 'punkte') + '</span><span class="muted" style="font-size:18px">' + t(L, 'wertWort') + '</span></div>';
    } else if (c.sub === 'answer') {
      bottom = '<div class="hs center" style="--g:16px"><span class="pill-red big hs" style="--g:12px"><span>' + esc(t(L, 'antwortJetzt', { name: p.name })) +
        '</span><span class="num" data-timer="cd" data-fmt="s">10</span></span></div>';
    } else if (c.sub === 'vote') {
      const n = Object.keys(c.votes).length;
      bottom = '<div class="vs center" style="--g:6px"><div class="soft" style="font-size:22px">' + t(L, 'abstimmen') + '</div>' +
        '<div class="muted" style="font-size:18px">' + t(L, 'stimmen', { n: n, m: c.voters.length }) + ' · <span class="num" data-timer="vote" data-fmt="s"></span></div></div>';
    } else if (c.sub === 'result') {
      const ok = c.result && c.result.ok;
      bottom = '<div class="hs center" style="--g:18px"><span class="result ' + (ok ? 'ok' : 'bad') + '">' + t(L, ok ? 'richtig' : 'falsch') + '</span>' +
        '<span class="num" style="font-size:40px;font-weight:900;color:' + (ok ? '#FFC233' : '#E8323C') + '">' + (c.result.delta > 0 ? '+' : '') + fmt(c.result.delta) + '</span></div>';
    }
    out.body = bar + descCard + '<div style="margin-top:4px">' + tiles(c.len, rev) + '</div>' + bottom;
    return out;
  },

  // ---------------- Handy ----------------
  phone(game, me, priv, ctx) {
    const L = ctx.lang;
    const r = game.round;
    const c = r.cur;
    const title = t(L, 'r_kelime');
    if (!c) return { main: top(me, title) };
    const p = byId(game.players, c.pid) || { name: '?' };
    const isMe = c.pid === me.id || ctx.actAs === c.pid;
    const forWho = ctx.actAs === c.pid && c.pid !== me.id ? '<div class="pbanner">' + esc(t(L, 'hostFuer', { name: p.name })) + '</div>' : '';
    const head = top(me, title, c.sub === 'guess' || c.sub === 'answer' || c.sub === 'ready' ? timerPill('main') : '');

    if (c.sub === 'turnEnd') {
      return { main: head + card('<h1 class="ph1">' + esc(c.timeup ? t(L, 'zeitUm') : t(L, 'zugEnde')) + '</h1>' +
        '<div class="psoft">' + esc(t(L, 'zugPunkte', { name: p.name })) + '</div>' +
        '<div class="pbig num ' + (c.earned >= 0 ? 'gold' : 'red') + '">' + (c.earned > 0 ? '+' : '') + fmt(c.earned) + '</div>') };
    }

    if (isMe) {
      if (c.sub === 'ready') {
        return { main: head + forWho + card('<h1 class="ph1">' + t(L, 'sirada') + '</h1><div class="psoft">' +
          t(L, 'wortInfo', { n: 1, m: c.n, l: c.lens[0] }) + '</div>') +
          note(esc(t(L, 'frageAufTV'))) + '<div class="pbottom">' + btn(t(L, 'losBtn'), '', { type: 'k:start' }, 'gold') + '</div>' };
      }
      if (c.sub === 'guess') {
        let hidden = 0;
        for (let i = 0; i < c.len; i++) if (!c.revealed[i]) hidden++;
        const others = active(game).filter((x) => x.id !== c.pid).map((x) => x.name);
        return { main: head + forWho + card('<h1 class="ph1">' + t(L, 'sirada') + '</h1>' +
          '<div class="psoft">' + t(L, 'wortInfo', { n: c.idx + 1, m: c.n, l: c.len }) + '</div>' +
          miniTiles(c.len, c.revealed) +
          '<div class="hs" style="--g:8px;align-items:baseline"><span class="gold num" style="font-size:28px;font-weight:900">' + fmt(c.value) +
          '</span><span class="muted">' + t(L, 'punkteWort') + '</span></div>') +
          note(esc(t(L, 'frageAufTV'))) +
          '<div class="pbottom">' + btn(t(L, 'harfAl'), t(L, 'minus100'), { type: 'k:harf' }, 'gold', hidden <= 1) +
          btn(t(L, 'cevap'), t(L, 'cevapSub'), { type: 'k:cevap' }, 'red') +
          (others.length ? '<p class="pnote center small">' + esc(t(L, 'bestaetigen', { names: others.join(', ') })) + '</p>' : '') + '</div>' };
      }
      if (c.sub === 'answer') {
        return { main: head + forWho + card('<h1 class="ph1">' + t(L, 'sagLaut') + '</h1>' +
          '<div class="pbig num red" data-timer="cd" data-fmt="s">10</div>', 'center') +
          '<div class="pbottom">' + btn(t(L, 'gesagt'), '', { type: 'k:said' }, 'gold') + '</div>' };
      }
      if (c.sub === 'vote') {
        return { main: head + card('<div class="psoft">' + t(L, 'loesung') + '</div>' + miniTiles(c.len, c.answer ? c.answer.split('') : {}) +
          '<div class="psoft">' + t(L, 'warteStimmen') + '</div>') };
      }
      if (c.sub === 'result') {
        const ok = c.result && c.result.ok;
        return { main: head + card('<h1 class="ph1 ' + (ok ? 'gold' : 'red') + '">' + t(L, ok ? 'richtig' : 'falsch') + '</h1>' +
          '<div class="pbig num ' + (ok ? 'gold' : 'red') + '">' + (c.result.delta > 0 ? '+' : '') + fmt(c.result.delta) + '</div>', 'center') };
      }
    }

    // Andere Spieler
    if (c.sub === 'vote' && c.voters.indexOf(me.id) >= 0) {
      const voted = c.votes[me.id] !== undefined;
      return { main: head + card('<div class="psoft">' + esc(t(L, 'hatGesagt', { name: p.name })) + '</div>' +
        '<div class="psoft small">' + t(L, 'loesung') + '</div>' + miniTiles(c.len, c.answer ? c.answer.split('') : {})) +
        (voted ? note(t(L, 'abgestimmt'))
          : '<div class="pbottom">' + btn(t(L, 'btnRichtig'), '', { type: 'k:vote', ok: true }, 'gold') +
            btn(t(L, 'btnFalsch'), '', { type: 'k:vote', ok: false }, 'red') + '</div>') };
    }
    if (c.sub === 'result') {
      const ok = c.result && c.result.ok;
      return { main: head + card('<div class="psoft">' + esc(p.name) + '</div><h1 class="ph1 ' + (ok ? 'gold' : 'red') + '">' + t(L, ok ? 'richtig' : 'falsch') + '</h1>' +
        '<div class="pbig num ' + (ok ? 'gold' : 'red') + '">' + (c.result.delta > 0 ? '+' : '') + fmt(c.result.delta) + '</div>', 'center') };
    }
    return { main: head + card('<h1 class="ph1">' + t(L, 'zuschauen') + '</h1>' +
      '<div class="psoft">' + esc(t(L, 'zuschauenSub', { name: p.name })) + '</div>' +
      (c.len && c.sub !== 'ready' ? miniTiles(c.len, c.revealed) : '')) };
  },
};
