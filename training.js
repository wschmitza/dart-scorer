'use strict';
/* =========================================================
   Trainingsspiele: Around the Clock, Shanghai, Bob's 27
   Wird vor app.js geladen; nutzt dessen Funktionen erst zur Laufzeit.
   ========================================================= */

const TRAINING = ['atc', 'shanghai', 'bobs'];
const isTraining = (t) => TRAINING.includes(t);
const ATC_SEQ = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25];
const BOBS_ROUNDS = 21; // D1–D20 + Bull
const tLabel = (v) => (v === 25 ? 'Bull' : String(v));

/* ---------- Initialisierung pro Leg ---------- */
function tInitLeg(leg) {
  const n = game.players.length;
  if (game.type === 'atc') leg.pos = Array(n).fill(0);
  if (game.type === 'shanghai') leg.pts = Array(n).fill(0);
  if (game.type === 'bobs') { leg.pts = Array(n).fill(27); leg.out = Array(n).fill(false); }
}

const tTurnsOf = (p) => curLeg().turns.filter((t) => t.p === p).length;
/** aktuelle Runde (1-basiert) des Spielers */
const tRound = (p) => tTurnsOf(p) + 1;

/** Ziel des Spielers – Zahl (1–20 / 25) */
function tTarget(p) {
  const leg = curLeg();
  if (game.type === 'atc') return ATC_SEQ[Math.min(leg.pos[p], ATC_SEQ.length - 1)];
  if (game.type === 'shanghai') return Math.min(tRound(p), game.rounds);
  const r = Math.min(tRound(p), BOBS_ROUNDS);
  return r === 21 ? 25 : r;
}
const bobsValue = (t) => (t === 25 ? 50 : t * 2);

/* ---------- Pfeil ---------- */
function tDart(m, auto = false) {
  if (game.finished || !game.cur) return;
  const c = game.cur, p = c.p, leg = curLeg();
  if (!auto) snapshot();
  const tgt = tTarget(p);
  if (tgt === 25 && m === 3) m = 2;
  const d = { m, t: tgt, hit: m > 0 };

  if (game.type === 'atc') {
    if (m > 0) {
      const adv = tgt === 25 ? 1 : game.atcSkip ? m : 1;
      leg.pos[p] = Math.min(ATC_SEQ.length, leg.pos[p] + adv);
    }
    c.darts.push(d);
    if (leg.pos[p] >= ATC_SEQ.length) { tEndTurn(); return legWon(p, 'Runde komplett'); }
  } else if (game.type === 'shanghai') {
    d.s = tgt * m;
    leg.pts[p] += d.s;
    c.darts.push(d);
  } else { // bobs: m = 1 Treffer, 0 daneben
    c.darts.push(d);
  }

  if (c.darts.length === 3) return tFinishTurn();
  persist(); renderGame();
}

function tEndTurn() {
  const c = game.cur, leg = curLeg();
  const hits = c.darts.filter((d) => d.hit).length;
  const turn = { p: c.p, darts: c.darts.map((d) => d.m), n: c.darts.length, hits, tgt: c.darts[0] ? c.darts[0].t : tTarget(c.p) };
  if (game.type === 'shanghai') turn.pts = c.darts.reduce((a, d) => a + (d.s || 0), 0);
  if (game.type === 'bobs') {
    const val = bobsValue(turn.tgt);
    turn.pts = hits ? hits * val : -val;
    leg.pts[c.p] += turn.pts;
    if (leg.pts[c.p] <= 0) leg.out[c.p] = true;
  }
  leg.turns.push(turn);
  return turn;
}

function tFinishTurn() {
  const c = game.cur, p = c.p, leg = curLeg(), name = game.players[p];
  const turn = tEndTurn();
  const n = game.players.length;

  if (game.type === 'shanghai') {
    const ms = new Set(turn.darts);
    if (ms.has(1) && ms.has(2) && ms.has(3)) { turn.sh = true; return legWon(p, 'SHANGHAI!'); }
    toast(`${name}: ${turn.pts} Punkte`, turn.pts >= turn.tgt * 5 ? 'good' : '');
    const lastRound = tTurnsOf(n - 1) >= game.rounds; // letzter Spieler hat letzte Runde gespielt
    if (lastRound) return legWon(tLeader(), 'Alle Runden gespielt');
    return tNext();
  }
  if (game.type === 'bobs') {
    if (leg.out[p]) toast(`${name}: ausgeschieden (${leg.pts[p]})`, 'bust', 1800);
    else toast(`${name}: ${turn.pts > 0 ? '+' : ''}${turn.pts} → ${leg.pts[p]}`, turn.pts > 0 ? 'good' : 'bust');
    const active = game.players.map((_, i) => i).filter((i) => !leg.out[i] && tTurnsOf(i) < BOBS_ROUNDS);
    if (!active.length) return legWon(tLeader(), 'Training beendet');
    return tNext();
  }
  // atc
  toast(`${name}: ${turn.hits} Treffer`, turn.hits === 3 ? 'good' : '');
  return tNext();
}

/** nächster aktiver Spieler (Bob's 27: Ausgeschiedene / Fertige überspringen) */
function tNext() {
  const n = game.players.length, leg = curLeg();
  let p = game.cur.p;
  for (let i = 0; i < n; i++) {
    p = (p + 1) % n;
    if (game.type !== 'bobs' || (!leg.out[p] && tTurnsOf(p) < BOBS_ROUNDS)) break;
  }
  beginTurn(p);
  mod = 1;
  persist(); renderGame();
}

/** Spieler mit den meisten Punkten (bei Gleichstand der Erste) */
function tLeader() {
  const pts = curLeg().pts;
  let best = 0;
  pts.forEach((v, i) => { if (v > pts[best]) best = i; });
  game.tie = pts.length > 1 && pts.filter((v) => v === pts[best]).length > 1; // Gleichstand an der Spitze
  return best;
}

/* ---------- Statistik ---------- */
function emptyTraining(type) {
  if (type === 'atc') return { games: 0, wins: 0, throws: 0, hits: 0, finished: 0, bestDarts: 0 };
  if (type === 'shanghai') return { games: 0, wins: 0, throws: 0, hits: 0, points: 0, best: 0, shanghais: 0 };
  return { games: 0, wins: 0, throws: 0, hits: 0, total: 0, best: 0, completed: 0, rounds: 0 };
}

function tStatsFor(g, p) {
  const s = emptyTraining(g.type);
  const leg = g.legs[g.legs.length - 1];
  const turns = leg.turns.filter((t) => t.p === p);
  for (const t of turns) { s.throws += t.n; s.hits += t.hits; if (t.sh) s.shanghais++; }
  if (!g.finished && g.cur && g.cur.p === p) { s.throws += g.cur.darts.length; s.hits += g.cur.darts.filter((d) => d.hit).length; } // laufende Aufnahme
  if (g.type === 'atc') {
    const done = leg.pos[p] >= ATC_SEQ.length;
    s.finished = done ? 1 : 0;
    s.bestDarts = done ? s.throws : 0;
    s.pos = leg.pos[p];
  } else if (g.type === 'shanghai') {
    s.points = leg.pts[p]; s.best = leg.pts[p];
  } else {
    s.total = leg.pts[p]; s.best = leg.pts[p]; s.rounds = turns.length;
    s.completed = turns.length >= BOBS_ROUNDS && leg.pts[p] > 0 ? 1 : 0;
  }
  return s;
}

function tSummary(g, p) {
  const s = tStatsFor(g, p);
  if (g.type === 'atc') return { darts: s.finished ? s.throws : null, rate: s.throws ? s.hits / s.throws : 0 };
  return { pts: g.type === 'shanghai' ? s.points : s.total, rate: s.throws ? s.hits / s.throws : 0 };
}

/* ---------- Darstellung ---------- */
function renderTraining() {
  const leg = curLeg();
  const n = game.players.length;
  const t = game.type;
  // Scoreboard
  $('#scoreboard').innerHTML = `<div class="sb" data-n="${n}" style="grid-template-columns:repeat(${n},1fr)">` +
    game.players.map((name, p) => {
      const active = game.cur && game.cur.p === p;
      const s = tStatsFor(game, p);
      let big, meta;
      if (t === 'atc') {
        big = leg.pos[p] >= ATC_SEQ.length ? '✓' : tLabel(ATC_SEQ[leg.pos[p]]);
        meta = `<span>${leg.pos[p]}/21</span><span>${s.throws ? Math.round((s.hits / s.throws) * 100) : 0}%</span>`;
      } else if (t === 'shanghai') {
        big = leg.pts[p];
        meta = `<span>R ${Math.min(tTurnsOf(p) + (active ? 1 : 0), game.rounds) || '–'}/${game.rounds}</span><span>${s.throws ? Math.round((s.hits / s.throws) * 100) : 0}%</span>`;
      } else {
        big = leg.out[p] ? `<span style="color:var(--red)">${leg.pts[p]}</span>` : leg.pts[p];
        const done = tTurnsOf(p) >= BOBS_ROUNDS;
        meta = leg.out[p] ? '<span>ausgeschieden</span>' : done ? '<span>fertig ✓</span>' : `<span>Ziel ${tTarget(p) === 25 ? 'Bull' : 'D' + tTarget(p)}</span>`;
      }
      return `<div class="sb-card ${active ? 'active' : ''}">
        <div class="sb-name">${esc(name)}</div>
        <div class="sb-score">${big}</div>
        <div class="sb-meta">${meta}</div>
      </div>`;
    }).join('') + '</div>';
  renderTTurn();
  renderTKeypad();
}

function renderTTurn() {
  const c = game.cur;
  if (!c) { $('#turnbar').innerHTML = flash ? flashHtml() : ''; return; }
  const t = game.type;
  const lab = (d) => (t === 'bobs' ? (d.hit ? '✓' : '✗') : d.m === 0 ? '–' : (['', 'S', 'D', 'T'][d.m] + (d.t === 25 ? 'B' : d.t)));
  const slots = [0, 1, 2].map((i) => {
    const d = c.darts[i];
    return d ? `<div class="dart-slot">${lab(d)}</div>` : `<div class="dart-slot ds-empty">${i + 1}.</div>`;
  }).join('');
  let sum;
  if (t === 'shanghai') sum = c.darts.reduce((a, d) => a + (d.s || 0), 0);
  else sum = `${c.darts.filter((d) => d.hit).length}<small class="muted" style="font-size:11px">&nbsp;Tr.</small>`;
  let html = `<div class="turn">${slots}<div class="dart-sum">${sum}</div></div>`;
  if (flash) html += flashHtml();
  else {
    const tgt = tTarget(c.p);
    const name = esc(game.players[c.p]);
    let info;
    if (t === 'atc') info = `Ziel <span class="co-dart">${tLabel(tgt)}</span>`;
    else if (t === 'shanghai') info = `Runde ${tgt}/${game.rounds} · Ziel <span class="co-dart">${tgt}</span>`;
    else info = `Runde ${Math.min(tRound(c.p), 21)}/21 · Ziel <span class="co-dart">${tgt === 25 ? 'Bull' : 'D' + tgt}</span> <span class="co-label">±${bobsValue(tgt)}</span>`;
    html += `<div class="checkout has"><span class="co-label">${name}</span>${info}</div>`;
  }
  $('#turnbar').innerHTML = html;
}

function renderTKeypad() {
  const kp = $('#keypad');
  if (game.finished) { kp.innerHTML = finishedPad(); return; }
  const tgt = tTarget(game.cur.p);
  const L = tLabel(tgt);
  const bottom = `<button class="key alt" data-action="end-turn"><span class="stack">⏭<small>Weiter</small></span></button>
    <button class="key alt" data-action="undo">↶</button>`;
  if (game.type === 'bobs') {
    kp.innerHTML = `<div class="kp-grid" style="grid-template-columns:1fr 1fr;grid-template-rows:2fr 2fr 1fr">
      <button class="key ok" data-action="tdart" data-m="1" style="grid-column:span 2"><span class="stack">✓ Treffer<small style="color:inherit">${tgt === 25 ? 'Bull' : 'Doppel ' + tgt}</small></span></button>
      <button class="key" data-action="tdart" data-m="0" style="grid-column:span 2"><span class="stack">✗ Daneben<small>0</small></span></button>
      ${bottom}
    </div>`;
    return;
  }
  const bull = tgt === 25;
  kp.innerHTML = `<div class="kp-grid" style="grid-template-columns:repeat(3,1fr);grid-template-rows:2fr 2fr 1fr">
    <button class="key" data-action="tdart" data-m="1"><span class="stack">${bull ? '25' : L}<small>${bull ? 'Single Bull' : 'Single'}</small></span></button>
    <button class="key mod-d" data-action="tdart" data-m="2"><span class="stack">${bull ? 'Bull' : 'D' + L}<small>Double</small></span></button>
    <button class="key mod-t ${bull ? 'disabled' : ''}" data-action="tdart" data-m="3"><span class="stack">T${L}<small>Triple</small></span></button>
    <button class="key alt" data-action="tdart" data-m="0" style="grid-column:span 3"><span class="stack">✗ Daneben<small>Miss</small></span></button>
    ${bottom}<button class="key alt" data-action="game-menu">☰</button>
  </div>`;
}

/** Ergebnistabelle (Sieger-Dialog & Live-Statistik) */
function tTable(g) {
  const pct = (s) => (s.throws ? Math.round((s.hits / s.throws) * 100) + '%' : '–');
  const rows = g.players.map((name, p) => {
    const s = tStatsFor(g, p);
    const w = g.finished && g.winner === p && !g.tie && !(g.type === 'bobs' && curLeg().out[p]) ? '🏆 ' : '';
    if (g.type === 'atc') return `<tr><td>${w}${esc(name)}</td><td>${s.finished ? '✓' : s.pos + '/21'}</td><td>${s.throws}</td><td>${pct(s)}</td></tr>`;
    if (g.type === 'shanghai') return `<tr><td>${w}${esc(name)}</td><td>${s.points}</td><td>${pct(s)}</td><td>${s.shanghais ? '✓' : '–'}</td></tr>`;
    return `<tr><td>${w}${esc(name)}</td><td>${s.total}</td><td>${s.rounds}/21</td><td>${pct(s)}</td></tr>`;
  }).join('');
  const head = g.type === 'atc' ? '<th>Spieler</th><th>Stand</th><th>Darts</th><th>Treffer</th>'
    : g.type === 'shanghai' ? '<th>Spieler</th><th>Punkte</th><th>Treffer</th><th>Shanghai</th>'
      : '<th>Spieler</th><th>Punkte</th><th>Runden</th><th>Treffer</th>';
  return `<table class="tbl"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>`;
}

/** Statistik-Karten für den Reiter "Training" */
function renderTrainingStats(all) {
  const pct = (s) => (s.throws ? fmt((s.hits / s.throws) * 100, 1) + '%' : '–');
  let h = '';
  const sections = [
    ['atc', 'Around the Clock', (s) => `${st('Bestzeit', s.bestDarts ? s.bestDarts + ' Darts' : '–')}${st('Trefferquote', pct(s))}${st('Beendet', s.finished + '/' + s.games)}`],
    ['shanghai', 'Shanghai', (s) => `${st('Bestwert', s.best)}${st('Ø Punkte', s.games ? fmt(s.points / s.games, 0) : '–')}${st('Trefferquote', pct(s))}${st('Shanghais', s.shanghais)}${st('Siege', s.wins + '/' + s.games)}${st('Darts', s.throws)}`],
    ['bobs', "Bob's 27 (Doppel)", (s) => `${st('Bestwert', s.best)}${st('Ø Punkte', s.games ? fmt(s.total / s.games, 0) : '–')}${st('Doppelquote', pct(s))}${st('Durchgespielt', s.completed + '/' + s.games)}${st('Ø Runden', s.games ? fmt(s.rounds / s.games, 1) : '–')}${st('Darts', s.throws)}`],
  ];
  for (const [type, title, cells] of sections) {
    const names = Object.keys(all).filter((n) => all[n][type]);
    if (!names.length) continue;
    h += `<h2 class="sec-title">${title}</h2>` + Charts.forType(type);
    h += names.map((n) => `<div class="stat-card"><h3>${esc(n)} <span class="muted">${all[n][type].games} Spiele</span></h3><div class="stat-grid">${cells(all[n][type])}</div></div>`).join('');
  }
  return h || '<div class="empty">Noch keine Trainingsspiele beendet.</div>';
}
