// Gesamte Netz-Logik an einer Stelle: Supabase Realtime (Broadcast + Presence)
// über eine schlanke, eigene WebSocket-Verbindung (Phoenix-Protokoll), ohne Bibliothek.
// Schnittstelle: connect(room, me) -> { send, onMessage, onPeers, onStatus, close }
// Mit ?local=1 läuft alles ohne Internet über BroadcastChannel (nur zum Testen in einem Browser).
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const HEARTBEAT_MS = 25000;

export function connect(room, me) {
  const local = /[?&]local=1/.test(location.search);
  return local ? connectLocal(room, me) : connectSupabase(room, me);
}

function makeHub() {
  return {
    msg: [], peers: [], status: [],
    emitMsg(ev, data) { this.msg.forEach((f) => f(ev, data)); },
    emitPeers(keys) { this.peers.forEach((f) => f(keys)); },
    emitStatus(s) { this.status.forEach((f) => f(s)); },
  };
}

function connectSupabase(room, me) {
  const hub = makeHub();
  const topic = 'realtime:aile:' + room;
  const url = SUPABASE_URL.replace(/^http/, 'ws') + '/realtime/v1/websocket?apikey=' +
    encodeURIComponent(SUPABASE_KEY) + '&vsn=1.0.0';
  let ws = null;
  let ref = 0;
  let joinRef = null;
  let joined = false;
  let closed = false;
  let hb = null;
  let retry = 0;
  let retryTimer = null;
  let presence = {};
  const queue = [];

  function raw(obj) {
    if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
  }
  function push(event, payload) {
    ref++;
    raw({ topic: topic, event: event, payload: payload, ref: String(ref), join_ref: joinRef });
  }
  function peerKeys() { return Object.keys(presence); }

  function open() {
    if (closed) return;
    hub.emitStatus('connecting');
    try { ws = new WebSocket(url); } catch (e) { scheduleRetry(); return; }
    ws.onopen = function () {
      retry = 0;
      ref++;
      joinRef = String(ref);
      raw({
        topic: topic, event: 'phx_join', ref: joinRef, join_ref: joinRef,
        payload: { config: { broadcast: { self: false, ack: false }, presence: { key: me.id }, private: false } },
      });
      clearInterval(hb);
      hb = setInterval(function () {
        ref++;
        raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref) });
      }, HEARTBEAT_MS);
    };
    ws.onmessage = function (e) {
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      if (m.topic !== topic) return;
      if (m.event === 'phx_reply' && m.ref === joinRef) {
        if (m.payload && m.payload.status === 'ok') {
          joined = true;
          push('presence', { type: 'presence', event: 'track', payload: { role: me.role, t: Date.now() } });
          hub.emitStatus('online');
          while (queue.length) { const q = queue.shift(); send(q[0], q[1]); }
        } else {
          hub.emitStatus('error');
        }
        return;
      }
      if (m.event === 'broadcast' && m.payload) {
        hub.emitMsg(m.payload.event, m.payload.payload);
      } else if (m.event === 'presence_state') {
        presence = {};
        Object.keys(m.payload || {}).forEach((k) => { presence[k] = true; });
        hub.emitPeers(peerKeys());
      } else if (m.event === 'presence_diff') {
        const j = (m.payload && m.payload.joins) || {};
        const l = (m.payload && m.payload.leaves) || {};
        Object.keys(l).forEach((k) => { delete presence[k]; });
        Object.keys(j).forEach((k) => { presence[k] = true; });
        hub.emitPeers(peerKeys());
      } else if (m.event === 'phx_error' || m.event === 'phx_close') {
        try { ws.close(); } catch (err) { /* egal */ }
      }
    };
    ws.onclose = function () {
      joined = false;
      clearInterval(hb);
      presence = {};
      hub.emitPeers([]);
      if (!closed) { hub.emitStatus('offline'); scheduleRetry(); }
    };
    ws.onerror = function () { /* onclose folgt */ };
  }

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retry++;
    const wait = Math.min(10000, 500 * Math.pow(1.7, retry));
    retryTimer = setTimeout(open, wait);
  }

  function send(event, payload) {
    if (!joined) { queue.push([event, payload]); if (queue.length > 50) queue.shift(); return; }
    push('broadcast', { type: 'broadcast', event: event, payload: payload });
  }

  // Handy aus dem Standby zurück: sofort neu verbinden
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && !closed && (!ws || ws.readyState > 1)) {
      clearTimeout(retryTimer); retry = 0; open();
    }
  });
  window.addEventListener('online', function () {
    if (!closed && (!ws || ws.readyState > 1)) { clearTimeout(retryTimer); retry = 0; open(); }
  });

  open();

  return {
    send: send,
    onMessage(f) { hub.msg.push(f); },
    onPeers(f) { hub.peers.push(f); },
    onStatus(f) { hub.status.push(f); },
    isOnline() { return joined; },
    close() { closed = true; clearInterval(hb); clearTimeout(retryTimer); if (ws) ws.close(); },
  };
}

// --- Lokaler Testmodus (gleicher Browser, mehrere Fenster) -------------------
function connectLocal(room, me) {
  const hub = makeHub();
  const bc = new BroadcastChannel('aile:' + room);
  const seen = {};
  function peers() {
    const now = Date.now();
    Object.keys(seen).forEach((k) => { if (now - seen[k] > 4000) delete seen[k]; });
    return Object.keys(seen).concat([me.id]);
  }
  let last = '';
  function ping() {
    bc.postMessage({ k: 'ping', id: me.id });
    const p = peers().sort().join(',');
    if (p !== last) { last = p; hub.emitPeers(peers()); }
  }
  bc.onmessage = function (e) {
    const m = e.data;
    if (m.k === 'ping') { seen[m.id] = Date.now(); return; }
    if (m.k === 'msg') hub.emitMsg(m.ev, m.data);
  };
  setInterval(ping, 1000);
  setTimeout(function () { hub.emitStatus('online'); ping(); }, 50);
  return {
    send(ev, data) { bc.postMessage({ k: 'msg', ev: ev, data: data }); },
    onMessage(f) { hub.msg.push(f); },
    onPeers(f) { hub.peers.push(f); },
    onStatus(f) { hub.status.push(f); },
    isOnline() { return true; },
    close() { bc.close(); },
  };
}

// --- Liga (Supabase REST) --------------------------------------------------
function rest(path, opts) {
  const o = opts || {};
  return fetch(SUPABASE_URL + '/rest/v1/' + path, {
    method: o.method || 'GET',
    headers: Object.assign({ apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, o.headers || {}),
    body: o.body ? JSON.stringify(o.body) : undefined,
  }).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.status === 201 || r.status === 204 ? null : r.json();
  });
}

export function ligaSave(row) {
  return rest('spiele', { method: 'POST', body: row, headers: { Prefer: 'return=minimal' } });
}

export function ligaLoad() {
  return rest('spiele?select=datum,created_at,spieler,sieger,letzter,laenge&order=created_at.asc&limit=2000');
}

// Prüft, ob das Supabase-Projekt erreichbar ist (pausierte Projekte antworten nicht)
export function ping() {
  return rest('spiele?select=datum&limit=1').then(function () { return true; });
}
