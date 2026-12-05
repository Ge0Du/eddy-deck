import { Stage } from './scene.js';
import { initViz } from './viz.js';
import { GENERATIONS, CARS } from './config.js';

const slides = [...document.querySelectorAll('.slide:not([data-hidden])')];
const notesEl = document.getElementById('notes');
const progress = document.querySelector('#progress i');
const counter = document.getElementById('counter');
const maxStep = (s) => Math.max(0, ...[...s.querySelectorAll('[data-step]')].map((e) => +e.dataset.step));

let cur = 0, step = 0;
const stage = new Stage(document.getElementById('gl'), document.getElementById('labels'));

// The deck is laid out on a fixed 1600 × 900 stage, scaled to fit the window (letterboxed).
// The 3D canvas and its labels are fitted to the same rectangle so everything lines up.
const W = 1600, H = 900;
function fitStage() {
  const s = Math.min(innerWidth / W, innerHeight / H);
  const w = Math.round(W * s), h = Math.round(H * s);
  const left = Math.round((innerWidth - w) / 2), top = Math.round((innerHeight - h) / 2);
  document.documentElement.style.setProperty('--s', s);
  // the 3D layer and its labels fill the whole window (no letterbox edges); slide content stays scaled
  for (const el of [document.getElementById('gl'), document.getElementById('labels')]) {
    Object.assign(el.style, { left: '0px', top: '0px', width: innerWidth + 'px', height: innerHeight + 'px' });
  }
  void w; void h; void left; void top;
  stage.resize(innerWidth, innerHeight);
}
addEventListener('resize', fitStage);
fitStage();

// legend + volume strip, built from config
const legend = document.getElementById('carlegend');
const genById = Object.fromEntries(GENERATIONS.map((g) => [g.id, g]));
legend.innerHTML = CARS.map((c) => {
  const where = (u) => (u.pos[2] > 0 ? 'front' : 'rear');
  const chips = c.units.map((u) => `<span class="chip" style="--c:${genById[u.gen].color}"><i></i>${genById[u.gen].name}<em>${where(u)}</em></span>`).join('');
  return `<div class="row car"><div class="top"><span class="nm">${c.name}</span><span class="cr">${c.years} · ${c.desc}</span></div><div class="chips">${chips}</div></div>`;
}).join('');

// position timeline bars from their data-from / data-to months
function layoutTimeline() {
  const tl = document.getElementById('tl'); if (!tl) return;
  const m = (v) => { const [y, mo] = v.split('-').map(Number); return y * 12 + mo - 1; };
  const a = m(tl.dataset.from), b = m(tl.dataset.to), pct = (v) => ((m(v) - a) / (b - a)) * 100;
  tl.querySelectorAll('.tl-seg').forEach((el) => {
    el.style.left = pct(el.dataset.from) + '%';
    el.style.width = `calc(${pct(el.dataset.to) - pct(el.dataset.from)}% - 3px)`;
  });
  tl.querySelectorAll('.tl-lbl').forEach((el) => { el.style.left = pct(el.dataset.at) + '%'; });
  const axis = tl.querySelector('.tl-axis'); let html = '', grid = '';
  for (let k = a; k <= b; k++) {
    const x = ((k - a) / (b - a)) * 100, mo = k % 12;
    if (mo % 3 === 0) html += `<i class="tick" style="left:${x}%"></i>`;
    if (mo === 0) html += `<span class="yr" style="left:${x}%">${Math.floor(k / 12)}</span>`;
    if (mo === 0) grid += `<i class="tl-grid" style="left:calc(110px + (100% - 110px) * ${x / 100})"></i>`;
  }
  axis.innerHTML = html;
  tl.insertAdjacentHTML('afterbegin', grid);
  // "now" marker spanning both rows
  const now = document.createElement('div'); now.className = 'tl-now';
  const trackLeft = 110; // matches .tl padding-left
  now.style.left = `calc(${trackLeft}px + (100% - ${trackLeft}px) * ${pct(tl.dataset.now) / 100})`;
  now.innerHTML = '<span>now</span>';
  tl.appendChild(now);
}
layoutTimeline();
// models sit above their column on the context slide
stage.anchors = () => {
  const g = document.getElementById('gl').getBoundingClientRect();
  return [...document.querySelectorAll('#cols .col')].map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.dataset.gen, x: r.left - g.left + r.width / 2, w: r.width, top: r.top - g.top };
  });
};

function render(prevIndex) {
  slides.forEach((s, i) => {
    s.classList.toggle('active', i === cur);
    s.classList.toggle('leaving', i === prevIndex && prevIndex !== cur);
    s.querySelectorAll('[data-step]').forEach((e) => { e.classList.toggle('shown', i === cur && +e.dataset.step <= step); e.classList.toggle('current', i === cur && +e.dataset.step === step); });
  });
  if (slides[prevIndex] && prevIndex !== cur) setTimeout(() => slides[prevIndex].classList.remove('leaving'), 400);

  const s = slides[cur];
  document.body.dataset.slide = s.dataset.title || '';
  stage.set(s.dataset.scene || 'none', step);
  if (s.classList.contains('placement')) legend.querySelectorAll('.row').forEach((r, i) => r.classList.toggle('on', i === step));

  const n = slides.length;
  progress.style.width = ((cur + (maxStep(s) ? step / (maxStep(s) + 1) : 0)) / (n - 1)) * 100 + '%';
  counter.textContent = `${String(cur + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
  notesEl.textContent = s.querySelector('.notes')?.textContent.trim() || '';
  history.replaceState(null, '', `#${cur + 1}${step ? '.' + step : ''}`);
}

function go(i, st = 0) {
  const prev = cur;
  if (i !== cur) stage.resetView(); // each slide starts from its own camera
  cur = Math.max(0, Math.min(slides.length - 1, i));
  if (cur !== prev) document.querySelectorAll('video').forEach((v) => v.pause()); // stop clips when leaving a slide
  step = Math.max(0, Math.min(st, maxStep(slides[cur])));
  render(prev);
}
const next = () => (step < maxStep(slides[cur]) ? go(cur, step + 1) : go(cur + 1, 0));
const prev = () => (step > 0 ? go(cur, step - 1) : go(cur - 1, maxStep(slides[Math.max(0, cur - 1)])));

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (['ArrowRight', 'PageDown'].includes(k)) { e.preventDefault(); next(); } // PageUp/Down: presentation clickers
  else if (['ArrowLeft', 'PageUp'].includes(k)) { e.preventDefault(); prev(); }
  else if (k === 'Home') go(0);
  else if (k === 'End') go(slides.length - 1);
  else if (k === 'n' || k === 'N') document.body.classList.toggle('show-notes');
  else if (k === 'c' || k === 'C') document.body.classList.toggle('clean');
  else if (k === 'f' || k === 'F') (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen());
});
// Mouse: drag to orbit the 3D, scroll to zoom, double-click to reset. Slides only change from the keyboard.
let drag = null;
const onUI = (e) => e.target.closest('input,select,button,a,label,video');
addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || onUI(e) || !document.body.classList.contains('scene-on')) return;
  drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
  document.body.classList.add('dragging');
});
addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  stage.orbitBy((e.clientX - drag.x) / innerWidth, (e.clientY - drag.y) / innerHeight);
  drag.x = e.clientX; drag.y = e.clientY;
});
const endDrag = () => { drag = null; document.body.classList.remove('dragging'); };
addEventListener('pointerup', endDrag); addEventListener('pointercancel', endDrag);
addEventListener('wheel', (e) => {
  if (!document.body.classList.contains('scene-on') || onUI(e)) return;
  e.preventDefault(); stage.zoomBy(e.deltaY);
}, { passive: false });
addEventListener('dblclick', (e) => { if (!onUI(e)) stage.resetView(); });

// start from hash (#4 or #4.2), and follow later hash changes
function fromHash() {
  const m = location.hash.match(/^#(\d+)(?:\.(\d+))?/);
  const i = m ? +m[1] - 1 : 0, st = m && m[2] ? +m[2] : 0;
  if (i !== cur || st !== step) go(i, st);
}
addEventListener('hashchange', fromHash);
cur = -1; fromHash();
initViz();

const loader = document.getElementById('loader');
stage.load((p) => { loader.querySelector('span').textContent = `loading CAD… ${Math.round(p * 100)}%`; })
  .then(() => { loader.classList.add('done'); render(cur); })
  .catch((e) => { console.error(e); loader.querySelector('span').textContent = 'CAD failed to load'; });
