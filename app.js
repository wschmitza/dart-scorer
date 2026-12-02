'use strict';
/* =========================================================
   Dart Scorer – 501 / 301 / Cricket, 1–4 Spieler
   Alles lokal (localStorage), keine Abhängigkeiten.
   ========================================================= */

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d).replace('.', ',') : '–');

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* voll */ } },
  del(k) { localStorage.removeItem(k); },
};
const KEY = { settings: 'ds.settings', game: 'ds.game', undo: 'ds.undo', stats: 'ds.stats', history: 'ds.history', known: 'ds.known' };

const DEFAULTS = {
  theme: 'auto', game: '501', doubleOut: true, doubleIn: false, inputMode: 'dart',
  cutThroat: false, legs: 1, players: ['Spieler 1', 'Spieler 2'], atcSkip: false, shanghaiRounds: 7,
};
let settings = Object.assign({}, DEFAULTS, LS.get(KEY.settings, {}));
const saveSettings = () => LS.set(KEY.settings, settings);

const APP_VERSION = '2.0';

/* ---------- Fehleranzeige (sichtbar auf dem Gerät) ---------- */
function reportError(err, where) {
  const msg = (err && (err.message || err.reason && err.reason.message)) || String(err);
  const loc = err && err.filename ? ` (${err.filename.split('/').pop()}:${err.lineno})` : err && err.stack ? ' · ' + String(err.stack).split('\n').slice(0, 2).join(' | ') : '';
  let box = document.getElementById('errbox');
  if (!box) {
    box = document.createElement('div');
    box.id = 'errbox';
    box.className = 'errbox';
    box.addEventListener('click', () => box.remove());
    document.body.appendChild(box);
  }
  box.textContent = `Fehler (v${APP_VERSION}${where ? ', ' + where : ''}): ${msg}${loc} – Antippen zum Schließen. Bitte Screenshot an den Entwickler.`;
}
window.addEventListener('error', (e) => reportError(e.error || e, 'global'));
window.addEventListener('unhandledrejection', (e) => reportError(e.reason || e, 'promise'));

/* =========================================================
   Checkout-Rechner
   ========================================================= */
const Checkout = (() => {
  const ALL = [];
  for (let n = 1; n <= 20; n++) {
    ALL.push({ v: n, m: 1, s: n, l: String(n) });
    ALL.push({ v: n, m: 2, s: 2 * n, l: 'D' + n });
    ALL.push({ v: n, m: 3, s: 3 * n, l: 'T' + n });
  }
  ALL.push({ v: 25, m: 1, s: 25, l: '25' });
  ALL.push({ v: 25, m: 2, s: 50, l: 'Bull' });

  // bevorzugte Doppel (klassische Checkout-Tabellen)
  const DCOST = { 20: 0, 16: 0.1, 8: 0.3, 18: 0.5, 12: 0.6, 10: 0.6, 6: 0.8, 4: 0.9, 14: 1, 2: 1.2 };
  const TPREF = { 20: 0, 19: 0.4, 18: 0.5, 17: 0.6 };

  function setupCost(d) {
    if (d.v === 25) return d.m === 1 ? 2.5 : 3.5;
    if (d.m === 1) return 1 + (20 - d.v) * 0.02;
    if (d.m === 3) return 2 + (TPREF[d.v] ?? 0.7 + (20 - d.v) * 0.05);
    return 4 + (20 - d.v) * 0.01;
  }
  function finishCost(d, dout) {
    if (dout) return d.v === 25 ? 3 : (DCOST[d.v] ?? 1 + (20 - d.v) * 0.01);
    if (d.v === 25) return d.m === 1 ? 2 : 3;
    return (d.m - 1) + (20 - d.v) * 0.01;
  }
  // bester Abschlusspfeil pro Punktwert
  const finBest = { true: {}, false: {} };
  for (const dout of [true, false]) {
    for (const d of ALL) {
      if (dout && d.m !== 2) continue;
      const c = finishCost(d, dout);
      const cur = finBest[dout][d.s];
      if (!cur || c < cur.c) finBest[dout][d.s] = { d, c };
    }
  }
  const cache = new Map();

  /** Liefert Array von Labels oder null. */
  function best(score, darts, dout) {
    const key = score + '|' + darts + '|' + (dout ? 1 : 0);
    if (cache.has(key)) return cache.get(key);
    let res = null;
    const fb = finBest[dout];
    if (score >= 1 && score <= 180 && darts >= 1) {
      if (fb[score]) res = { c: fb[score].c, path: [fb[score].d] };
      if (!res && darts >= 2) {
        for (const a of ALL) {
          const f = fb[score - a.s];
          if (!f) continue;
          const c = setupCost(a) + f.c;
          if (!res || c < res.c) res = { c, path: [a, f.d] };
        }
      }
      if (!res && darts >= 3) {
        for (const a of ALL) for (const b of ALL) {
          if (b.s > a.s) continue; // Reihenfolge egal – höherer Pfeil zuerst
          const f = fb[score - a.s - b.s];
          if (!f) continue;
          const c = setupCost(a) + setupCost(b) + f.c;
          if (!res || c < res.c) res = { c, path: [a, b, f.d] };
        }
      }
    }
    const out = res ? res.path.map((d) => d.l) : null;
    cache.set(key, out);
    return out;
  }
  /** minimal nötige Pfeile (1..3) oder 0 wenn nicht checkbar */
  function minDarts(score, dout) {
    for (let k = 1; k <= 3; k++) if (best(score, k, dout)) return k;
    return 0;
  }
  return { best, minDarts };
})();

const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
const dartLabel = (v, m) => (v === 0 ? '0' : v === 25 ? (m === 2 ? 'Bull' : '25') : (m === 3 ? 'T' : m === 2 ? 'D' : '') + v);

/* =========================================================
   Spielzustand
   ========================================================= */
let game = LS.get(KEY.game, null);
let undoStack = LS.get(KEY.undo, []);
let mod = 1;          // Multiplikator für Pfeil-Eingabe
let totalBuf = '';    // Summen-Eingabe

function persist() {
  LS.set(KEY.game, game);
  if (undoStack.length > 300) undoStack = undoStack.slice(-300);
  LS.set(KEY.undo, undoStack);
}
function snapshot() { undoStack.push(JSON.stringify(game)); }
function undo() {
  if (totalBuf) { totalBuf = totalBuf.slice(0, -1); renderGame(); return; }
  if (!undoStack.length) { toast('Nichts rückgängig zu machen'); return; }
  game = JSON.parse(undoStack.pop());
  mod = 1;
  persist();
  renderGame();
}

const CR_TARGETS = [20, 19, 18, 17, 16, 15, 25];

function newGame() {
  const players = settings.players.map((n) => n.trim()).filter(Boolean).slice(0, 4);
  const isCricket = settings.game === 'cricket';
  const train = isTraining(settings.game);
  game = {
    id: Date.now(),
    type: train ? settings.game : isCricket ? 'cricket' : 'x01',
    start: isCricket || train ? 0 : Number(settings.game),
    atcSkip: settings.atcSkip, rounds: settings.shanghaiRounds,
    dout: settings.doubleOut, din: settings.doubleIn,
    cut: settings.cutThroat,
    legsToWin: train ? 1 : settings.legs,
    inputMode: settings.inputMode,
    players,
    legsWon: players.map(() => 0),
    legs: [],
    finished: false, winner: null,
  };
  startLeg(0);
  undoStack = [];
  persist();
}

function startLeg(starter) {
  const leg = { starter, turns: [], winner: null };
  if (game.type === 'cricket') {
    leg.marks = game.players.map(() => Object.fromEntries(CR_TARGETS.map((t) => [t, 0])));
    leg.pts = game.players.map(() => 0);
  }
  if (isTraining(game.type)) tInitLeg(leg);
  game.legs.push(leg);
  beginTurn(starter);
}
const curLeg = () => game.legs[game.legs.length - 1];

function beginTurn(p) {
  const c = { p, darts: [] };
  if (game.type === 'x01') {
    c.startRem = remaining(p);
    c.opened = !game.din || curLeg().turns.some((t) => t.p === p && t.points > 0);
    c.att = 0; c.hit = 0;
  }
  game.cur = c;
}

/* ----- X01 ----- */
function remaining(p, includeCurrent = false) {
  let r = game.start;
  for (const t of curLeg().turns) if (t.p === p) r -= t.points;
  if (includeCurrent && game.cur && game.cur.p === p) r -= game.cur.darts.reduce((a, d) => a + d.s, 0);
  return r;
}

function x01Dart(v, m, auto = false) {
  if (game.finished) return;
  const c = game.cur;
  if (!auto) snapshot();
  const rem = c.startRem - c.darts.reduce((a, d) => a + d.s, 0);
  if (!auto && game.dout && ((rem <= 40 && rem % 2 === 0) || rem === 50)) c.att++; // aufgefüllte Pfeile zählen nicht als Doppelversuch
  let s = v * m;
  if (!c.opened) { if (m === 2 && v > 0) c.opened = true; else s = 0; }
  c.darts.push({ v, m, s });
  const nr = rem - s;
  if (nr < 0 || (game.dout && nr === 1) || (nr === 0 && game.dout && m !== 2)) return x01EndTurn('bust');
  if (nr === 0) { if (game.dout) c.hit++; return x01EndTurn('checkout'); }
  if (c.darts.length === 3) return x01EndTurn('normal');
  persist(); renderGame();
}

function x01Total(t, dartsUsed) {
  const c = game.cur;
  const rem = c.startRem;
  const nr = rem - t;
  const bust = nr < 0 || (game.dout && nr === 1) || (nr === 0 && !Checkout.minDarts(rem, game.dout));
  if (!bust && nr === 0 && !dartsUsed) {
    const min = Checkout.minDarts(rem, game.dout);
    if (min === 3) return x01Total(t, 3);
    return askDarts(min, (n) => x01Total(t, n));
  }
  snapshot();
  if (!c.opened && t > 0) c.opened = true;
  c.total = t;
  c.nDarts = bust ? 3 : nr === 0 ? dartsUsed : 3;
  x01EndTurn(bust ? 'bust' : nr === 0 ? 'checkout' : 'normal');
}

function x01EndTurn(kind) {
  const c = game.cur;
  const leg = curLeg();
  const dartMode = c.total === undefined;
  const pts = dartMode ? c.darts.reduce((a, d) => a + d.s, 0) : c.total;
  const turn = {
    p: c.p,
    darts: dartMode ? c.darts.map((d) => [d.v, d.m]) : null,
    n: dartMode ? c.darts.length : c.nDarts,
    points: kind === 'bust' ? 0 : pts,
    raw: pts,
    bust: kind === 'bust',
    start: c.startRem,
    co: kind === 'checkout',
    att: dartMode ? c.att : 0, hit: dartMode ? c.hit : 0, dm: dartMode,
  };
  leg.turns.push(turn);
  const name = game.players[c.p];
  if (kind === 'bust') toast(`${name}: Überworfen!`, 'bust');
  else if (kind !== 'checkout') {
    if (pts === 180) toast('🎯 ONE HUNDRED AND EIGHTY!', 'good');
    else toast(`${name}: ${pts}`);
  }
  if (kind === 'checkout') return legWon(c.p, `Checkout ${c.startRem}`);
  nextPlayer();
}

function nextPlayer() {
  const n = game.players.length;
  beginTurn((game.cur.p + 1) % n);
  mod = 1; totalBuf = '';
  persist(); renderGame();
}

function legWon(p, info) {
  const leg = curLeg();
  leg.winner = p;
  game.legsWon[p]++;
  mod = 1; totalBuf = '';
  if (game.legsWon[p] >= game.legsToWin) {
    game.finished = true; game.winner = p; game.cur = null;
    commitStats();
    persist(); renderGame();
    showWinner();
    return;
  }
  startLeg((leg.starter + 1) % game.players.length);
  persist(); renderGame();
  toast(`Leg an ${game.players[p]}${info ? ' · ' + info : ''}`, 'good', 2200);
}

/* ----- Cricket ----- */
function crDart(v, m, auto = false) {
  if (game.finished) return;
  const c = game.cur, leg = curLeg(), p = c.p;
  if (!auto) snapshot();
  let marks = 0, gained = 0;
  if (v && CR_TARGETS.includes(v)) {
    for (let i = 0; i < m; i++) {
      marks++;
      if (leg.marks[p][v] < 3) { leg.marks[p][v]++; continue; }
      const open = game.players.map((_, i2) => i2).filter((i2) => i2 !== p && leg.marks[i2][v] < 3);
      if (!open.length) { marks--; continue; } // tot – zählt nicht als Mark
      if (game.cut) open.forEach((i2) => (leg.pts[i2] += v));
      else { leg.pts[p] += v; gained += v; }
    }
  }
  c.darts.push({ v, m, mk: marks, g: gained });
  if (crCheckWin(p)) {
    crEndTurn();
    return legWon(p);
  }
  if (c.darts.length === 3) { crEndTurn(); return nextPlayer(); }
  persist(); renderGame();
}
function crEndTurn() {
  const c = game.cur;
  const marks = c.darts.reduce((a, d) => a + d.mk, 0);
  curLeg().turns.push({ p: c.p, darts: c.darts.map((d) => [d.v, d.m]), marks, n: c.darts.length });
  if (marks >= 5) toast(`${game.players[c.p]}: ${marks} Marks!`, 'good');
}
function crCheckWin(p) {
  const leg = curLeg();
  if (!CR_TARGETS.every((t) => leg.marks[p][t] >= 3)) return false;
  const others = leg.pts.filter((_, i) => i !== p);
  if (!others.length) return true;
  return game.cut ? leg.pts[p] <= Math.min(...others) : leg.pts[p] >= Math.max(...others);
}
function crEndTurnEarly() { // "Weiter" – restliche Pfeile dieser Aufnahme als Miss
  if (game.finished || !game.cur) return;
  const c = game.cur; // nur DIESE Aufnahme auffüllen – danach beginnt eine neue (sonst Endlosschleife)
  snapshot();         // ein Undo macht das komplette "Weiter" rückgängig
  let guard = 3;
  while (game.cur === c && c.darts.length < 3 && !game.finished && guard-- > 0) {
    if (isTraining(game.type)) tDart(0, true); else if (game.type === 'cricket') crDart(0, 1, true); else x01Dart(0, 1, true);
  }
}

/* =========================================================
   Statistik
   ========================================================= */
function emptyX01() { return { games: 0, wins: 0, legs: 0, legsWon: 0, points: 0, darts: 0, f9p: 0, f9d: 0, high: 0, n180: 0, n140: 0, n100: 0, n60: 0, hiCo: 0, att: 0, hit: 0, bestLeg: 0, busts: 0 }; }
function emptyCr() { return { games: 0, wins: 0, legs: 0, legsWon: 0, marks: 0, rounds: 0, best: 0, n5: 0 }; }

/** Kennzahlen eines Spielers aus einem Spiel (live oder abgeschlossen). */
function gameStatsFor(g, p) {
  if (isTraining(g.type)) return tStatsFor(g, p);
  if (g.type === 'x01') {
    const s = emptyX01();
    for (const leg of g.legs) {
      const turns = leg.turns.filter((t) => t.p === p);
      if (!turns.length) continue;
      s.legs++;
      if (leg.winner === p) {
        s.legsWon++;
        const d = turns.reduce((a, t) => a + t.n, 0);
        if (!s.bestLeg || d < s.bestLeg) s.bestLeg = d;
      }
      turns.forEach((t, i) => {
        s.points += t.points; s.darts += t.n;
        if (i < 3) { s.f9p += t.points; s.f9d += t.n; }
        if (t.points > s.high) s.high = t.points;
        if (t.points === 180) s.n180++; else if (t.points >= 140) s.n140++; else if (t.points >= 100) s.n100++; else if (t.points >= 60) s.n60++;
        if (t.co && t.start > s.hiCo) s.hiCo = t.start;
        if (t.bust) s.busts++;
        s.att += t.att || 0; s.hit += t.hit || 0;
      });
    }
    return s;
  }
  const s = emptyCr();
  for (const leg of g.legs) {
    const turns = leg.turns.filter((t) => t.p === p);
    if (!turns.length) continue;
    s.legs++;
    if (leg.winner === p) s.legsWon++;
    for (const t of turns) {
      s.marks += t.marks; s.rounds++;
      if (t.marks > s.best) s.best = t.marks;
      if (t.marks >= 5) s.n5++;
    }
  }
  return s;
}

function commitStats() {
  const all = LS.get(KEY.stats, {});
  const kind = game.type;
  game.players.forEach((name, p) => {
    const gs = gameStatsFor(game, p);
    const rec = (all[name] = all[name] || {});
    const tpl = kind === 'x01' ? emptyX01() : kind === 'cricket' ? emptyCr() : emptyTraining(kind);
    const keys = Object.keys(tpl);
    const tgt = (rec[kind] = Object.assign(tpl, rec[kind] || {}));
    const first = tgt.games === 0;
    for (const k of keys) {
      if (k === 'games' || k === 'wins' || gs[k] === undefined) continue;
      if (['high', 'hiCo', 'best'].includes(k)) tgt[k] = first ? gs[k] : Math.max(tgt[k], gs[k]);
      else if (k === 'bestLeg' || k === 'bestDarts') { if (gs[k] && (!tgt[k] || gs[k] < tgt[k])) tgt[k] = gs[k]; }
      else tgt[k] += gs[k];
    }
    tgt.games++;
    if (game.winner === p && !game.tie) tgt.wins++;
  });
  LS.set(KEY.stats, all);
  const hist = LS.get(KEY.history, []);
  hist.unshift({
    date: Date.now(), type: kind, label: gameLabel(), players: game.players,
    winner: game.tie ? -1 : game.winner, legsWon: game.legsWon,
    summary: game.players.map((_, p) => {
      const s = gameStatsFor(game, p);
      if (isTraining(kind)) return tSummary(game, p);
      return kind === 'x01' ? { avg: s.darts ? (s.points / s.darts) * 3 : 0 } : { mpr: s.rounds ? s.marks / s.rounds : 0 };
    }),
  });
  LS.set(KEY.history, hist.slice(0, 100));
}

/* =========================================================
   UI – Allgemein
   ========================================================= */
function show(id) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + id));
  if (id === 'game') requestWakeLock(); else releaseWakeLock();
}

let toastTimer;
let flash = null; // Meldung im Spielbildschirm (inline, kein Overlay)
function renderTurnbar() { if (!game) return; if (isTraining(game.type)) renderTTurn(); else if (game.type === 'x01') renderX01Turn(); else renderCrTurn(); }
function toast(msg, kind = '', ms = 1400) {
  if (game && $('#screen-game').classList.contains('active')) {
    const f = (flash = { msg, kind });
    renderTurnbar();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { if (flash === f) { flash = null; renderTurnbar(); } }, ms);
    return;
  }
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast'), ms);
}

function openModal(html, { dismissable = true } = {}) {
  $('#modal-sheet').innerHTML = html;
  const m = $('#modal');
  m.classList.remove('hidden');
  m.onclick = (e) => { if (dismissable && e.target === m) closeModal(); };
}
function closeModal() { $('#modal').classList.add('hidden'); }

function applyTheme() {
  const r = document.documentElement;
  if (settings.theme === 'auto') delete r.dataset.theme; else r.dataset.theme = settings.theme;
  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name="theme-color"]').content = dark ? '#0f1115' : '#f3f4f6';
  $('#theme-btn').textContent = { auto: '🌓', light: '☀️', dark: '🌙' }[settings.theme];
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

let wakeLock = null;
function requestWakeLock() {
  try {
    if (!('wakeLock' in navigator) || wakeLock) return;
    navigator.wakeLock.request('screen').then((l) => { wakeLock = l; l.addEventListener('release', () => (wakeLock = null)); }).catch(() => {});
  } catch { /* nicht unterstützt */ }
}
function releaseWakeLock() {
  try { if (wakeLock) { const l = wakeLock; wakeLock = null; l.release().catch(() => {}); } } catch { /* egal */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && $('#screen-game').classList.contains('active')) requestWakeLock(); });

/* =========================================================
   UI – Setup
   ========================================================= */
function gameLabel(g = game) {
  if (g.type === 'atc') return 'Around the Clock' + (g.atcSkip ? ' (D/T springen)' : '');
  if (g.type === 'shanghai') return 'Shanghai 1–' + g.rounds;
  if (g.type === 'bobs') return "Bob's 27";
  if (g.type === 'cricket') return 'Cricket' + (g.cut ? ' Cut-Throat' : '');
  return g.start + (g.din ? ' DI' : '') + (g.dout ? ' DO' : ' SO');
}

function renderHome() {
  $$('[data-game]').forEach((b) => b.classList.toggle('on', b.dataset.game === settings.game));
  $$('#seg-input button').forEach((b) => b.classList.toggle('on', b.dataset.input === settings.inputMode));
  const g = settings.game;
  $('#opts-x01').classList.toggle('hidden', g !== '501' && g !== '301');
  $('#opts-cricket').classList.toggle('hidden', g !== 'cricket');
  $('#opts-atc').classList.toggle('hidden', g !== 'atc');
  $('#opts-shanghai').classList.toggle('hidden', g !== 'shanghai');
  $('#opts-bobs').classList.toggle('hidden', g !== 'bobs');
  $('#row-legs').classList.toggle('hidden', isTraining(g));
  $('#opt-atcskip').checked = settings.atcSkip;
  $$('#seg-rounds button').forEach((b) => b.classList.toggle('on', Number(b.dataset.rounds) === settings.shanghaiRounds));
  $('#opt-dout').checked = settings.doubleOut;
  $('#opt-din').checked = settings.doubleIn;
  $('#opt-cut').checked = settings.cutThroat;
  $('#legs-val').textContent = settings.legs;

  $('#player-list').innerHTML = settings.players.map((n, i) => `
    <div class="player-row">
      <span class="num">${i + 1}</span>
      <input type="text" value="${esc(n)}" data-pi="${i}" maxlength="16" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done">
      ${i > 0 ? `<button data-action="move-up" data-i="${i}" aria-label="nach oben">↑</button>` : '<button style="visibility:hidden">↑</button>'}
      ${settings.players.length > 1 ? `<button data-action="del-player" data-i="${i}" aria-label="entfernen">✕</button>` : ''}
    </div>`).join('');
  $('#add-player-btn').classList.toggle('hidden', settings.players.length >= 4);

  const known = LS.get(KEY.known, []).filter((k) => !settings.players.includes(k));
  $('#known-players').innerHTML = settings.players.length < 4 && known.length
    ? known.slice(0, 12).map((k) => `<button data-action="pick-known" data-name="${esc(k)}">＋ ${esc(k)}</button>`).join('')
    : '';

  const rb = $('#resume-box');
  if (game && !game.finished) {
    rb.classList.remove('hidden');
    $('#resume-text').textContent = `${gameLabel()} · ${game.players.join(', ')}`;
  } else rb.classList.add('hidden');
  applyTheme();
  $('#app-version').textContent = 'Version ' + APP_VERSION;
}

/* =========================================================
   UI – Spiel
   ========================================================= */
function renderGame() {
  if (!game) return;
  const legNo = game.legs.length;
  const sub = isTraining(game.type) ? 'Training' : `Leg ${legNo} · First to ${game.legsToWin}`;
  $('#game-title').innerHTML = `${esc(gameLabel())}<br><span class="muted">${sub}</span>`;
  if (isTraining(game.type)) renderTraining();
  else if (game.type === 'x01') { renderX01Board(); renderX01Turn(); renderX01Keypad(); }
  else { renderCrBoard(); renderCrTurn(); renderCrKeypad(); }
}

function liveAvg(p) {
  const s = gameStatsFor(game, p);
  return s.darts ? (s.points / s.darts) * 3 : NaN;
}

function renderX01Board() {
  const n = game.players.length;
  const cols = n;
  const leg = curLeg();
  $('#scoreboard').innerHTML = `<div class="sb" data-n="${n}" style="grid-template-columns:repeat(${cols},1fr)">` +
    game.players.map((name, p) => {
      const active = game.cur && game.cur.p === p;
      const rem = remaining(p, true);
      const last = [...leg.turns].reverse().find((t) => t.p === p);
      const darts = leg.turns.filter((t) => t.p === p).reduce((a, t) => a + t.n, 0) + (active ? game.cur.darts.length : 0);
      return `<div class="sb-card ${active ? 'active' : ''}">
        ${leg.starter === p ? '<span class="sb-starter" title="Anwurf"></span>' : ''}
        ${game.legsToWin > 1 ? `<span class="sb-legs">${game.legsWon[p]}</span>` : ''}
        <div class="sb-name">${esc(name)}</div>
        <div class="sb-score">${rem}</div>
        <div class="sb-meta"><span>Ø ${fmt(liveAvg(p))}</span><span>${last ? (last.bust ? '✗' : 'L ' + last.points) : 'L –'}</span>${n <= 2 ? `<span>🎯 ${darts}</span>` : ''}</div>
      </div>`;
    }).join('') + '</div>';
}

function renderX01Turn() {
  const c = game.cur;
  if (!c) { $('#turnbar').innerHTML = flash ? flashHtml() : ''; return; }
  const rem = remaining(c.p, true);
  const dartMode = game.inputMode === 'dart';
  let html = '';
  if (dartMode) {
    const slots = [0, 1, 2].map((i) => {
      const d = c.darts[i];
      return d ? `<div class="dart-slot">${dartLabel(d.v, d.m)}${d.s === 0 && d.v ? '<small>·0</small>' : ''}</div>` : `<div class="dart-slot ds-empty">${i + 1}.</div>`;
    }).join('');
    const sum = c.darts.reduce((a, d) => a + d.s, 0);
    html += `<div class="turn">${slots}<div class="dart-sum">${sum}</div></div>`;
  }
  const left = dartMode ? 3 - c.darts.length : 3;
  const opened = c.opened;
  let co = null;
  if (opened && rem <= 170) co = Checkout.best(rem, left, game.dout);
  if (flash) {
    html += flashHtml();
  } else if (co) {
    html += `<div class="checkout has"><span class="co-label">Checkout</span>${co.map((d) => `<span class="co-dart">${d}</span>`).join('')}</div>`;
  } else {
    let msg = '';
    if (!opened) msg = 'Double In – erst ein Doppel treffen';
    else if (rem <= 170 && rem > 1) {
      const any = Checkout.best(rem, 3, game.dout);
      msg = any && left < 3 ? `Kein Finish mit ${left} Pfeil${left === 1 ? '' : 'en'}` : any ? '' : 'Kein Finish möglich';
    }
    html += `<div class="checkout"><span class="co-label">${msg || game.players[c.p] + ' ist dran'}</span></div>`;
  }
  $('#turnbar').innerHTML = html;
}

function renderX01Keypad() {
  const kp = $('#keypad');
  if (game.finished) { kp.innerHTML = finishedPad(); return; }
  if (game.inputMode === 'dart') {
    let h = `<div class="kp-row" style="grid-template-columns:1fr 1fr 1fr;height:15%;min-height:48px">
      <button class="key mod-d ${mod === 2 ? 'on' : ''}" data-action="mod" data-m="2">DOUBLE</button>
      <button class="key mod-t ${mod === 3 ? 'on' : ''}" data-action="mod" data-m="3">TRIPLE</button>
      <button class="key alt" data-action="switch-input"><span class="stack">Σ<small>Summe</small></span></button>
    </div>
    <div class="kp-grid" style="grid-template-columns:repeat(5,1fr);grid-template-rows:repeat(5,1fr)">`;
    for (let i = 1; i <= 20; i++) h += `<button class="key" data-action="dart" data-v="${i}">${i}</button>`;
    h += `<button class="key alt" data-action="dart" data-v="0"><span class="stack">0<small>Miss</small></span></button>
      <button class="key ${mod === 3 ? 'disabled' : ''}" data-action="dart" data-v="25">25</button>
      <button class="key ${mod === 3 ? 'disabled' : ''}" data-action="dart" data-v="25" data-force="2"><span class="stack">50<small>Bull</small></span></button>
      <button class="key alt" data-action="undo">↶</button>
      <button class="key alt" data-action="end-turn"><span class="stack">⏭<small>Weiter</small></span></button>
    </div>`;
    kp.innerHTML = h;
  } else {
    const v = totalBuf === '' ? null : Number(totalBuf);
    const invalid = v !== null && (v > 180 || IMPOSSIBLE.has(v));
    let h = `<div class="total-display ${invalid ? 'invalid' : ''}">${v === null ? '<span class="ph">Punkte der Aufnahme</span>' : v}</div>
      <div class="kp-grid" style="grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(5,1fr)">`;
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9]) h += `<button class="key" data-action="num" data-n="${n}">${n}</button>`;
    h += `<button class="key alt" data-action="${totalBuf ? 'backspace' : 'undo'}">${totalBuf ? '⌫' : '↶'}</button>
      <button class="key" data-action="num" data-n="0">0</button>
      <button class="key ok" data-action="submit-total">OK</button>
      <button class="key alt" data-action="quick" data-n="0"><span class="stack">0<small>Miss</small></span></button>
      <button class="key alt" data-action="quick-rest"><span class="stack">Rest<small>Checkout</small></span></button>
      <button class="key alt" data-action="switch-input"><span class="stack">🎯<small>Pfeile</small></span></button>
    </div>`;
    kp.innerHTML = h;
  }
}

function finishedPad() {
  return `<div class="kp-grid" style="grid-template-rows:1fr 1fr 1fr">
    <button class="key ok" data-action="rematch">Revanche</button>
    <button class="key" data-action="show-winner">Ergebnis</button>
    <button class="key alt" data-action="back-home">Neues Spiel</button>
  </div>`;
}

function flashHtml() { return `<div class="checkout flash ${flash.kind}">${esc(flash.msg)}</div>`; }

/* ----- Cricket ----- */
const MARK = ['', '/', '✕', 'Ⓧ'];
function renderCrBoard() {
  const leg = curLeg();
  const n = game.players.length;
  const act = (p) => (game.cur && game.cur.p === p ? 'active' : '');
  let h = `<table class="cb"><thead><tr><th></th>${game.players.map((nm, p) => `<th class="${act(p)}">${game.legsToWin > 1 ? `<span style="color:var(--accent)">${game.legsWon[p]}</span> ` : ''}${esc(nm)}</th>`).join('')}</tr></thead><tbody>`;
  h += `<tr class="pts"><td class="muted small">Pkt</td>${leg.pts.map((pt, p) => `<td class="${act(p)}">${pt}</td>`).join('')}</tr>`;
  for (const t of CR_TARGETS) {
    const allClosed = leg.marks.every((m) => m[t] >= 3);
    h += `<tr><td class="tgt ${allClosed ? 'closed' : ''}">${t === 25 ? 'B' : t}</td>${leg.marks.map((m, p) => `<td class="mk ${act(p)} ${m[t] >= 3 ? 'done' : ''}">${MARK[Math.min(3, m[t])]}</td>`).join('')}</tr>`;
  }
  h += '</tbody></table>';
  $('#scoreboard').innerHTML = h;
  $('#scoreboard').style.setProperty('--n', n);
}
function renderCrTurn() {
  const c = game.cur;
  if (!c || flash) { $('#turnbar').innerHTML = flash ? flashHtml() : ''; return; }
  const slots = [0, 1, 2].map((i) => {
    const d = c.darts[i];
    return d ? `<div class="dart-slot">${d.v ? dartLabel(d.v, d.m) : '–'}</div>` : `<div class="dart-slot ds-empty">${i + 1}.</div>`;
  }).join('');
  const marks = c.darts.reduce((a, d) => a + d.mk, 0);
  const s = gameStatsFor(game, c.p);
  $('#turnbar').innerHTML = `<div class="turn">${slots}<div class="dart-sum"><span class="stack" style="display:flex;flex-direction:column;align-items:center;line-height:1">${marks} M<small class="muted" style="font-size:11px;font-weight:600">MPR ${fmt(s.rounds ? s.marks / s.rounds : NaN, 2)}</small></span></div></div>`;
}
function renderCrKeypad() {
  const kp = $('#keypad');
  if (game.finished) { kp.innerHTML = finishedPad(); return; }
  const leg = curLeg();
  const dead = (t) => leg.marks.every((m) => m[t] >= 3);
  const k = (t) => `<button class="key ${dead(t) ? 'alt' : ''}" data-action="dart" data-v="${t}">${t}</button>`;
  const h = `<div class="kp-grid" style="grid-template-columns:repeat(4,1fr);grid-template-rows:repeat(3,1fr)">
    ${k(20)}${k(19)}${k(18)}<button class="key mod-d ${mod === 2 ? 'on' : ''}" data-action="mod" data-m="2"><span class="stack">D<small>Double</small></span></button>
    ${k(17)}${k(16)}${k(15)}<button class="key mod-t ${mod === 3 ? 'on' : ''}" data-action="mod" data-m="3"><span class="stack">T<small>Triple</small></span></button>
    <button class="key ${mod === 3 ? 'disabled' : ''} ${dead(25) ? 'alt' : ''}" data-action="dart" data-v="25"><span class="stack">${mod === 2 ? '50' : '25'}<small>Bull</small></span></button>
    <button class="key alt" data-action="dart" data-v="0"><span class="stack">0<small>Miss</small></span></button>
    <button class="key alt" data-action="end-turn"><span class="stack">⏭<small>Weiter</small></span></button>
    <button class="key alt" data-action="undo">↶</button>
  </div>`;
  kp.innerHTML = h;
}

/* ----- Modals im Spiel ----- */
function askDarts(min, cb) {
  const opts = [1, 2, 3].filter((k) => k >= min);
  openModal(`<h2>Checkout! 🎯</h2><p>Mit wie vielen Pfeilen?</p>
    <div class="btns row">${opts.map((k) => `<button class="btn primary big" data-darts="${k}">${k}</button>`).join('')}</div>
    <div class="btns"><button class="btn" data-close>Abbrechen</button></div>`);
  $$('#modal-sheet [data-darts]').forEach((b) => (b.onclick = () => { closeModal(); cb(Number(b.dataset.darts)); }));
  $('#modal-sheet [data-close]').onclick = closeModal;
}

function showWinner() {
  if (!game || !game.finished) return;
  const w = game.winner;
  const x = game.type === 'x01';
  const tr = isTraining(game.type);
  const rows = tr ? '' : game.players.map((name, p) => {
    const s = gameStatsFor(game, p);
    return x
      ? `<tr><td>${p === w ? '🏆 ' : ''}${esc(name)}</td><td>${game.legsWon[p]}</td><td>${fmt(s.darts ? (s.points / s.darts) * 3 : NaN)}</td><td>${fmt(s.f9d ? (s.f9p / s.f9d) * 3 : NaN)}</td><td>${s.high}</td><td>${s.hiCo || '–'}</td><td>${s.att ? Math.round((s.hit / s.att) * 100) + '%' : '–'}</td></tr>`
      : `<tr><td>${p === w ? '🏆 ' : ''}${esc(name)}</td><td>${game.legsWon[p]}</td><td>${fmt(s.rounds ? s.marks / s.rounds : NaN, 2)}</td><td>${s.marks}</td><td>${s.best}</td></tr>`;
  }).join('');
  const head = x ? '<th>Spieler</th><th>Legs</th><th>Ø</th><th>F9</th><th>High</th><th>CO</th><th>D%</th>' : '<th>Spieler</th><th>Legs</th><th>MPR</th><th>Marks</th><th>Best</th>';
  openModal(`<div class="winner"><div class="trophy">${game.tie ? '🤝' : game.type === 'bobs' && game.players.length === 1 && curLeg().out[0] ? '🎯' : '🏆'}</div><h2>${game.tie ? 'Unentschieden!' : game.players.length === 1 ? (game.type === 'bobs' && curLeg().out[0] ? 'Ausgeschieden in Runde ' + curLeg().turns.length : game.type === 'bobs' ? 'Durchgespielt! ' + curLeg().pts[0] + ' Punkte' : 'Geschafft!') : esc(game.players[w]) + ' gewinnt!'}</h2><p>${esc(gameLabel())}</p></div>
    ${tr ? tTable(game) : `<table class="tbl"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`}
    <div class="btns"><button class="btn primary big" data-a="rematch">${tr ? 'Nochmal' : 'Revanche'}</button>
    <div class="btns row" style="margin-top:0"><button class="btn" data-a="home">Neues Spiel</button><button class="btn" data-a="stats">Statistik</button></div>
    <button class="btn" data-a="close">Schließen</button></div>`);
  $$('#modal-sheet [data-a]').forEach((b) => (b.onclick = () => {
    closeModal();
    const a = b.dataset.a;
    if (a === 'rematch') rematch();
    else if (a === 'home') { renderHome(); show('home'); }
    else if (a === 'stats') { renderStats(); show('stats'); }
  }));
}

function rematch() {
  // gleiche Einstellungen, Reihenfolge rotiert
  settings.game = game.type === 'x01' ? String(game.start) : game.type;
  if (isTraining(game.type)) { settings.atcSkip = game.atcSkip; settings.shanghaiRounds = game.rounds; }
  settings.doubleOut = game.dout; settings.doubleIn = game.din; settings.cutThroat = game.cut;
  if (!isTraining(game.type)) settings.legs = game.legsToWin;
  settings.inputMode = game.inputMode;
  settings.players = [...game.players.slice(1), game.players[0]];
  saveSettings();
  newGame(); renderGame(); show('game');
}

function gameMenu() {
  const x = game.type === 'x01' && !game.finished;
  openModal(`<h2>Menü</h2><p>${esc(gameLabel())} · ${esc(game.players.join(', '))}</p>
    <div class="menu-list">
      ${x ? `<button class="btn" data-m="input">Eingabe: ${game.inputMode === 'dart' ? 'Pfeil für Pfeil → Summe' : 'Summe → Pfeil für Pfeil'}</button>` : ''}
      <button class="btn" data-m="stats">📊 Live-Statistik</button>
      <button class="btn" data-m="home">⏸ Pausieren (zum Hauptmenü)</button>
      <button class="btn" data-m="theme">🌓 Design: ${{ auto: 'Automatisch', light: 'Hell', dark: 'Dunkel' }[settings.theme]}</button>
      ${!game.finished ? '<button class="btn danger" data-m="abort">Spiel abbrechen</button>' : ''}
      <button class="btn" data-m="close">Schließen</button>
    </div>`);
  $$('#modal-sheet [data-m]').forEach((b) => (b.onclick = () => {
    const m = b.dataset.m;
    if (m === 'input') { closeModal(); switchInput(); }
    else if (m === 'stats') liveStats();
    else if (m === 'home') { closeModal(); renderHome(); show('home'); }
    else if (m === 'theme') { cycleTheme(); gameMenu(); }
    else if (m === 'abort') {
      openModal(`<h2>Spiel abbrechen?</h2><p>Das Spiel wird nicht in die Statistik übernommen.</p>
        <div class="btns row"><button class="btn" data-x="no">Nein</button><button class="btn danger" data-x="yes">Abbrechen</button></div>`);
      $$('#modal-sheet [data-x]').forEach((bb) => (bb.onclick = () => {
        closeModal();
        if (bb.dataset.x === 'yes') { game = null; undoStack = []; LS.del(KEY.game); LS.del(KEY.undo); renderHome(); show('home'); }
      }));
    } else closeModal();
  }));
}

function liveStats() {
  if (isTraining(game.type)) {
    openModal(`<h2>Live-Statistik</h2><p>${esc(gameLabel())}</p>${tTable(game)}<div class="btns"><button class="btn" data-close>Schließen</button></div>`);
    $('#modal-sheet [data-close]').onclick = closeModal;
    return;
  }
  const x = game.type === 'x01';
  const rows = game.players.map((name, p) => {
    const s = gameStatsFor(game, p);
    return x
      ? `<tr><td>${esc(name)}</td><td>${fmt(s.darts ? (s.points / s.darts) * 3 : NaN)}</td><td>${fmt(s.f9d ? (s.f9p / s.f9d) * 3 : NaN)}</td><td>${s.high}</td><td>${s.n100 + s.n140 + s.n180}</td><td>${s.n180}</td><td>${s.att ? s.hit + '/' + s.att : '–'}</td></tr>`
      : `<tr><td>${esc(name)}</td><td>${fmt(s.rounds ? s.marks / s.rounds : NaN, 2)}</td><td>${s.marks}</td><td>${s.best}</td><td>${s.n5}</td></tr>`;
  }).join('');
  const head = x ? '<th>Spieler</th><th>Ø</th><th>F9</th><th>High</th><th>100+</th><th>180</th><th>Doppel</th>' : '<th>Spieler</th><th>MPR</th><th>Marks</th><th>Best</th><th>5M+</th>';
  openModal(`<h2>Live-Statistik</h2><p>Aktuelles Spiel</p><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>
    <div class="btns"><button class="btn" data-close>Schließen</button></div>`);
  $('#modal-sheet [data-close]').onclick = closeModal;
}

function switchInput() {
  if (game.type !== 'x01') return;
  if (game.cur && game.cur.darts.length) { toast('Erst Aufnahme beenden'); return; }
  game.inputMode = game.inputMode === 'dart' ? 'total' : 'dart';
  settings.inputMode = game.inputMode; saveSettings();
  totalBuf = ''; mod = 1;
  persist(); renderGame();
}

function cycleTheme() {
  settings.theme = { auto: 'light', light: 'dark', dark: 'auto' }[settings.theme];
  saveSettings(); applyTheme();
  toast('Design: ' + { auto: 'Automatisch', light: 'Hell', dark: 'Dunkel' }[settings.theme]);
}

/* =========================================================
   UI – Statistik
   ========================================================= */
let statsTab = 'x01';
function renderStats() {
  $$('#seg-stats button').forEach((b) => b.classList.toggle('on', b.dataset.stats === statsTab));
  const all = LS.get(KEY.stats, {});
  const body = $('#stats-body');
  const dataCard = `<div class="stat-card data-card"><h3>Datensicherung</h3>
    <p class="note" style="margin:0 0 10px">Statistiken und Verlauf als Datei sichern (z. B. in „Dateien“ oder iCloud) und bei Bedarf wiederherstellen.</p>
    <div class="btns row"><button class="btn" data-action="export">⬆︎ Sichern</button><label class="btn" for="import-file">⬇︎ Wiederherstellen</label></div></div>`;
  if (statsTab === 'training') { body.innerHTML = renderTrainingStats(all) + dataCard; return; }
  if (statsTab === 'history') {
    const hist = LS.get(KEY.history, []);
    body.innerHTML = hist.length ? `<div class="stat-card">${hist.map((h) => `
      <div class="hist"><div class="strong">${esc(h.label)} · ${new Date(h.date).toLocaleDateString('de-DE')} ${new Date(h.date).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</div>
      <div class="small">${h.players.map((n, i) => `${i === h.winner ? '🏆 ' : ''}${esc(n)} (${[isTraining(h.type) ? '' : h.legsWon[i] + ' Legs', h.summary && h.summary[i] ? histVal(h, i) : ''].filter(Boolean).join(' · ')})`).join(' · ')}</div></div>`).join('')}</div>`
      : '<div class="empty">Noch keine Spiele beendet.</div>';
    body.innerHTML += dataCard;
    return;
  }
  const names = Object.keys(all).filter((n) => all[n][statsTab]);
  if (!names.length) { body.innerHTML = '<div class="empty">Noch keine Daten. Beende ein Spiel, um Statistiken zu sammeln.</div>' + dataCard; return; }
  if (statsTab === 'x01') {
    names.sort((a, b) => avgOf(all[b].x01) - avgOf(all[a].x01));
    body.innerHTML = Charts.forType('x01') + names.map((n) => {
      const s = all[n].x01;
      return `<div class="stat-card"><h3>${esc(n)} <span class="muted">${s.wins}/${s.games} Siege · ${s.legsWon}/${s.legs} Legs</span></h3>
        <div class="stat-grid">
          ${st('3-Dart Ø', fmt(avgOf(s), 2))}${st('First 9 Ø', fmt(s.f9d ? (s.f9p / s.f9d) * 3 : NaN, 2))}${st('Doppelquote', s.att ? fmt((s.hit / s.att) * 100, 1) + '%' : '–')}
          ${st('Höchste Aufn.', s.high)}${st('Höchstes Finish', s.hiCo || '–')}${st('Bestes Leg', s.bestLeg ? s.bestLeg + ' Darts' : '–')}
          ${st('180', s.n180)}${st('140+', s.n140)}${st('100+', s.n100)}
          ${st('60+', s.n60)}${st('Darts', s.darts)}${st('Überworfen', s.busts)}
        </div></div>`;
    }).join('') + '<div class="note">Doppelquote = getroffene / geworfene Pfeile auf ein Finish-Doppel (nur bei Pfeil-für-Pfeil-Eingabe erfasst). First 9 = Schnitt der ersten drei Aufnahmen je Leg.</div>' + dataCard;
  } else {
    names.sort((a, b) => mprOf(all[b].cricket) - mprOf(all[a].cricket));
    body.innerHTML = Charts.forType('cricket') + names.map((n) => {
      const s = all[n].cricket;
      return `<div class="stat-card"><h3>${esc(n)} <span class="muted">${s.wins}/${s.games} Siege · ${s.legsWon}/${s.legs} Legs</span></h3>
        <div class="stat-grid">
          ${st('MPR', fmt(mprOf(s), 2))}${st('Marks', s.marks)}${st('Runden', s.rounds)}
          ${st('Beste Runde', s.best + ' M')}${st('5+ Marks', s.n5)}${st('Siegquote', s.games ? Math.round((s.wins / s.games) * 100) + '%' : '–')}
        </div></div>`;
    }).join('') + '<div class="note">MPR = Marks pro Runde (3 Pfeile).</div>' + dataCard;
  }
}
/* =========================================================
   Datensicherung (Export / Import)
   ========================================================= */
function exportData() {
  const data = {
    app: 'dart-scorer', format: 1, version: APP_VERSION, exported: new Date().toISOString(),
    stats: LS.get(KEY.stats, {}), history: LS.get(KEY.history, []), known: LS.get(KEY.known, []),
  };
  const json = JSON.stringify(data, null, 1);
  const d = new Date();
  const name = `dart-scorer-sicherung-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
  const blob = new Blob([json], { type: 'application/json' });
  const download = () => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Sicherung gespeichert', 'good');
  };
  let file = null;
  try { file = new File([blob], name, { type: 'application/json' }); } catch { /* alte Browser */ }
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    // iPhone: Teilen-Menü → „In Dateien sichern“, AirDrop, Mail …
    navigator.share({ files: [file], title: 'Dart Scorer Sicherung' })
      .then(() => toast('Sicherung übergeben', 'good'))
      .catch((err) => { if (!err || err.name !== 'AbortError') download(); });
  } else download();
}

function importData(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onerror = () => toast('Datei konnte nicht gelesen werden', 'bust', 2200);
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); } catch { toast('Keine gültige Sicherungsdatei', 'bust', 2200); return; }
    if (!data || data.app !== 'dart-scorer' || typeof data.stats !== 'object' || !Array.isArray(data.history)) {
      toast('Keine Dart-Scorer-Sicherung', 'bust', 2200); return;
    }
    const nP = Object.keys(data.stats).length, nG = data.history.length;
    const when = data.exported ? new Date(data.exported).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' }) : 'unbekannt';
    openModal(`<h2>Sicherung wiederherstellen?</h2>
      <p>Gesichert am ${esc(when)}: ${nP} Spieler, ${nG} Spiele im Verlauf.<br><b>Die aktuelle Statistik und der Verlauf auf diesem Gerät werden ersetzt.</b></p>
      <div class="btns row"><button class="btn" data-x="no">Abbrechen</button><button class="btn primary" data-x="yes">Wiederherstellen</button></div>`);
    $$('#modal-sheet [data-x]').forEach((bb) => (bb.onclick = () => {
      closeModal();
      if (bb.dataset.x !== 'yes') return;
      LS.set(KEY.stats, data.stats);
      LS.set(KEY.history, data.history.slice(0, 100));
      if (Array.isArray(data.known)) LS.set(KEY.known, [...new Set([...data.known, ...LS.get(KEY.known, [])])].slice(0, 30));
      renderStats(); renderHome();
      toast('Sicherung wiederhergestellt', 'good', 2000);
    }));
  };
  reader.readAsText(file);
}

function histVal(h, i) {
  const v = h.summary[i];
  if (h.type === 'x01') return 'Ø ' + fmt(v.avg);
  if (h.type === 'cricket') return 'MPR ' + fmt(v.mpr, 2);
  if (h.type === 'atc') return v.darts ? v.darts + ' Darts' : 'nicht beendet';
  return v.pts + ' Pkt';
}
const st = (l, v) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
const avgOf = (s) => (s && s.darts ? (s.points / s.darts) * 3 : 0);
const mprOf = (s) => (s && s.rounds ? s.marks / s.rounds : 0);

/* =========================================================
   Events
   ========================================================= */
document.addEventListener('click', (e) => {
  // Nachlaufenden Klick nach pointerup unterdrücken – auch wenn er schon auf einem neuen Bildschirm landet („Geisterklick“)
  if (lastDown <= lastPointerFire && performance.now() - lastPointerFire < 800 && Math.abs(e.clientX - lastPointerX) < 40 && Math.abs(e.clientY - lastPointerY) < 40) { e.preventDefault(); e.stopPropagation(); return; }
  try { onClick(e); } catch (err) { reportError(err); try { if (game && $('#screen-game').classList.contains('active')) renderGame(); } catch { /* egal */ } }
}, true); // Capture-Phase: greift vor Dialog-Buttons, Schaltern und Labels
/* Tastatur: auslösen beim Loslassen (pointerup) – unabhängig vom iOS-Klick */
let downBtn = null, lastPointerFire = 0, lastPointerX = -999, lastPointerY = -999;
let lastDown = 0; // Zeitpunkt der letzten echten Berührung
document.addEventListener('pointerdown', (e) => {
  lastDown = performance.now();
  const b = e.target.closest('#keypad button');
  downBtn = b || null;
  if (b) b.classList.add('flash');
}, { passive: true });
document.addEventListener('pointercancel', () => { if (downBtn) downBtn.classList.remove('flash'); downBtn = null; });
document.addEventListener('pointerup', (e) => {
  const b = downBtn; downBtn = null;
  if (!b) return;
  b.classList.remove('flash');
  const r = b.getBoundingClientRect();
  if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return; // weggewischt
  lastPointerFire = performance.now(); lastPointerX = e.clientX; lastPointerY = e.clientY;
  try { onClick({ target: b }); } catch (err) { reportError(err); try { renderGame(); } catch { /* egal */ } }
});

function onClick(e) {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.game) { settings.game = b.dataset.game; saveSettings(); renderHome(); return; }
  if (b.dataset.input) { settings.inputMode = b.dataset.input; saveSettings(); renderHome(); return; }
  if (b.dataset.stats) { statsTab = b.dataset.stats; renderStats(); return; }
  if (b.dataset.rounds) { settings.shanghaiRounds = Number(b.dataset.rounds); saveSettings(); renderHome(); return; }
  const a = b.dataset.action;
  if (!a) return;
  const i = Number(b.dataset.i);
  switch (a) {
    case 'cycle-theme': cycleTheme(); break;
    case 'open-stats': renderStats(); show('stats'); break;
    case 'back-home': closeModal(); renderHome(); show('home'); break;
    case 'resume': renderGame(); show('game'); break;
    case 'legs-minus': settings.legs = Math.max(1, settings.legs - 1); saveSettings(); renderHome(); break;
    case 'legs-plus': settings.legs = Math.min(11, settings.legs + 1); saveSettings(); renderHome(); break;
    case 'add-player': if (settings.players.length < 4) { settings.players.push('Spieler ' + (settings.players.length + 1)); saveSettings(); renderHome(); } break;
    case 'pick-known': if (settings.players.length < 4) { settings.players.push(b.dataset.name); saveSettings(); renderHome(); } break;
    case 'del-player': settings.players.splice(i, 1); saveSettings(); renderHome(); break;
    case 'move-up': [settings.players[i - 1], settings.players[i]] = [settings.players[i], settings.players[i - 1]]; saveSettings(); renderHome(); break;
    case 'start': startGame(); break;
    case 'reset-stats':
      openModal(`<h2>Statistik löschen?</h2><p>Alle Spielerstatistiken und der Verlauf werden unwiderruflich gelöscht.</p>
        <div class="btns row"><button class="btn" data-x="no">Abbrechen</button><button class="btn danger" data-x="yes">Löschen</button></div>`);
      $$('#modal-sheet [data-x]').forEach((bb) => (bb.onclick = () => { closeModal(); if (bb.dataset.x === 'yes') { LS.del(KEY.stats); LS.del(KEY.history); renderStats(); toast('Statistik gelöscht'); } }));
      break;
    // --- Spiel ---
    case 'game-menu': gameMenu(); break;
    case 'undo': undo(); break;
    case 'mod': { const m = Number(b.dataset.m); mod = mod === m ? 1 : m; renderGame(); break; }
    case 'dart': {
      flash = null;
      const v = Number(b.dataset.v);
      let m = b.dataset.force ? Number(b.dataset.force) : v === 0 ? 1 : mod;
      if (v === 25 && m === 3) break;
      mod = 1;
      if (game.type === 'cricket') crDart(v, m); else x01Dart(v, m);
      break;
    }
    case 'tdart': flash = null; tDart(Number(b.dataset.m)); break;
    case 'end-turn': flash = null; crEndTurnEarly(); break;
    case 'export': exportData(); break;
    case 'switch-input': switchInput(); break;
    case 'num': if (totalBuf.length < 3) { totalBuf = (totalBuf + b.dataset.n).replace(/^0+(?=\d)/, ''); renderGame(); } break;
    case 'backspace': totalBuf = totalBuf.slice(0, -1); renderGame(); break;
    case 'quick': totalBuf = ''; x01Total(Number(b.dataset.n)); break;
    case 'quick-rest': {
      const r = game.cur.startRem;
      if (!Checkout.minDarts(r, game.dout)) { toast('Kein Checkout möglich'); break; }
      totalBuf = ''; x01Total(r); break;
    }
    case 'submit-total': {
      if (totalBuf === '') { toast('Punkte eingeben'); break; }
      const v = Number(totalBuf);
      if (v > 180 || IMPOSSIBLE.has(v)) { toast(`${v} ist nicht möglich`, 'bust'); break; }
      totalBuf = '';
      x01Total(v); break;
    }
    case 'rematch': rematch(); break;
    case 'show-winner': showWinner(); break;
  }
}

document.addEventListener('input', (e) => {
  if (e.target.dataset.pi !== undefined) { settings.players[Number(e.target.dataset.pi)] = e.target.value; saveSettings(); }
});
document.addEventListener('change', (e) => {
  const id = e.target.id;
  if (id === 'opt-dout') settings.doubleOut = e.target.checked;
  else if (id === 'opt-din') settings.doubleIn = e.target.checked;
  else if (id === 'opt-cut') settings.cutThroat = e.target.checked;
  else if (id === 'opt-atcskip') settings.atcSkip = e.target.checked;
  else if (id === 'import-file') { importData(e.target.files && e.target.files[0]); e.target.value = ''; return; }
  else return;
  saveSettings();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.dataset && e.target.dataset.pi !== undefined) e.target.blur();
});

function startGame() {
  settings.players = settings.players.map((n, i) => n.trim() || 'Spieler ' + (i + 1));
  const lower = settings.players.map((n) => n.toLowerCase());
  if (new Set(lower).size !== lower.length) { toast('Spielernamen müssen verschieden sein', 'bust', 2000); return; }
  saveSettings();
  const known = LS.get(KEY.known, []);
  LS.set(KEY.known, [...new Set([...settings.players, ...known])].slice(0, 30));
  const go = () => { newGame(); renderGame(); show('game'); };
  if (game && !game.finished) {
    openModal(`<h2>Neues Spiel?</h2><p>Das laufende Spiel (${esc(gameLabel())}) wird verworfen.</p>
      <div class="btns row"><button class="btn" data-x="no">Zurück</button><button class="btn primary" data-x="yes">Neu starten</button></div>`);
    $$('#modal-sheet [data-x]').forEach((bb) => (bb.onclick = () => { closeModal(); if (bb.dataset.x === 'yes') go(); }));
  } else go();
}

/* =========================================================
   Start
   ========================================================= */
renderHome();
if (game && !game.finished) { renderGame(); show('game'); }
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
// Test-Hook
window.__ds = { Checkout, get game() { return game; } };
