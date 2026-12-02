'use strict';
/* =========================================================
   Verlaufsdiagramme (SVG, ohne Bibliothek)
   Eine Linie pro Spieler, feste Farbreihenfolge je Spieler,
   Legende + Namen am Linienende, Antippen zeigt Werte.
   ========================================================= */
const Charts = (() => {
  const METRIC = {
    x01: { key: 'avg', title: '3-Dart-Schnitt pro Spiel', digits: 1 },
    cricket: { key: 'mpr', title: 'Marks pro Runde (MPR) pro Spiel', digits: 2 },
    atc: { key: 'darts', title: 'Darts bis zum Ziel (weniger = besser)', digits: 0 },
    shanghai: { key: 'pts', title: 'Punkte pro Spiel', digits: 0 },
    bobs: { key: 'pts', title: 'Endstand pro Spiel', digits: 0 },
  };
  const MAX_GAMES = 20;
  const store = {}; // id -> Daten für Antippen

  /** Reihen aus dem Verlauf aufbauen (älteste zuerst). */
  function series(type) {
    const m = METRIC[type];
    const hist = LS.get(KEY.history, []).filter((h) => h.type === type && h.summary).reverse().slice(-MAX_GAMES);
    // Farbe folgt dem Spieler: Reihenfolge des ersten Auftretens, max. 4 Spieler (die häufigsten)
    const count = {};
    hist.forEach((h) => h.players.forEach((n) => (count[n] = (count[n] || 0) + 1)));
    const order = [];
    hist.forEach((h) => h.players.forEach((n) => { if (!order.includes(n)) order.push(n); }));
    const keep = new Set([...order].sort((a, b) => count[b] - count[a]).slice(0, 4));
    const names = order.filter((n) => keep.has(n));
    const lines = names.map((name, slot) => ({
      name, slot,
      pts: hist.map((h, x) => {
        const i = h.players.indexOf(name);
        const v = i >= 0 && h.summary[i] ? h.summary[i][m.key] : null;
        return v == null || !Number.isFinite(v) ? null : { x, v };
      }).filter(Boolean),
    })).filter((l) => l.pts.length);
    return { hist, lines, m };
  }

  function niceTicks(min, max, n = 4, minStep = 0) {
    if (min === max) { min -= 1; max += 1; }
    const raw = Math.max((max - min) / n, minStep);
    const pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = Math.max([1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw), minStep);
    const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
    const out = [];
    for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(6));
    return out;
  }

  function forType(type) {
    const { hist, lines, m } = series(type);
    if (hist.length < 2 || !lines.length) {
      return `<div class="chart-card"><div class="chart-title">${m.title}</div><div class="chart-empty">Ab 2 beendeten Spielen erscheint hier der Verlauf.</div></div>`;
    }
    const W = 340, H = 170, L = 34, R = 58, T = 10, B = 22;
    const all = lines.flatMap((l) => l.pts.map((p) => p.v));
    const ticks = niceTicks(Math.min(...all), Math.max(...all), 4, m.digits === 0 ? 1 : 0);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const nX = hist.length;
    const X = (x) => L + (nX === 1 ? (W - L - R) / 2 : (x / (nX - 1)) * (W - L - R));
    const Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    const fmtV = (v) => fmt(v, m.digits);

    let svg = '';
    for (const t of ticks) svg += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text class="axis" x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${fmtV(t)}</text>`;
    const d0 = new Date(hist[0].date), d1 = new Date(hist[nX - 1].date);
    const dd = (d) => d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    svg += `<text class="axis" x="${L}" y="${H - 4}">${dd(d0)}</text><text class="axis" x="${W - R}" y="${H - 4}" text-anchor="end">${dd(d1)}</text>`;
    svg += `<line class="cross" id="cross-${type}" x1="0" x2="0" y1="${T}" y2="${H - B}" style="display:none"/>`;
    for (const l of lines) {
      const path = l.pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
      svg += `<path class="line s${l.slot + 1}" d="${path}"/>`;
      if (l.pts.length <= 12) svg += l.pts.map((p) => `<circle class="dot s${l.slot + 1}" cx="${X(p.x).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="4"/>`).join('');
      else { const p = l.pts[l.pts.length - 1]; svg += `<circle class="dot s${l.slot + 1}" cx="${X(p.x).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="4"/>`; }
    }
    // Namen am Linienende, Überlappungen auseinanderschieben
    const ends = lines.map((l) => { const p = l.pts[l.pts.length - 1]; return { l, x: X(p.x), y: Y(p.v) }; }).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 12) ends[i].y = ends[i - 1].y + 12;
    for (const e of ends) svg += `<text class="end-label" x="${W - R + 6}" y="${e.y + 4}">${esc(e.l.name.length > 9 ? e.l.name.slice(0, 8) + '…' : e.l.name)}</text>`;

    store[type] = { hist, lines, X, fmtV, L, R, W };
    const legend = lines.length > 1 ? `<div class="legend">${lines.map((l) => `<span><i class="sw s${l.slot + 1}"></i>${esc(l.name)}</span>`).join('')}</div>` : '';
    return `<div class="chart-card">
      <div class="chart-title">${m.title}${lines.length === 1 ? ' · ' + esc(lines[0].name) : ''}</div>${legend}
      <svg class="chart" viewBox="0 0 ${W} ${H}" data-chart="${type}" role="img" aria-label="${m.title}">${svg}</svg>
      <div class="chart-tip" id="tip-${type}">Antippen für Werte · letzte ${nX} Spiele</div>
    </div>`;
  }

  /** Antippen/Ziehen im Diagramm: nächstes Spiel anzeigen */
  function onPoint(svg, clientX) {
    const type = svg.dataset.chart, s = store[type];
    if (!s) return;
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * s.W;
    let best = 0, bd = Infinity;
    s.hist.forEach((_, x) => { const d = Math.abs(s.X(x) - vx); if (d < bd) { bd = d; best = x; } });
    const h = s.hist[best];
    const cross = svg.querySelector('#cross-' + type);
    cross.setAttribute('x1', s.X(best)); cross.setAttribute('x2', s.X(best)); cross.style.display = '';
    const vals = s.lines.map((l) => { const p = l.pts.find((q) => q.x === best); return p ? `<span><i class="sw s${l.slot + 1}"></i>${esc(l.name)} <b>${s.fmtV(p.v)}</b></span>` : ''; }).filter(Boolean).join(' ');
    const d = new Date(h.date);
    document.getElementById('tip-' + type).innerHTML = `<b>Spiel ${best + 1}</b> · ${d.toLocaleDateString('de-DE')} ${d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}<br>${vals || '–'}`;
  }
  const handler = (e) => { const svg = e.target.closest && e.target.closest('svg.chart'); if (svg) onPoint(svg, e.clientX); };
  document.addEventListener('pointerdown', handler);
  document.addEventListener('pointermove', (e) => { if (e.buttons || e.pointerType === 'touch') handler(e); });

  return { forType };
})();
