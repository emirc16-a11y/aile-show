// Bildschirme des Fernsehers außerhalb der Runden.
import { esc, avatar, fmt, byId, active, CROWN_SVG, CHECK_SVG } from '../util.js';
import { t } from '../i18n.js';
import { header, scorebar } from './ui.js';
import { estimate, estimateGame, LENGTHS, currentRound } from '../state.js';
import { qrSvg } from './qr.js';

function langLabel(L, l) { return t(L, l === 'tr' ? 'langTR' : l === 'de' ? 'langDE' : 'langMIX'); }

function roundInfo(game, L) {
  const plan = LENGTHS[game.length].plan;
  const count = (id) => plan.filter((r) => r === id).length;
  const n = Math.max(active(game).length, 3);
  const total = estimate(game.length, n);
  return { total: total, kel: count('kelime'), pan: count('pantomime') };
}

// ---------- Lobby ----------
export function lobby(game, L, x) {
  const info = roundInfo(game, L);
  const host = byId(game.players, game.hostId);
  const ps = game.players;
  const card = (num, red, title, sub, right, hi) => '<div class="rcard"' + (hi ? ' style="box-shadow:inset 0 0 0 2px #FFC233"' : '') + '>' +
    '<span class="rnum' + (red ? ' red' : '') + '">' + num + '</span><div style="min-width:0"><div class="rtitle">' + title + '</div><div class="rsub">' + sub + '</div></div>' + right + '</div>';
  const twice = (n) => n > 1 ? ' <span class="gold">· ' + n + '×</span>' : '';

  const lens = ['kurz', 'normal', 'lang'].map((k) => '<span class="lc' + (game.length === k ? ' on' : '') + '">' +
    t(L, 'len' + k.charAt(0).toUpperCase() + k.slice(1)) + '</span>').join('');

  const mk = game.game === 'mahalle';
  const n = Math.max(active(game).length, 3);
  const sel = '<span class="tag gold">' + t(L, 'gewaehlt') + '</span>';
  const detail = mk
    ? '<div class="hs lenchips" style="--g:8px"><span class="lc on">' + esc(t(L, 'mkLobbyInfo', { n: 10, geld: '₺1.500' })) + '</span>' +
      '<span class="soft" style="font-size:16px;margin-left:12px">' + t(L, 'minutes', { n: estimateGame(game, n) }) + '</span></div>'
    : '<div class="vs" style="--g:10px"><div class="soft" style="font-size:17px">' + t(L, 'r_kelime') + twice(info.kel) + ' · ' + t(L, 'r_pantomime') + twice(info.pan) + ' · ' + t(L, 'r_werkenntwen_short') + ' <span class="gold">' + t(L, 'x2') + '</span></div>' +
      '<div class="hs lenchips" style="--g:8px"><span class="muted" style="font-size:16px;margin-right:4px">' + t(L, 'spiellaenge') + '</span>' + lens +
      '<span class="soft" style="font-size:16px;margin-left:12px">' + t(L, 'minutes', { n: info.total }) + '</span></div></div>';
  const left = '<div class="vs" style="--g:20px;min-width:0">' +
    '<div class="vs" style="--g:10px"><span class="redpill">' + t(L, 'show') + '</span>' +
    '<h1 class="logo"><span class="gold">AİLE</span> SHOW</h1><div class="bulbs" aria-hidden="true"></div></div>' +
    '<p class="soft" style="margin:0;font-size:22px;line-height:1.35">' + t(L, 'slogan') + '</p>' +
    '<div class="vs" style="--g:10px">' +
    card('1', false, t(L, 'g_quiz'), t(L, 'g_quiz_sub'), mk ? '' : sel, !mk) +
    card('2', false, t(L, 'r_mahalle'), t(L, 'g_mahalle_sub'), mk ? sel : '', mk) +
    '</div>' + detail +
    '<div class="hs" style="--g:12px;margin-top:auto">' +
    '<button class="tvbtn" data-focus data-cmd="new">' + t(L, 'newGame') + '</button>' +
    '<button class="tvbtn" data-focus data-cmd="liga">' + t(L, 'liga') + '</button>' +
    '<button class="tvbtn" data-focus data-cmd="settings">' + t(L, 'settings') + '</button></div>' +
    '<div class="hs" style="--g:12px;font-size:18px;color:#C9D3F2"><span class="live" style="width:12px;height:12px;border-radius:50%;background:#E8323C;flex:0 0 auto"></span><span>' +
    esc(host ? t(L, 'hostStarts', { name: host.name }) : t(L, 'waitHost')) + '</span></div>' +
    '</div>';

  const compact = ps.length > 5;
  let list = '';
  ps.forEach((p) => {
    const hostMark = p.id === game.hostId ? '<span class="hostcrown">' + CROWN_SVG + '</span>' : '';
    if (compact) {
      list += '<div class="prow c">' + avatar(p, 32, { crown: x.champion === p.name, dim: !p.online }) + '<span class="nm">' + esc(p.name) + hostMark + '</span>' +
        (p.online ? CHECK_SVG('#FFC233', 20) : '<span></span>') + '</div>';
    } else {
      list += '<div class="prow">' + avatar(p, 40, { crown: x.champion === p.name, dim: !p.online }) + '<span class="nm">' + esc(p.name) + hostMark + '</span>' +
        '<span class="tag">' + langLabel(L, p.lang) + '</span>' +
        (p.online ? CHECK_SVG('#FFC233', 24) : '<span class="muted" style="font-size:12px">' + t(L, 'offline') + '</span>') + '</div>';
    }
  });
  if (!ps.length) list = '<div class="muted" style="font-size:18px;padding:12px 0">' + t(L, 'noPlayers') + '</div>';

  const right = '<div class="vs" style="--g:16px;min-height:0">' +
    '<div class="qrcard"><div style="font-size:24px;font-weight:800">' + t(L, 'mitspielen') + '</div>' +
    qrSvg(x.joinUrl, 170) +
    '<div class="hs" style="--g:10px;align-items:baseline"><span style="font-size:15px;color:#3A4670">' + t(L, 'raum') + '</span><span class="code">' + esc(game.room) + '</span></div>' +
    '<div style="font-size:15px;color:#3A4670;text-align:center">' + t(L, 'qrHint') + '</div></div>' +
    '<div class="plist vs" style="--g:6px"><div class="hs" style="justify-content:space-between;align-items:baseline;margin-bottom:2px">' +
    '<span style="font-size:18px;font-weight:700">' + t(L, 'dabei') + '</span><span class="muted" style="font-size:15px">' + t(L, 'ofN', { n: ps.length }) + '</span></div>' +
    (compact ? '<div class="pgrid2">' + list + '</div>' : list) + '</div></div>';

  return '<div class="screen lobby">' + left + right + '</div>';
}

// ---------- Rahmen für Runden ----------
export function roundFrame(game, L, x) {
  const R = currentRound(game);
  const v = R.tv(game, L);
  if (v.full) return '<div class="screen mkscreen">' + v.body + '</div>';
  const no = game.roundIdx + 1;
  const final = game.round.id === 'werkenntwen';
  const titleKey = final ? 'r_werkenntwen_short' : 'r_' + game.round.id;
  return '<div class="screen">' + header({
    badge: final ? t(L, 'finale') : t(L, 'runde', { n: no }), final: final,
    title: t(L, titleKey), chip: v.chip, right: v.right,
  }) + v.body + scorebar(game, v.hi, x.champion) + '</div>';
}

// ---------- Intro einer Runde ----------
export function intro(game, L, x) {
  const id = game.plan[game.roundIdx];
  const final = id === 'werkenntwen';
  const mk = id === 'mahalle';
  const no = game.roundIdx + 1;
  let text = t(L, 'intro_' + id);
  if (id === 'kelime' && x.settings.anfaenger) text = t(L, 'intro_kelime_easy');
  if (id === 'pantomime' && active(game).length >= 5) text = t(L, 'intro_pantomime_team');
  const host = byId(game.players, game.hostId);
  return '<div class="screen">' +
    '<div class="fill center vs" style="--g:26px">' +
    '<span class="badge' + (final ? ' red' : '') + '" style="font-size:22px;padding:8px 16px">' + (mk ? t(L, 'mkSpielBadge') : final ? t(L, 'finale') : t(L, 'runde', { n: no })) + '</span>' +
    '<div class="logo" style="font-size:84px">' + esc(t(L, final ? 'r_werkenntwen_short' : 'r_' + id)) + '</div>' +
    (final ? '<span class="gold-pill" style="font-size:24px">' + t(L, 'x2') + '</span>' : '<div class="bulbs" style="width:420px"></div>') +
    '<p class="soft" style="margin:0;font-size:26px;line-height:1.45;max-width:980px">' + esc(text) + '</p>' +
    '<div class="muted" style="font-size:20px">' + t(L, 'gleich') + ' <span class="num" data-timer="intro" data-fmt="s"></span></div>' +
    '<button class="tvbtn" data-focus data-cmd="next">' + t(L, 'weiter') + '</button>' +
    '</div>' + scorebar(game, null, x.champion) + '</div>';
}

function rankRows(game, L, max) {
  const r = active(game).slice().sort((a, b) => b.score - a.score || a.joined - b.joined);
  const big = r.length <= 5;
  let h = '<div class="vs" style="--g:' + (big ? 12 : 8) + 'px;width:820px">';
  let place = 0, last = null;
  r.slice(0, max || 12).forEach((p, i) => {
    if (p.score !== last) { place = i + 1; last = p.score; }
    h += '<div class="rank' + (place === 1 ? ' first' : '') + '"' + (big ? '' : ' style="padding:6px 20px"') + '><span class="rankno">' + place + '.</span>' + avatar(p, big ? 48 : 36) +
      '<span style="font-size:' + (big ? 28 : 22) + 'px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(p.name) + '</span>' +
      '<span class="num gold" style="font-size:' + (big ? 32 : 24) + 'px;font-weight:900">' + fmt(p.score) + '</span></div>';
  });
  return h + '</div>';
}

// ---------- Zwischenstand ----------
export function zwischen(game, L, x) {
  const nextId = game.plan[game.roundIdx + 1];
  const host = byId(game.players, game.hostId);
  const nextLabel = nextId === 'werkenntwen' ? t(L, 'finaleKommt') : t(L, 'naechste') + ': ' + t(L, 'r_' + nextId);
  return '<div class="screen"><div class="fill center vs" style="--g:20px">' +
    '<div class="hs" style="--g:14px;align-items:baseline"><span class="logo" style="font-size:56px">' + t(L, 'zwischenstand') + '</span>' +
    '<span class="muted" style="font-size:22px">' + t(L, 'nachRunde', { n: game.roundIdx + 1 }) + '</span></div>' +
    rankRows(game, L) +
    '<div class="soft" style="font-size:22px">' + esc(nextLabel) + '</div>' +
    '<div class="hs" style="--g:16px"><button class="tvbtn" data-focus data-cmd="next">' + t(L, 'weiter') + '</button>' +
    (host ? '<span class="muted" style="font-size:18px">' + esc(t(L, 'hostWeiter', { name: host.name })) + '</span>' : '') + '</div>' +
    '</div></div>';
}

// ---------- Siegerehrung ----------
export function sieger(game, L, x) {
  const r = active(game).slice().sort((a, b) => b.score - a.score || a.joined - b.joined);
  if (!r.length) return '<div class="screen"></div>';
  const order = [r[1], r[0], r[2]];
  const heights = [150, 210, 110];
  const colors = ['#C9D3F2', '#FFC233', '#F4A261'];
  let pod = '<div class="podium">';
  order.forEach((p, i) => {
    if (!p) { pod += '<div class="pod"></div>'; return; }
    const place = i === 1 ? 1 : i === 0 ? 2 : 3;
    pod += '<div class="pod">' + avatar(p, place === 1 ? 96 : 68, { crown: place === 1 }) +
      '<div style="font-size:' + (place === 1 ? 34 : 24) + 'px;font-weight:900;text-align:center;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(p.name) + '</div>' +
      '<div class="num gold" style="font-size:24px;font-weight:800">' + (game.game === 'mahalle' ? '₺' : '') + fmt(p.score) + '</div>' +
      '<div class="podblock" style="height:' + heights[i] + 'px;background:' + colors[i] + ';color:#0A1433">' + place + '</div></div>';
  });
  pod += '</div>';
  const lastP = r[r.length - 1];
  const host = byId(game.players, game.hostId);
  return '<div class="screen"><div class="fill center vs" style="--g:18px">' +
    '<span class="badge red" style="font-size:20px;padding:8px 14px">' + t(L, 'siegerehrung') + '</span>' +
    '<div class="logo" style="font-size:64px">' + esc(t(L, game.game === 'mahalle' ? 'mkKrali' : 'gewinnt', { name: r[0].name })) + '</div>' +
    pod +
    (r.length > 1 ? '<div class="hs" style="--g:14px;font-size:28px;font-weight:800">' + avatar(lastP, 44) + '<span>' + esc(t(L, 'cay', { name: lastP.name })) + '</span><svg aria-hidden="true" width="34" height="40" viewBox="0 0 34 40"><path d="M10 14h14l-2 18H12z" fill="#E8323C"/><path d="M8 6h18l-3 26H11z" fill="none" stroke="#fff" stroke-width="2"/><ellipse cx="17" cy="36" rx="12" ry="2.5" fill="#FFC233"/></svg></div>' : '') +
    '<div class="hs" style="--g:16px"><button class="tvbtn" data-focus data-cmd="next">' + t(L, 'nochmal') + '</button>' +
    '<button class="tvbtn" data-focus data-cmd="liga">' + t(L, 'liga') + '</button></div>' +
    '</div></div>';
}

// ---------- Liga ----------
export function ligaStats(rows) {
  const now = new Date();
  const ym = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const table = {};
  const monthWins = {};
  const monthBy = { quiz: {}, mahalle: {} };
  (rows || []).forEach((g) => {
    const spiel = g.laenge === 'mahalle' ? 'mahalle' : 'quiz';
    (g.spieler || []).forEach((s) => {
      const e = table[s.name] || (table[s.name] = { name: s.name, spiele: 0, siege: 0, quiz: 0, mahalle: 0, cay: 0, punkte: 0 });
      e.spiele++; e.punkte += s.punkte || 0;
    });
    if (table[g.sieger]) { table[g.sieger].siege++; table[g.sieger][spiel]++; }
    if (table[g.letzter] && (g.spieler || []).length > 1) table[g.letzter].cay++;
    if (String(g.datum || g.created_at || '').slice(0, 7) === ym) {
      monthWins[g.sieger] = (monthWins[g.sieger] || 0) + 1;
      monthBy[spiel][g.sieger] = (monthBy[spiel][g.sieger] || 0) + 1;
    }
  });
  const list = Object.keys(table).map((k) => table[k]).sort((a, b) => b.siege - a.siege || (b.punkte / b.spiele) - (a.punkte / a.spiele));
  // Champion: meiste Siege im aktuellen Monat, bei Gleichstand der jüngste Sieger
  let champion = null;
  const maxW = Math.max.apply(null, [0].concat(Object.keys(monthWins).map((k) => monthWins[k])));
  if (maxW > 0) {
    const tied = Object.keys(monthWins).filter((k) => monthWins[k] === maxW);
    for (let i = rows.length - 1; i >= 0; i--) { if (tied.indexOf(rows[i].sieger) >= 0) { champion = rows[i].sieger; break; } }
  }
  // Serie: wie oft hat der letzte Sieger zuletzt in Folge gewonnen?
  let streak = null;
  if (rows && rows.length) {
    const w = rows[rows.length - 1].sieger;
    let n = 0;
    for (let i = rows.length - 1; i >= 0 && rows[i].sieger === w; i--) n++;
    streak = { name: w, n: n };
  }
  return { list: list, monthWins: monthWins, monthBy: monthBy, champion: champion, streak: streak, month: now.getMonth(), games: (rows || []).length, last: rows && rows.length ? rows[rows.length - 1] : null };
}

export function ligaScreen(L, liga) {
  let body;
  if (liga.state === 'loading') body = '<div class="fill center muted" style="font-size:24px">' + t(L, 'ligaLaedt') + '</div>';
  else if (liga.state === 'error') body = '<div class="fill center muted" style="font-size:24px">' + t(L, 'ligaFehler') + '</div>';
  else if (!liga.stats || !liga.stats.games) body = '<div class="fill center muted" style="font-size:24px">' + t(L, 'ligaLeer') + '</div>';
  else {
    const s = liga.stats;
    const months = t(L, 'monat');
    const mw = Object.keys(s.monthWins).sort((a, b) => s.monthWins[b] - s.monthWins[a]).slice(0, 6);
    let mh = '';
    mw.forEach((n) => {
      const q = (s.monthBy && s.monthBy.quiz[n]) || 0, m = (s.monthBy && s.monthBy.mahalle[n]) || 0;
      mh += '<div class="hs" style="--g:12px;font-size:22px"><span class="grow" style="font-weight:700">' + (n === s.champion ? '<span style="display:inline-block;width:22px;height:22px;vertical-align:-3px;margin-right:6px">' + CROWN_SVG + '</span>' : '') + esc(n) + '</span>' +
        '<span class="muted" style="font-size:14px">' + esc(t(L, 'ligaSplit', { q: q, m: m })) + '</span><span class="num gold" style="font-weight:900">' + s.monthWins[n] + '</span></div>';
    });
    if (!mh) mh = '<div class="muted">–</div>';
    let rows = '';
    s.list.slice(0, 8).forEach((e, i) => {
      rows += '<tr><td><b>' + (i + 1) + '. ' + esc(e.name) + '</b></td><td class="num">' + e.spiele + '</td><td class="num gold"><b>' + e.siege + '</b></td><td class="num">' + (e.quiz || 0) + '</td><td class="num">' + (e.mahalle || 0) + '</td><td class="num">' + e.cay + '</td></tr>';
    });
    body = '<div class="fill" style="display:grid;grid-template-columns:380px minmax(0,1fr);grid-gap:28px;gap:28px;min-height:0">' +
      '<div class="vs" style="--g:16px">' +
      '<div class="card vs" style="--g:8px;padding:22px 24px"><div class="muted" style="font-size:15px">' + t(L, 'aktuellerChampion') + '</div>' +
      '<div style="font-size:36px;font-weight:900" class="gold">' + (s.champion ? '<span style="display:inline-block;width:30px;height:30px;vertical-align:-4px;margin-right:8px">' + CROWN_SVG + '</span>' + esc(s.champion) : '–') + '</div></div>' +
      '<div class="card vs" style="--g:10px;padding:22px 24px"><div class="muted" style="font-size:15px">' + t(L, 'dieserMonat', { m: months[s.month] }) + '</div>' + mh + '</div>' +
      (s.streak && s.streak.n >= 2 ? '<div class="card" style="padding:18px 24px;font-size:20px"><span class="muted" style="font-size:15px;display:block;margin-bottom:6px">' + t(L, 'serie') + '</span>' + esc(t(L, 'serieText', { name: s.streak.name, n: s.streak.n })) + '</div>' : '') +
      '</div>' +
      '<div class="card" style="padding:20px 24px;overflow:hidden"><div class="muted" style="font-size:15px;margin-bottom:8px">' + t(L, 'ewig') + '</div>' +
      '<table class="ltable"><tr><th></th><th>' + t(L, 'spiele') + '</th><th>' + t(L, 'siege') + '</th><th>' + t(L, 'g_quiz') + '</th><th>Mahalle</th><th>' + t(L, 'cayCount') + '</th></tr>' + rows + '</table></div>' +
      '</div>';
  }
  return '<div class="screen">' + '<div class="head"><div class="hs" style="--g:12px"><span class="badge">' + t(L, 'liga').toLocaleUpperCase(L === 'tr' ? 'tr-TR' : 'de-DE') + '</span><h1 class="htitle">' + t(L, 'ligaTitel') + '</h1></div><div></div>' +
    '<div class="hright"><button class="tvbtn" data-focus data-cmd="close">' + t(L, 'back') + '</button></div></div>' + body + '</div>';
}

// ---------- Einstellungen ----------
export function settingsScreen(L, s, histN) {
  const opt = (cmd, label, on) => '<button class="tvbtn' + (on ? '" style="outline:3px solid #FFC233;outline-offset:-3px' : '') + '" data-focus data-cmd="' + cmd + '">' + label + '</button>';
  return '<div class="screen"><div class="head"><div class="hs" style="--g:12px"><span class="badge">' + t(L, 'settings').toLocaleUpperCase(L === 'tr' ? 'tr-TR' : 'de-DE') + '</span><h1 class="htitle">' + t(L, 'settings') + '</h1></div><div></div>' +
    '<div class="hright"><button class="tvbtn" data-focus data-cmd="close">' + t(L, 'back') + '</button></div></div>' +
    '<div class="vs" style="--g:14px;width:900px;align-self:center">' +
    '<div class="setrow"><span class="grow">' + t(L, 'setAnfaenger') + '</span>' + opt('anf:1', t(L, 'an'), s.anfaenger) + opt('anf:0', t(L, 'aus'), !s.anfaenger) + '</div>' +
    '<div class="setrow"><span class="grow">' + t(L, 'setSound') + '</span>' + opt('vol:normal', t(L, 'normal'), s.lautstaerke === 'normal') + opt('vol:leise', t(L, 'leise'), s.lautstaerke === 'leise') + opt('vol:aus', t(L, 'aus'), s.lautstaerke === 'aus') + '</div>' +
    '<div class="setrow"><span class="grow">' + t(L, 'setSprache') + '</span>' + opt('lang:de', t(L, 'sprachDE'), s.tvLang === 'de') + opt('lang:tr', t(L, 'sprachTR'), s.tvLang === 'tr') + '</div>' +
    '<div class="setrow"><span class="grow">' + t(L, 'setVerlauf', { n: histN }) + '</span>' + '<button class="tvbtn" data-focus data-cmd="reset">' + t(L, 'ja') + '</button></div>' +
    '</div></div>';
}

// ---------- Overlays ----------
export function errorScreen(L) {
  return '<div class="screen"><div class="fill center vs" style="--g:24px">' +
    '<h1 class="logo" style="font-size:64px"><span class="gold">AİLE</span> SHOW</h1>' +
    '<div class="dialog vs" style="--g:18px"><div class="big-title" style="font-size:40px;color:#E8323C">' + t(L, 'vFehlerTitel') + '</div>' +
    '<div class="soft" style="font-size:24px;line-height:1.4">' + t(L, 'vFehlerText') + '</div>' +
    '<button class="tvbtn big" data-focus data-cmd="retry">' + t(L, 'nochmalVersuchen') + '</button></div></div></div>';
}

export function loadingScreen(L) {
  return '<div class="screen"><div class="fill center vs" style="--g:24px"><h1 class="logo"><span class="gold">AİLE</span> SHOW</h1>' +
    '<div class="bulbs" style="width:420px"></div><div class="muted live" style="font-size:22px">' + t(L, 'verbindetTV') + '</div></div></div>';
}

export function pauseOverlay(game, L) {
  const off = game.offlinePid && byId(game.players, game.offlinePid);
  const host = byId(game.players, game.hostId);
  return '<div class="overlay"><div class="dialog vs" style="--g:16px"><div class="big-title">' + t(L, 'paused') + '</div>' +
    (off ? '<div class="hs center" style="--g:12px;font-size:24px">' + avatar(off, 44) + '<span>' + esc(off.name) + ' – ' + t(L, 'offline') + '</span></div>' : '') +
    '<div class="soft" style="font-size:22px">' + (host ? esc(t(L, 'hostWeiter', { name: host.name })) : t(L, 'pausedHint')) + '</div></div></div>';
}

export function confirmDialog(L, title, text, yes, no) {
  return '<div class="overlay"><div class="dialog vs" style="--g:20px"><div class="big-title" style="font-size:40px">' + esc(title) + '</div>' +
    '<div class="soft" style="font-size:22px">' + esc(text) + '</div>' +
    '<div class="hs center" style="--g:16px"><button class="tvbtn big" data-focus data-cmd="dlg:no">' + esc(no) + '</button>' +
    '<button class="tvbtn big" data-focus data-cmd="dlg:yes">' + esc(yes) + '</button></div></div></div>';
}
