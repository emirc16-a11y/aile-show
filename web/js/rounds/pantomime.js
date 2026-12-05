// Runde: Sessiz Sinema (Pantomime). Einer spielt einen Alltagsbegriff vor, die anderen raten laut.
import { byId, active, shuffle, esc, fmt, avatar, tStart, tClear, tDone, color } from '../util.js';
import { t } from '../i18n.js';
import { bigCard } from '../tv/ui.js';
import { top, timerPill, btn, card, note } from '../phone/ui.js';

const PLAY_MS = 60000;
const RESULT_MS = 4500;
const KATS = ['taetigkeit', 'tier', 'beruf', 'sport', 'gegenstand'];
const POINTS = 300;

const KAT_ICON = {
  taetigkeit: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1 1.3 2.2 2 3.5 2s2.5-.7 3.5-2M9 9.5h.01M15 9.5h.01"/>',
  tier: '<path d="M8 8.5a1.6 1.9 0 1 0 0-.1zM16 8.5a1.6 1.9 0 1 0 0-.1zM4.5 13a1.5 1.8 0 1 0 0-.1zM19.5 13a1.5 1.8 0 1 0 0-.1zM12 13c-2.5 0-4.5 2.6-4.5 4.6 0 1.6 1.5 2.4 4.5 2.4s4.5-.8 4.5-2.4C16.5 15.6 14.5 13 12 13z"/>',
  beruf: '<rect x="3" y="7.5" width="18" height="12" rx="2"/><path d="M9 7.5V5.5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5.5v2M3 12.5h18"/>',
  sport: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5l3.8 2.8-1.5 4.5H9.7L8.2 10.3zM12 3v4.5M20.6 9.2l-4.8 1.1M17.3 19.5l-3-4.7M6.7 19.5l3-4.7M3.4 9.2l4.8 1.1"/>',
  gegenstand: '<path d="M4 8l8-4.5L20 8v8.5L12 21l-8-4.5z"/><path d="M4 8l8 4.5L20 8M12 12.5V21"/>',
};
function katIcon(k, c, w) {
  return '<svg aria-hidden="true" width="' + w + '" height="' + w + '" viewBox="0 0 24 24" fill="none" stroke="' + c + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (KAT_ICON[k] || KAT_ICON.gegenstand) + '</svg>';
}

function diffOk(pd) { return pd === 1 ? [1, 2] : pd === 3 ? [2, 3] : [1, 2, 3]; }

function drawTerm(game, E, kat, actor) {
  const ok = diffOk((actor && actor.diff) || 2);
  return E.ctx.content.draw('pantomime', (x) => x.kategorie === kat, (x) => ok.indexOf(x.schwierigkeit) >= 0);
}

function guessersOf(game, actorId) {
  const r = game.round;
  const ps = active(game).filter((p) => p.id !== actorId);
  if (!r.teams) return ps.map((p) => p.id);
  const team = r.teams[actorId];
  return ps.filter((p) => r.teams[p.id] === team).map((p) => p.id);
}

function startTurn(game, E, i) {
  const r = game.round;
  while (i < r.order.length && !byId(game.players, r.order[i])) i++;
  if (i >= r.order.length) { E.endRound(); return; }
  r.turn = i;
  const actor = byId(game.players, r.order[i]);
  const kat = r.kats[i % r.kats.length];
  const term = drawTerm(game, E, kat, actor);
  if (!term) { startTurn(game, E, i + 1); return; }
  r._term = term;
  r.cur = { pid: actor.id, kat: kat, sub: 'ready', skips: 1, guessers: guessersOf(game, actor.id), result: null };
  game.timers = {};
  E.ctx.sound('whoosh');
}

function finish(game, E, guesserId) {
  const r = game.round;
  const c = r.cur;
  tClear(game, 'play');
  const gained = {};
  if (guesserId) {
    if (r.teams) {
      const team = r.teams[c.pid];
      active(game).forEach((p) => { if (r.teams[p.id] === team) { p.score += POINTS; gained[p.id] = POINTS; } });
    } else {
      const a = byId(game.players, c.pid); if (a) { a.score += POINTS; gained[a.id] = POINTS; }
      const g = byId(game.players, guesserId); if (g) { g.score += POINTS; gained[g.id] = POINTS; }
    }
    E.ctx.sound('ding');
  } else {
    E.ctx.sound('buzz');
  }
  c.result = { by: guesserId || null, de: r._term.de, tr: r._term.tr, gained: gained };
  c.sub = 'result';
  tStart(game, 'res', RESULT_MS);
}

export default {
  id: 'pantomime',
  title: { de: 'Sessiz Sinema', tr: 'Sessiz Sinema' },

  setup(game, cfg, E) {
    const r = game.round;
    const ps = active(game).map((p) => p.id);
    r.times = cfg.panto;
    r.order = [];
    for (let k = 0; k < cfg.panto; k++) r.order = r.order.concat(ps);
    r.kats = shuffle(KATS).concat(shuffle(KATS)).concat(shuffle(KATS));
    r.total = r.order.length;
    r.teams = null;
    if (ps.length >= 5) {
      r.teams = {};
      shuffle(ps).forEach((id, i) => { r.teams[id] = i % 2 === 0 ? 1 : 2; });
      // Reihenfolge abwechselnd Team 1 / Team 2
      const t1 = ps.filter((id) => r.teams[id] === 1);
      const t2 = ps.filter((id) => r.teams[id] === 2);
      const alt = [];
      for (let i = 0; i < Math.max(t1.length, t2.length); i++) { if (t1[i]) alt.push(t1[i]); if (t2[i]) alt.push(t2[i]); }
      r.order = [];
      for (let k = 0; k < cfg.panto; k++) r.order = r.order.concat(alt);
      r.total = r.order.length;
    }
    startTurn(game, E, 0);
  },

  activePid(game) {
    const c = game.round && game.round.cur;
    return c && (c.sub === 'ready' || c.sub === 'play') ? c.pid : null;
  },

  swapTeam(game, pid) {
    const r = game.round;
    if (!r.teams || !r.teams[pid]) return;
    r.teams[pid] = r.teams[pid] === 1 ? 2 : 1;
    if (r.cur) r.cur.guessers = guessersOf(game, r.cur.pid);
  },

  onAction(game, pid, a, E) {
    const r = game.round;
    const c = r.cur;
    if (!c || pid !== c.pid) return;
    if (a.type === 'p:start' && c.sub === 'ready') {
      c.sub = 'play';
      tStart(game, 'play', PLAY_MS);
      E.ctx.sound('start');
    } else if (a.type === 'p:got' && c.sub === 'play' && c.guessers.indexOf(a.by) >= 0) {
      finish(game, E, a.by);
    } else if (a.type === 'p:skip' && (c.sub === 'play' || c.sub === 'ready') && c.skips > 0) {
      const term = drawTerm(game, E, c.kat, byId(game.players, c.pid));
      if (term) { r._term = term; c.skips--; E.ctx.sound('pop'); }
    }
  },

  onTick(game, now, E) {
    const c = game.round.cur;
    if (!c) return;
    if (c.sub === 'play' && tDone(game, 'play')) finish(game, E, null);
    else if (c.sub === 'result' && tDone(game, 'res')) { tClear(game, 'res'); startTurn(game, E, game.round.turn + 1); }
  },

  onRemove(game, pid, E) {
    const r = game.round;
    const c = r.cur;
    if (r.teams) delete r.teams[pid];
    if (c && c.pid === pid) { startTurn(game, E, r.turn + 1); return; }
    if (c) c.guessers = c.guessers.filter((x) => x !== pid);
  },

  priv(game, pid) {
    const r = game.round;
    const c = r.cur;
    if (!c || c.pid !== pid || (c.sub !== 'ready' && c.sub !== 'play')) return null;
    return { de: r._term.de, tr: r._term.tr, kat: r._term.kategorie };
  },

  // ---------------- Fernseher ----------------
  tv(game, L) {
    const r = game.round;
    const c = r.cur;
    if (!c) return { body: '' };
    const p = byId(game.players, c.pid) || { name: '?' };
    const out = {
      chip: { p: p, text: t(L, 'spieltVor', { name: p.name }) },
      right: '<span class="muted" style="font-size:18px">' + t(L, 'begriffNvonM', { n: r.turn + 1, m: r.total }) + '</span>',
      hi: c.pid,
    };
    if (c.sub === 'result') {
      const by = c.result.by ? byId(game.players, c.result.by) : null;
      const title = by ? t(L, 'hatErraten', { name: by.name }) : t(L, 'zeitUm');
      const gained = Object.keys(c.result.gained).map((id) => {
        const q = byId(game.players, id);
        return q ? '<span class="hs" style="--g:8px">' + avatar(q, 36) + '<b class="gold num">+' + fmt(c.result.gained[id]) + '</b></span>' : '';
      }).join('');
      out.body = '<div class="fill center">' + bigCard(esc(title),
        '<span style="font-size:44px;font-weight:900;color:#fff">' + esc(c.result.de) + '</span><br><span lang="tr" style="font-size:28px">' + esc(c.result.tr) + '</span>',
        gained ? '<div class="hs center" style="--g:24px;margin-top:8px">' + gained + '</div>' : '') + '</div>';
      return out;
    }

    const guessers = c.guessers.map((id) => byId(game.players, id)).filter(Boolean);
    let gHtml = '';
    guessers.forEach((q) => { gHtml += '<div class="hs" style="--g:14px">' + avatar(q, 48) + '<span style="font-size:24px;font-weight:700">' + esc(q.name) + '</span></div>'; });
    const teamLine = r.teams ? '<div class="tag" style="align-self:flex-start">' + t(L, 'team', { n: r.teams[c.pid] }) + '</div>' : '';

    const left = '<div class="card vs" style="--g:18px;padding:28px">' +
      '<div class="hs" style="--g:14px"><span class="ibox">' + katIcon(c.kat, '#FFC233', 30) + '</span><div><div class="muted" style="font-size:15px">' + t(L, 'kategorie') +
      '</div><div style="font-size:30px;font-weight:800">' + t(L, 'kat_' + c.kat) + '</div></div></div>' +
      '<div class="vs" style="--g:10px"><div class="muted" style="font-size:15px">' + t(L, 'ratenBeide') + '</div><div class="hs" style="--g:10px">' +
      '<span class="tag gold">DEUTSCH</span><span class="tag gold">TÜRKÇE</span></div></div>' +
      '<p class="soft" style="margin:0;font-size:17px;line-height:1.45">' + t(L, 'pantoRegel') + '</p></div>';

    const R = 130, CIRC = 2 * Math.PI * R;
    const ring = '<div class="ring">' +
      '<svg aria-hidden="true" width="380" height="380" viewBox="0 0 300 300" class="ring-svg"><circle cx="150" cy="150" r="' + R + '" fill="none" stroke="#1B2D63" stroke-width="18"/>' +
      '<circle cx="150" cy="150" r="' + R + '" fill="none" stroke="#FFC233" stroke-width="18" stroke-linecap="round" stroke-dasharray="' + CIRC.toFixed(1) + '" stroke-dashoffset="0" data-ring="play" data-circ="' + CIRC.toFixed(1) + '"/></svg>' +
      '<div class="ring-in"><div class="num ring-num" data-timer="play">' + (c.sub === 'ready' ? '1:00' : '') + '</div><div class="muted" style="font-size:18px;margin-top:8px">' +
      (c.sub === 'ready' ? esc(t(L, 'pantoReady', { name: p.name })) : t(L, 'nochRaten')) + '</div></div></div>';

    const right = '<div class="card vs" style="--g:16px;padding:28px">' + teamLine + '<div class="muted" style="font-size:15px">' + t(L, 'esRaten') + '</div>' + gHtml +
      '<div class="soft rule" style="font-size:17px;line-height:1.45">' + (r.teams ? t(L, 'pantoPunkteTeam') : t(L, 'pantoPunkte', { name: esc(p.name) })) + '</div></div>';

    out.body = '<div class="fill pgrid">' + left + ring + right + '</div>';
    return out;
  },

  // ---------------- Handy ----------------
  phone(game, me, priv, ctx) {
    const L = ctx.lang;
    const r = game.round;
    const c = r.cur;
    const title = t(L, 'r_pantomime');
    if (!c) return { main: top(me, title) };
    const p = byId(game.players, c.pid) || { name: '?' };
    const isMe = c.pid === me.id || ctx.actAs === c.pid;

    if (c.sub === 'result') {
      const by = c.result.by ? byId(game.players, c.result.by) : null;
      const mine = c.result.gained[me.id];
      return { main: top(me, title) + card('<h1 class="ph1">' + esc(by ? t(L, 'hatErraten', { name: by.name }) : t(L, 'zeitUm')) + '</h1>' +
        (L === 'tr' ? '<div class="ph2" lang="tr">' + esc(c.result.tr) + '</div><div class="psoft">' + esc(c.result.de) + '</div>'
          : '<div class="ph2">' + esc(c.result.de) + '</div><div class="psoft" lang="tr">' + esc(c.result.tr) + '</div>') +
        (mine ? '<div class="pbig num gold">+' + fmt(mine) + '</div>' : ''), 'center') };
    }

    if (isMe) {
      const forWho = ctx.actAs === c.pid && c.pid !== me.id ? '<div class="pbanner">' + esc(t(L, 'hostFuer', { name: p.name })) + '</div>' : '';
      const termCard = priv ? '<div class="pcard goldcard vs" style="--g:12px"><div class="hs dark2" style="--g:8px;font-size:15px;font-weight:700">' +
        '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#5C4300" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a14 14 0 0 1-3 4.2M6.6 6.6A14 14 0 0 0 2 12c1 2.5 5 7 10 7a9.6 9.6 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>' +
        esc(t(L, 'nurDu')) + '</div><div style="font-size:16px;font-weight:700">' + t(L, 'kat_' + priv.kat) + '</div>' +
        (p.lang === 'tr'
          ? '<h1 class="term" lang="tr">' + esc(priv.tr) + '</h1><div class="dark2" style="font-size:22px;font-weight:700">' + esc(priv.de) + '</div></div>'
          : '<h1 class="term">' + esc(priv.de) + '</h1><div lang="tr" class="dark2" style="font-size:22px;font-weight:700">' + esc(priv.tr) + '</div></div>') : '';
      const skip = c.skips > 0 ? '<button type="button" class="pbtn ghost" data-act=\'' + esc(JSON.stringify({ type: 'p:skip' })) + '\'><span class="pbtn-l small">' + esc(t(L, 'skip')) + '</span></button>' : '';
      if (c.sub === 'ready') {
        return { main: top(me, title + ' · ' + t(L, 'duSpielstVor')) + forWho + termCard + note(esc(t(L, 'pantoStartHint'))) +
          '<div class="pbottom">' + btn(t(L, 'pantoStart'), '', { type: 'p:start' }, 'gold') + skip + '</div>' };
      }
      let gb = '';
      c.guessers.forEach((id) => {
        const q = byId(game.players, id);
        if (!q) return;
        const col = color(q);
        gb += '<button type="button" class="pbtn guess" style="background:' + col.bg + ';color:' + col.fg + '" data-act=\'' + esc(JSON.stringify({ type: 'p:got', by: id })) + '\'>' +
          '<span class="av" style="width:40px;height:40px;font-size:18px;background:' + col.fg + ';color:' + col.bg + '">' + esc(q.name.charAt(0).toLocaleUpperCase('tr-TR')) + '</span>' +
          '<span>' + esc(t(L, 'hatsErraten', { name: q.name })) + '</span></button>';
      });
      return { main: top(me, title + ' · ' + t(L, 'duSpielstVor'), timerPill('play')) + forWho + termCard + note(esc(t(L, 'pantoAnleitung'))) +
        '<div class="pbottom">' + gb + skip + '</div>' };
    }

    const guessing = c.guessers.indexOf(me.id) >= 0;
    return { main: top(me, title, c.sub === 'play' ? timerPill('play') : '') + card('<h1 class="ph1">' + (guessing ? t(L, 'rateLaut') : t(L, 'schauTV')) + '</h1>' +
      '<div class="psoft">' + esc(guessing ? t(L, 'rateLautSub', { name: p.name }) : (r.teams ? t(L, 'andereTeam') : t(L, 'zuschauenSub', { name: p.name }))) + '</div>' +
      (r.teams ? '<div class="tag">' + t(L, 'team', { n: r.teams[me.id] || '?' }) + '</div>' : '')) };
  },
};
