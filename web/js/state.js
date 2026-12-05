// Spielleiter-Logik. Läuft nur auf dem Fernseher.
// Hält den kompletten Zustand, verarbeitet Aktionen der Handys und sagt, wann gesendet werden muss.
import { uid, roomCode, byId, active, tStart, tStop, tResume, tClear, clone, COLORS } from './util.js';
import { ROUNDS } from './rounds/index.js';

export const LENGTHS = {
  kurz: { plan: ['kelime', 'pantomime', 'werkenntwen'], kelimeLens: [4, 6, 8, 10], kelimeMs: 120000, panto: 1, fragen: 1 },
  normal: { plan: ['kelime', 'pantomime', 'werkenntwen'], kelimeLens: [4, 5, 6, 7, 8, 9, 10], kelimeMs: 180000, panto: 2, fragen: 2 },
  lang: { plan: ['kelime', 'pantomime', 'kelime', 'pantomime', 'werkenntwen'], kelimeLens: [4, 5, 6, 7, 8, 9, 10], kelimeMs: 180000, panto: 2, fragen: 3 },
};

export const GAMES = ['quiz', 'mahalle'];

// Geschätzte Minuten für die Lobby (je nach gewähltem Spiel)
export function estimateGame(game, n) {
  if (game.game === 'mahalle') return Math.max(15, Math.round((Math.max(2, n) * 10 * 0.85 + 4) / 5) * 5);
  return estimate(game.length, n);
}

export function estimate(length, n) {
  const L = LENGTHS[length];
  const k = Math.max(1, n);
  const many = k >= 6;
  const kelime = k * (many ? 2.6 : (length === 'kurz' ? 2.6 : 4.2));
  const panto = k * L.panto * 1.4 / (k >= 5 ? 1.0 : 1);
  const fin = k * L.fragen * 1.4;
  const kel = L.plan.filter((r) => r === 'kelime').length;
  const pan = L.plan.filter((r) => r === 'pantomime').length;
  return Math.round(kelime * kel + panto * pan + fin + L.plan.length * 1.2);
}

const SAVE_KEY = 'aile.game';

export function newGame(prev) {
  const g = {
    v: 1,
    room: roomCode(),
    phase: 'lobby',
    paused: false,
    players: [],
    hostId: null,
    length: (prev && prev.length) || 'normal',
    game: (prev && prev.game) || 'quiz',
    plan: [],
    roundIdx: -1,
    round: null,
    timers: {},
    lastResult: null,
    ligaSaved: false,
    created: Date.now(),
  };
  return g;
}

export function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    if (s && s.v === 1 && Date.now() - (s.saved || 0) < 4 * 3600 * 1000) return s;
  } catch (e) { /* kaputt */ }
  return null;
}

export function save(game) {
  try { game.saved = Date.now(); localStorage.setItem(SAVE_KEY, JSON.stringify(game)); } catch (e) { /* voll */ }
}

// Öffentlicher Zustand: alles, was mit "_" beginnt, bleibt auf dem Fernseher
export function publicState(game) {
  const g = {};
  Object.keys(game).forEach((k) => { if (k.charAt(0) !== '_') g[k] = game[k]; });
  if (game.round) {
    const r = {};
    Object.keys(game.round).forEach((k) => { if (k.charAt(0) !== '_') r[k] = game.round[k]; });
    g.round = r;
  }
  g.now = Date.now();
  return clone(g);
}

export function currentRound(game) {
  return game.round ? ROUNDS[game.round.id] : null;
}

// ctx: { settings, content, sound(name), toast(text) }
export function createEngine(game, ctx) {
  const E = {
    game: game,
    ctx: ctx,
    dirty: true,

    setGame(g) { E.game = g; game = g; E.dirty = true; },

    nextColor() {
      const used = game.players.map((p) => p.color);
      for (let i = 0; i < COLORS.length; i++) if (used.indexOf(i) < 0) return i;
      return game.players.length % COLORS.length;
    },

    join(pid, a) {
      const name = String(a.name || '').trim().slice(0, 16);
      if (!name) return { error: 'name' };
      const lower = name.toLocaleLowerCase('tr-TR');
      const clash = game.players.filter((p) => p.id !== pid && p.name.toLocaleLowerCase('tr-TR') === lower)[0];
      if (clash) return { error: 'taken' };
      let p = byId(game.players, pid);
      const midRound = game.phase === 'round';
      if (!p) {
        if (game.players.length >= 12) return { error: 'full' };
        p = { id: pid, name: name, score: 0, color: E.nextColor(), online: true, joined: Date.now(), pending: midRound };
        game.players.push(p);
        if (!game.hostId) game.hostId = pid;
        ctx.sound('join');
      }
      p.name = name;
      p.lang = ['tr', 'de', 'mix'].indexOf(a.lang) >= 0 ? a.lang : 'mix';
      p.diff = [1, 2, 3].indexOf(a.diff) >= 0 ? a.diff : 2;
      p.pron = ['er', 'sie'].indexOf(a.pron) >= 0 ? a.pron : '';
      E.dirty = true;
      return { ok: true };
    },

    setPeers(keys) {
      let changed = false;
      game.players.forEach((p) => {
        const on = keys.indexOf(p.id) >= 0;
        if (p.online !== on) { p.online = on; changed = true; }
      });
      // Im Wartebereich: wer weg ist, verschwindet aus der Liste (Host bleibt).
      // Kommt das Handy zurück, meldet es sich selbst wieder an.
      if (game.phase === 'lobby') {
        const before = game.players.length;
        game.players = game.players.filter((p) => p.online || p.id === game.hostId);
        if (game.players.length !== before) changed = true;
      }
      // Host ist weg und kommt nicht zurück? Host bleibt trotzdem, bis er weitergegeben wird.
      if (changed) {
        const R = currentRound(game);
        if (R && R.onPeers && game.phase === 'round') R.onPeers(game, E);
        // Wer gerade dran ist und die Verbindung verliert: Fernseher pausiert, Host kann für ihn drücken
        if (R && R.activePid && game.phase === 'round' && !game.paused) {
          const ap = byId(game.players, R.activePid(game));
          if (ap && !ap.online) { E.pause(); game.offlinePid = ap.id; }
        } else if (game.paused && game.offlinePid) {
          // Die Person ist wieder da: automatisch weiter
          const back = byId(game.players, game.offlinePid);
          if (!back || back.online) { game.offlinePid = null; E.resume(); }
        }
        E.dirty = true;
      }
    },

    start() {
      if (game.phase !== 'lobby' && game.phase !== 'sieger') return;
      game.players.forEach((p) => { p.score = 0; p.pending = false; });
      game.players = game.players.filter((p) => p.online || p.id === game.hostId);
      const L = LENGTHS[game.length];
      game.plan = game.game === 'mahalle' ? ['mahalle'] : L.plan.slice();
      game.roundIdx = 0;
      game.ligaSaved = false;
      game.lastResult = null;
      game.paused = false;
      E.intro();
    },

    intro() {
      game.phase = 'intro';
      game.round = null;
      game.timers = {};
      E.addPending();
      tStart(game, 'intro', 12000);
      ctx.sound('whoosh');
      E.dirty = true;
    },

    addPending() { game.players.forEach((p) => { p.pending = false; }); },

    beginRound() {
      const id = game.plan[game.roundIdx];
      const L = LENGTHS[game.length];
      const n = active(game).length;
      const cfg = {
        length: game.length,
        lens: n >= 6 ? [4, 6, 8, 10] : L.kelimeLens,
        kelimeMs: n >= 6 ? 120000 : L.kelimeMs,
        panto: L.panto,
        fragen: L.fragen,
        anfaenger: !!ctx.settings.anfaenger,
        final: game.roundIdx === game.plan.length - 1,
        nth: game.plan.slice(0, game.roundIdx + 1).filter((r) => r === id).length,
      };
      game.timers = {};
      game.phase = 'round';
      game.round = { id: id };
      ROUNDS[id].setup(game, cfg, E);
      E.dirty = true;
    },

    endRound() {
      game.timers = {};
      game.round = null;
      if (game.roundIdx >= game.plan.length - 1) {
        game.phase = 'sieger';
        ctx.sound('jingle');
        E.saveLiga();
      } else {
        game.phase = 'zwischen';
        ctx.sound('ding');
      }
      E.addPending();
      E.dirty = true;
    },

    next() {
      if (game.paused) return;
      if (game.phase === 'intro') { E.beginRound(); return; }
      if (game.phase === 'zwischen') { game.roundIdx++; E.intro(); return; }
      if (game.phase === 'sieger') { E.toLobby(); }
    },

    toLobby() {
      game.phase = 'lobby';
      game.round = null;
      game.timers = {};
      game.roundIdx = -1;
      game.players.forEach((p) => { p.score = 0; p.pending = false; });
      E.dirty = true;
    },

    ranking() {
      return active(game).slice().sort((a, b) => b.score - a.score || a.joined - b.joined);
    },

    saveLiga() {
      if (game.ligaSaved) return;
      const r = E.ranking();
      if (!r.length) return;
      game.ligaSaved = true;
      game.lastResult = { sieger: r[0].name, letzter: r[r.length - 1].name };
      if (ctx.saveLiga) {
        ctx.saveLiga({
          spieler: r.map((p) => ({ name: p.name, punkte: p.score })),
          sieger: r[0].name,
          letzter: r[r.length - 1].name,
          laenge: game.game === 'mahalle' ? 'mahalle' : game.length,
        });
      }
    },

    pause() {
      if (game.paused || game.phase === 'lobby') return;
      game.paused = true;
      game._running = Object.keys(game.timers || {}).filter((k) => game.timers[k].endsAt);
      game._running.forEach((k) => tStop(game, k));
      E.dirty = true;
    },
    resume() {
      if (!game.paused) return;
      game.paused = false;
      game.offlinePid = null;
      (game._running || []).forEach((k) => tResume(game, k));
      game._running = [];
      E.dirty = true;
    },

    adjust(pid, delta) {
      const R = currentRound(game);
      if (R && R.adjust && game.phase === 'round') { R.adjust(game, pid, delta, E); E.dirty = true; ctx.sound(delta > 0 ? 'ding' : 'buzz'); return; }
      const p = byId(game.players, pid);
      if (p) { p.score += delta; E.dirty = true; ctx.sound(delta > 0 ? 'ding' : 'buzz'); }
    },

    kick(pid) {
      if (pid === game.hostId) return;
      game.players = game.players.filter((p) => p.id !== pid);
      const R = currentRound(game);
      if (R && R.onRemove && game.phase === 'round') R.onRemove(game, pid, E);
      E.dirty = true;
    },

    passHost(pid) { if (byId(game.players, pid)) { game.hostId = pid; E.dirty = true; } },

    skipRound() {
      const R = currentRound(game);
      if (game.phase === 'round' && R && R.onSkip) { R.onSkip(game, E); E.dirty = true; return; }
      if (game.phase === 'round') E.endRound();
      else if (game.phase === 'intro') E.beginRound();
    },

    endGame() {
      if (game.phase === 'round' || game.phase === 'intro' || game.phase === 'zwischen') {
        game.roundIdx = game.plan.length - 1;
        E.endRound();
      } else if (game.phase === 'sieger') {
        E.toLobby();
      }
    },

    // Aktion vom Handy
    action(from, a) {
      if (!a || !a.type) return null;
      const isHost = from === game.hostId;
      if (a.type === 'join') return E.join(from, a);
      if (!byId(game.players, from)) return { error: 'unknown' };

      if (a.type.indexOf('host:') === 0) {
        if (!isHost) return null;
        const t = a.type.slice(5);
        if (t === 'length' && LENGTHS[a.value] && game.phase === 'lobby') { game.length = a.value; E.dirty = true; }
        else if (t === 'game' && GAMES.indexOf(a.value) >= 0 && (game.phase === 'lobby' || game.phase === 'sieger')) { game.game = a.value; E.dirty = true; }
        else if (t === 'start') E.start();
        else if (t === 'pause') E.pause();
        else if (t === 'resume') E.resume();
        else if (t === 'next') E.next();
        else if (t === 'skip') E.skipRound();
        else if (t === 'adjust') E.adjust(a.pid, a.delta === -100 ? -100 : 100);
        else if (t === 'kick') E.kick(a.pid);
        else if (t === 'host') E.passHost(a.pid);
        else if (t === 'end') E.endGame();
        else if (t === 'team') { const R = currentRound(game); if (R && R.swapTeam) { R.swapTeam(game, a.pid, E); E.dirty = true; } }
        return null;
      }

      if (game.paused) return null;
      if (game.phase !== 'round') return null;
      const R = currentRound(game);
      // Host darf für einen Spieler drücken, der gerade keine Verbindung hat
      let who = from;
      if (a.as && a.as !== from && isHost) {
        const target = byId(game.players, a.as);
        if (target && !target.online) who = a.as;
      }
      R.onAction(game, who, a, E);
      E.dirty = true;
      return null;
    },

    tick() {
      if (game.paused) return;
      if (game.phase === 'intro') {
        if (game.timers.intro && game.timers.intro.endsAt && Date.now() >= game.timers.intro.endsAt) {
          tClear(game, 'intro');
          E.beginRound();
        }
        return;
      }
      if (game.phase === 'round') {
        const R = currentRound(game);
        if (R && R.onTick) {
          // Runden ändern den Zustand im Takt: dann neu senden und zeichnen
          const before = JSON.stringify([game.phase, game.timers, game.round]);
          R.onTick(game, Date.now(), E);
          if (JSON.stringify([game.phase, game.timers, game.round]) !== before) E.dirty = true;
        }
      }
    },

    // Private Daten für ein Handy
    priv(pid) {
      const R = currentRound(game);
      if (!R || !R.priv || game.phase !== 'round') return null;
      return R.priv(game, pid, E) || null;
    },
  };
  return E;
}

export function newPlayerId() { return uid(12); }
