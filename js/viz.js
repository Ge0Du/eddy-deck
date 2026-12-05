// 2D canvas animations for the problem slides + the skin-depth calculator.
import { FREQ_PRESETS } from './config.js';

const TAU = Math.PI * 2;

function fit(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(devicePixelRatio, 2);
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  return { w, h, dpr };
}

// ─── Outrunner cross-section with scatter shield ───────────────────────
// Low-voltage panel spins slowly; high-voltage panel spins ~3x faster (2 A limit: voltage sets speed).
// Leakage flux from the rotor can sweeps the shield; at high speed it heats.
function drawMotor(canvas, t, mode, heat) {
  const { w, h, dpr } = fit(canvas);
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.54, R = Math.min(w, h) * 0.27;
  const hv = mode === 'hv';
  const rot = t * (hv ? 1.5 : 0.5);   // speed ∝ bus voltage at the 2 A limit
  const poles = 14;

  // shield arc (outside the rotor)
  const sR = R * 1.32, sW = R * 0.09;
  const H = hv ? heat : 0;
  for (let i = 0; i < 90; i++) {
    const a0 = Math.PI * 1.05 + (i / 90) * Math.PI * 0.9, a1 = a0 + Math.PI * 0.9 / 90 + 0.002;
    const flick = hv ? 0.75 + 0.25 * Math.sin(t * 9 + i * 0.7) * Math.sin(t * 4.3 + i * 0.31) : 1;
    const k = H * flick;
    const col = `rgb(${Math.round(80 + 147 * k)},${Math.round(80 - 55 * k)},${Math.round(84 - 29 * k)})`;
    g.beginPath(); g.arc(cx, cy, sR, a0, a1); g.lineWidth = sW; g.strokeStyle = col; g.stroke();
  }
  if (hv && H > 0.05) {
    g.save(); g.globalCompositeOperation = 'lighter';
    const grd = g.createRadialGradient(cx, cy - sR, 0, cx, cy - sR, sR * 1.1);
    grd.addColorStop(0, `rgba(227,25,55,${0.28 * H})`); grd.addColorStop(1, 'rgba(227,25,55,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // eddy loops in the shield
    for (let k = 0; k < 6; k++) {
      const a = Math.PI * 1.15 + k * 0.14 * Math.PI + Math.sin(t * 0.6 + k) * 0.02;
      const x = cx + Math.cos(a) * sR, y = cy + Math.sin(a) * sR;
      g.beginPath(); g.ellipse(x, y, sW * 0.9, sW * 0.42, a + Math.PI / 2, 0, TAU);
      g.setLineDash([4 * dpr, 4 * dpr]); g.lineDashOffset = -t * 40 * (k % 2 ? 1 : -1) * dpr;
      g.strokeStyle = `rgba(255,170,180,${0.75 * H})`; g.lineWidth = 1.4 * dpr; g.stroke();
    }
    g.setLineDash([]); g.restore();
  }
  g.font = `${11 * dpr}px "JetBrains Mono", monospace`;
  g.fillStyle = hv && H > 0.3 ? '#ff6b7d' : '#808080';
  g.textAlign = 'center';
  g.fillText('scatter shield', cx, cy - sR - sW - 8 * dpr);

  // rotor ring with alternating magnets
  const rO = R * 1.12, rI = R * 0.98;
  g.beginPath(); g.arc(cx, cy, rO + R * 0.06, 0, TAU); g.arc(cx, cy, rO, 0, TAU, true);
  g.fillStyle = '#2a2a2a'; g.fill();
  for (let i = 0; i < poles; i++) {
    const a0 = rot + (i / poles) * TAU + 0.03, a1 = rot + ((i + 1) / poles) * TAU - 0.03;
    g.beginPath(); g.arc(cx, cy, rO, a0, a1); g.arc(cx, cy, rI, a1, a0, true); g.closePath();
    g.fillStyle = i % 2 ? '#e31937' : '#8c8c8c'; g.fill();
  }
  // stator with teeth
  const st = R * 0.92;
  g.beginPath(); g.arc(cx, cy, R * 0.45, 0, TAU); g.fillStyle = '#121212'; g.fill();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.fillStyle = '#555555'; g.fillRect(R * 0.45, -R * 0.07, st - R * 0.45, R * 0.14);
    g.fillStyle = '#b8323f'; g.fillRect(R * 0.55, -R * 0.12, R * 0.25, R * 0.24); // copper
    g.restore();
  }
  // leakage flux: loops from pole to pole bulging out through the can toward the shield
  g.save();
  const lr = rO + R * 0.06;
  for (let i = 0; i < poles; i++) {
    const a0 = rot + (i / poles) * TAU, a1 = rot + ((i + 1) / poles) * TAU;
    g.beginPath();
    for (let k = 0; k <= 20; k++) {
      const u = k / 20, a = a0 + (a1 - a0) * u;
      const rr = lr + Math.sin(u * Math.PI) * (sR - sW - lr) * 0.95;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      k ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.strokeStyle = hv ? 'rgba(255,120,135,.8)' : 'rgba(210,210,210,.35)';
    g.lineWidth = 1.1 * dpr; g.stroke();
  }
  g.restore();

  // caption
  g.fillStyle = '#808080'; g.font = `${11 * dpr}px "JetBrains Mono", monospace`;
  g.fillText(hv ? 'fast: leakage flux sweeps the shield at high f' : 'slow: same leakage, low f', cx, cy + sR + 16 * dpr);
}

// ─── Root cause: plate with magnet poles sweeping underneath ───────────
function drawEddy(canvas, t) {
  const { w, h, dpr } = fit(canvas);
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  const px = w * 0.1, pw = w * 0.8, py = h * 0.18, ph = h * 0.5;
  const poleW = pw / 3.2;
  const shift = (t * 70 * dpr) % (poleW * 2);

  // magnets (under the plate, drawn as a strip below)
  const my = py + ph + h * 0.08, mh = h * 0.1;
  g.save(); g.beginPath(); g.rect(px, my, pw, mh); g.clip();
  for (let k = -2; k < 8; k++) {
    const x = px + k * poleW + shift;
    g.fillStyle = k % 2 ? '#e31937' : '#8c8c8c';
    g.fillRect(x + 2, my, poleW - 4, mh);
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `600 ${12 * dpr}px "Inter Tight", sans-serif`; g.textAlign = 'center';
    g.fillText(k % 2 ? 'S' : 'N', x + poleW / 2, my + mh / 2 + 4 * dpr);
  }
  g.restore();
  g.fillStyle = '#808080'; g.font = `${11 * dpr}px "JetBrains Mono", monospace`; g.textAlign = 'left';
  g.fillText('rotor magnets → motion', px, my + mh + 16 * dpr);

  // heat map on the plate: hottest at pole transitions (max dB/dt)
  const img = g.createLinearGradient(px, 0, px + pw, 0);
  for (let i = 0; i <= 24; i++) {
    const x = px + (i / 24) * pw;
    const ph2 = ((x - px - shift) / poleW) * Math.PI;
    const k = Math.pow(Math.abs(Math.cos(ph2)), 2) * 0.8 + 0.2 * (0.5 + 0.5 * Math.sin(t * 12 + i));
    img.addColorStop(i / 24, `rgba(${Math.round(70 + 157 * k)},${Math.round(70 - 45 * k)},${Math.round(74 - 19 * k)},${0.35 + 0.45 * k})`);
  }
  g.fillStyle = img; g.fillRect(px, py, pw, ph);
  g.strokeStyle = '#3a3a3a'; g.lineWidth = 1 * dpr; g.strokeRect(px, py, pw, ph);
  g.fillStyle = '#c4c4c4'; g.fillText('conductive shield (top view)', px, py - 10 * dpr);

  // eddy loops centred on pole edges, alternating direction
  for (let k = -1; k < 6; k++) {
    const x = px + k * poleW + shift;
    if (x < px + poleW * 0.3 || x > px + pw - poleW * 0.3) continue;
    const y = py + ph / 2, rx = poleW * 0.36, ry = ph * 0.32;
    const dir = k % 2 ? 1 : -1;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, TAU);
    g.setLineDash([6 * dpr, 6 * dpr]); g.lineDashOffset = dir * t * 50 * dpr;
    g.strokeStyle = 'rgba(255,190,198,.95)'; g.lineWidth = 1.8 * dpr; g.stroke(); g.setLineDash([]);
    // arrow head
    const a = (dir > 0 ? 1 : -1) * t * 2.5;
    const ax = x + Math.cos(a) * rx, ay = y + Math.sin(a) * ry;
    const tx = -Math.sin(a) * rx * dir, ty = Math.cos(a) * ry * dir;
    const L = Math.hypot(tx, ty);
    g.save(); g.translate(ax, ay); g.rotate(Math.atan2(ty / L, tx / L));
    g.beginPath(); g.moveTo(7 * dpr, 0); g.lineTo(-5 * dpr, -5 * dpr); g.lineTo(-5 * dpr, 5 * dpr); g.closePath();
    g.fillStyle = '#ffd0d6'; g.fill(); g.restore();
  }
  g.fillStyle = '#ff6b7d'; g.textAlign = 'right';
  g.fillText('eddy current loops → I²R heat + drag', px + pw, py - 10 * dpr);
}

// ─── Skin depth calculator ───────────────────────────────────────────
const MU0 = 4e-7 * Math.PI;
const MATS = {
  al: { rho: 3.99e-8, mur: 1, name: 'Aluminium 6061-T6' },
  steel: { rho: 1.7e-7, mur: 200, name: 'Mild steel (μr ≈ 200, assumed)' },
  ss: { rho: 7.2e-7, mur: 1.02, name: 'Stainless 304' },
};
const fmtF = (f) => (f >= 1000 ? (f / 1000).toFixed(f >= 1e4 ? 0 : 1) + ' kHz' : f.toFixed(0) + ' Hz');
const fmtL = (m) => (m >= 1e-3 ? (m * 1e3).toFixed(2) + ' mm' : (m * 1e6).toFixed(0) + ' µm');

function initSkin() {
  const mat = document.getElementById('mat'), thk = document.getElementById('thk'), fr = document.getElementById('freq');
  if (!mat) return;
  const out = { f: document.getElementById('freqv'), d: document.getElementById('delta'), r: document.getElementById('ratio'), m: document.getElementById('skinmsg') };
  // preset buttons
  const row = fr.parentElement;
  for (const p of FREQ_PRESETS) {
    const b = document.createElement('button');
    b.className = 'preset'; b.textContent = p.label;
    b.onclick = (e) => { e.stopPropagation(); fr.value = Math.log10(p.hz); upd(); };
    row.appendChild(b);
  }
  function upd() {
    const f = Math.pow(10, +fr.value), M = MATS[mat.value];
    const d = Math.sqrt((2 * M.rho) / (TAU * f * MU0 * M.mur));
    const t = (+thk.value || 1) * 1e-3;
    out.f.textContent = fmtF(f); out.d.textContent = fmtL(d); out.r.textContent = (t / d).toFixed(2);
    out.m.textContent = t / d < 1
      ? 'Shield thinner than δ: flux passes through it and loss grows roughly with f².'
      : 'Shield thicker than δ: currents crowd into a surface layer δ thick; loss keeps rising, more slowly (≈ √f).';
  }
  for (const el of [mat, thk, fr]) { el.addEventListener('input', upd); el.addEventListener('click', (e) => e.stopPropagation()); el.addEventListener('keydown', (e) => e.stopPropagation()); }
  upd();
}

export function initViz() {
  const motors = [...document.querySelectorAll('.motorviz')];
  const eddy = document.getElementById('eddyviz');
  let heat = 0, t0 = performance.now();
  const symptomSlide = motors[0]?.closest('.slide'), rcSlide = eddy?.closest('.slide');
  function frame(now) {
    requestAnimationFrame(frame);
    const t = (now - t0) / 1000;
    if (symptomSlide?.classList.contains('active')) {
      heat = Math.min(1, heat + 0.006);
      for (const c of motors) drawMotor(c, t, c.dataset.mode, heat);
    } else heat = 0;
    if (rcSlide?.classList.contains('active')) drawEddy(eddy, t);
  }
  requestAnimationFrame(frame);
  initSkin();
}
