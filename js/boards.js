// Gen 1 SiC Dual board views: an exploded stack (system architecture) and per-board deep dives
// where each click highlights one functional block on the real CAD.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/meshopt_decoder.module.js';

const DEG = Math.PI / 180;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

// Which highlight group each click shows, in order. Names match models/sic1_parts.json and the slide's list.
export const BOARD_STEPS = {
  'power-board': { board: 'power', groups: ['fets', 'shunts', 'dividers', 'desat', 'dclink'] },
  'driver-board': { board: 'driver', groups: ['hs', 'ls', 'isense', 'vsense', 'fault'] },
  'control-board': { board: 'control', groups: ['mcu', 'resolver', 'afe', 'power', 'comms'] },
};

const STACK_LAYERS = [
  { ids: ['ctlL', 'ctlR'], lift: 150, label: 'Control ×2', sub: 'STM32F405 · resolver · CAN · analog front end' },
  { ids: ['drvL', 'drvR'], lift: 75, label: 'Gate driver ×2', sub: '6 isolated drivers · isolated V / I sense' },
  { ids: ['power'], lift: 0, label: 'Power board', sub: '2 × 3-phase SiC bridge · shared DC link' },
];

const PCB = new THREE.Color(0x1d4d3a), PART = new THREE.Color(0xb9bfca);
const ACCENT = new THREE.Color(0x222222);

// Gerber-rendered surface (mask, copper, silkscreen) laid on the top and bottom of a board.
// bb: the board's STEP bounding box {min, max}; the Gerber outline matches it, same orientation.
function surfaces(name, bb, loader) {
  const g = new THREE.Group();
  const w = bb.max[0] - bb.min[0], h = bb.max[1] - bb.min[1];
  const cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
  const mats = [];
  for (const side of ['top', 'bottom']) {
    const tex = loader.load(`models/tex/${name}_${side}.webp`);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, opacity: 0, roughness: 0.7, metalness: 0.1,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, alphaTest: 0.5 });
    mat.userData.kind = 'pcb'; mat.userData.base = mat.color.clone(); mat.userData.surface = true;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    if (side === 'top') m.position.set(cx, cy, bb.max[2] + 0.02);
    else { m.position.set(cx, cy, bb.min[2] - 0.02); m.rotation.y = Math.PI; }
    g.add(m); mats.push(mat);
  }
  return { group: g, mats };
}

export class Boards {
  constructor(stage) {
    this.stage = stage;
    this.root = new THREE.Group(); this.root.visible = false;
    stage.scene.add(this.root);
    this.op = 0; this.opT = 0;
    this.labels = [];
    this.ready = false;
  }

  async load() {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
    const get = (u) => new Promise((res, rej) => loader.load(u, res, undefined, rej));
    const [stack, drv, ctl, parts] = await Promise.all([
      get('models/sic1_stack.glb'), get('models/sic1_driver.glb'), get('models/sic1_control.glb'),
      fetch('models/sic1_parts.json').then((r) => r.json()),
    ]);
    this.parts = parts;
    this.mats = [];

    // STEP frame is Z-up; scene is Y-up. Each board lives in its own group so it can move on its own.
    const wrap = (gltf, prefix) => {
      const out = {};
      const meshes = []; gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
      meshes.forEach((o) => {
        const [id, kind, hex] = (o.name || o.parent?.name || '').split('__');
        const key = prefix || id;
        if (!out[key]) out[key] = new THREE.Group();
        // colour straight from the CAD (per face), falling back to a neutral finish
        const cad = hex ? new THREE.Color('#' + hex) : (kind === 'pcb' ? PCB.clone() : PART.clone());
        const metallic = hex && /^(b|c|d|e|f)/.test(hex) && kind !== 'pcb';
        const mat = new THREE.MeshStandardMaterial({
          color: cad, metalness: kind === 'pcb' ? 0.05 : metallic ? 0.6 : 0.25, roughness: kind === 'pcb' ? 0.7 : 0.45,
          transparent: true, opacity: 0, flatShading: true, side: THREE.DoubleSide,
        });
        mat.userData.base = mat.color.clone(); mat.userData.kind = kind;
        o.material = mat; this.mats.push(mat);
        o.castShadow = o.receiveShadow = false;
        out[key].add(o);
      });
      return out;
    };

    // ── exploded stack ──
    this.stack = new THREE.Group();
    const sb = wrap(stack);
    const allMin = new THREE.Vector3(1e9, 1e9, 1e9), allMax = new THREE.Vector3(-1e9, -1e9, -1e9);
    for (const b of Object.values(parts.stack.boards)) { allMin.min(new THREE.Vector3(...b.min)); allMax.max(new THREE.Vector3(...b.max)); }
    const c = allMin.clone().add(allMax).multiplyScalar(0.5);
    this.stackLayers = STACK_LAYERS.map((L) => {
      const g = new THREE.Group();
      for (const id of L.ids) if (sb[id]) g.add(sb[id]);
      const inner = new THREE.Group(); inner.add(g);
      inner.rotation.x = -Math.PI / 2; // Z-up → Y-up
      g.position.set(-c.x, -c.y, -c.z);
      const holder = new THREE.Group(); holder.add(inner);
      this.stack.add(holder);
      return { ...L, holder, y: 0 };
    });
    this.root.add(this.stack);

    // ── single boards for the deep dives ──
    this.single = {};
    const mk = (id, groupMap, bb) => {
      const g = new THREE.Group(); for (const m of Object.values(groupMap)) g.add(m);
      const b = parts[id].board;
      const cc = new THREE.Vector3(...b.min).add(new THREE.Vector3(...b.max)).multiplyScalar(0.5);
      g.position.set(-cc.x, -cc.y, -cc.z);
      const inner = new THREE.Group(); inner.add(g); inner.rotation.x = -Math.PI / 2;
      const holder = new THREE.Group(); holder.add(inner); holder.visible = false;
      this.root.add(holder);
      this.single[id] = { holder, frame: g, size: new THREE.Vector3(...b.max).sub(new THREE.Vector3(...b.min)), bb };
    };
    // power board: take only the power layer from the stack file (a separate copy)
    const powerOnly = wrap(await get('models/sic1_stack.glb'));
    for (const k of Object.keys(powerOnly)) if (k !== 'power') delete powerOnly[k];
    mk('power', powerOnly);
    mk('driver', wrap(drv, 'driver'));
    mk('control', wrap(ctl, 'control'));

    // real board surfaces from the Gerbers
    const tl = new THREE.TextureLoader();
    for (const id of ['power', 'driver', 'control']) {
      const { group, mats } = surfaces(id, parts[id].board, tl);
      this.single[id].frame.add(group); this.mats.push(...mats);
    }
    // the power board in the exploded stack shares the same frame
    { const { group, mats } = surfaces('power', parts.power.board, tl); sb.power.add(group); this.mats.push(...mats); }

    // highlight boxes (drawn on top, so bottom-side parts show through the board)
    this.hl = new THREE.Group(); this.root.add(this.hl);
    this.hlMatFill = new THREE.MeshBasicMaterial({ color: ACCENT, transparent: true, opacity: 0, depthTest: false });
    this.hlMatLine = new THREE.LineBasicMaterial({ color: 0x333333, transparent: true, opacity: 0, depthTest: false });
    this.hlOp = 0;

    this.ready = true;
    if (this.pending) this.apply(...this.pending);
  }

  // state: 'stack' | 'power-board' | 'driver-board' | 'control-board'
  apply(state, step) {
    if (!this.ready) { this.pending = [state, step]; return; }
    this.state = state; this.step = step;
    this.opT = 1;
    const st = this.stage;
    if (state === 'stack') {
      this.stack.visible = true;
      for (const s of Object.values(this.single)) s.holder.visible = false;
      this.setHighlight(null);
      st.cam.look.set(0, 95, 0);
      this.orbit = { r: 640, h: 380, base: 0.65 };
      this.shift = 0.2; // push the 3D to the left half of the slide
      this.explodeAt = st.t;
      for (const m of this.mats) m.color.copy(m.userData.base);
      this.clearLabels();
    } else {
      const cfg = BOARD_STEPS[state];
      this.stack.visible = false;
      for (const [id, s] of Object.entries(this.single)) s.holder.visible = id === cfg.board;
      const s = this.single[cfg.board];
      const gname = null; // all blocks open at once; no single-group highlight
      this.setHighlight(gname ? { board: cfg.board, group: gname } : null);
      // camera: whole board stays in frame; nudge toward the active block
      const span = Math.max(s.size.x, s.size.y);
      const r = span * 2.8;
      const focus = this.hlBox ? this.hlLocal.clone().multiplyScalar(0.3) : new THREE.Vector3();
      if (this.flip) focus.set(focus.x, -focus.y, -focus.z);
      st.cam.look.copy(focus);
      this.orbit = { r: r * 0.5, h: r * 0.98, base: -1.25, focus };
      this.shift = 0.25;
      this.clearLabels();
      for (const m of this.mats) m.color.copy(m.userData.base);
    }
  }

  setHighlight(sel) {
    if (this.hlNode) this.hlNode.removeFromParent();
    this.hlNode = null; this.hlBox = null; this.flip = false;
    if (!sel) return;
    const s = this.single[sel.board];
    const boxes = this.parts[sel.board].groups[sel.group] || [];
    const frame = new THREE.Group(); frame.position.copy(s.frame.position); // same transform as the board geometry
    const inner = new THREE.Group(); inner.rotation.x = -Math.PI / 2; inner.add(frame);
    let zs = 0;
    for (const b of boxes) {
      const mn = new THREE.Vector3(...b.min), mx = new THREE.Vector3(...b.max);
      const size = mx.clone().sub(mn).addScalar(1.2), c = mn.clone().add(mx).multiplyScalar(0.5);
      const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
      const fill = new THREE.Mesh(geo, this.hlMatFill); fill.position.copy(c); fill.renderOrder = 10;
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(geo), this.hlMatLine); line.position.copy(c); line.renderOrder = 11;
      frame.add(fill, line);
      zs += c.z;
    }
    s.holder.add(inner);
    this.hlNode = inner;
    // centre of the group in the board's (unflipped) local frame
    s.holder.updateMatrixWorld(true);
    const lb = new THREE.Box3();
    inner.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); lb.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    const savedRot = s.holder.rotation.x;
    this.hlLocal = lb.getCenter(new THREE.Vector3());
    if (Math.abs(savedRot) > 1) this.hlLocal.set(this.hlLocal.x, -this.hlLocal.y, -this.hlLocal.z);
    this.hlBox = lb;
    // mostly on the underside? flip the board over to show it
    const boardZ = (this.parts[sel.board].board.min[2] + this.parts[sel.board].board.max[2]) / 2;
    this.flip = boxes.length > 0 && zs / boxes.length < boardZ;
    this.hlOp = 0;
  }

  buildStackLabels() {
    this.clearLabels();
    for (const L of this.stackLayers) {
      const el = document.createElement('div');
      el.className = 'lbl stack-lbl';
      el.innerHTML = `<div class="n">${L.label}</div><div class="t">${L.sub}</div>`;
      this.stage.labelsEl.appendChild(el);
      this.labels.push({ el, L });
    }
  }
  clearLabels() { for (const l of this.labels) l.el.remove(); this.labels = []; }

  hide() {
    this.opT = 0;
    this.clearLabels();
    this.shift = 0;
  }

  frame(dt, t) {
    if (!this.ready) return;
    this.op = damp(this.op, this.opT, 4, dt);
    this.root.visible = this.op > 0.01;
    if (!this.root.visible) return;
    for (const m of this.mats) { m.opacity = this.op; m.depthWrite = this.op > 0.95; }
    const st = this.stage;
    if (this.opT && this.orbit) {
      const a = this.orbit.base + Math.sin(t * 0.15) * 0.18;
      const f = this.orbit.focus || st.cam.look;
      st.cam.pos.set(f.x + Math.cos(a) * this.orbit.r, f.y + this.orbit.h, f.z + Math.sin(a) * this.orbit.r);
    }
    if (this.state === 'stack' && this.opT) {
      const k = Math.min(1, Math.max(0, (t - this.explodeAt - 0.4) / 1.2));
      const e = k * k * (3 - 2 * k);
      for (const L of this.stackLayers) {
        L.holder.position.y = L.lift * e;
        L.holder.rotation.y = t * 0.08;
      }
      for (const { el, L } of this.labels) {
        const p = new THREE.Vector3(170, L.holder.position.y + 10, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0).project(st.camera);
        el.style.left = ((p.x + 1) / 2) * st.w + 'px';
        el.style.top = ((1 - p.y) / 2) * st.h + 'px';
        el.classList.toggle('show', e > 0.7);
      }
    }
    // flip boards over for underside blocks
    for (const [id, sb] of Object.entries(this.single || {})) {
      const want = this.state in BOARD_STEPS && BOARD_STEPS[this.state].board === id && this.flip ? Math.PI : 0;
      sb.holder.rotation.x = damp(sb.holder.rotation.x, want, 3, dt);
    }
    // highlighted group: dim everything else on the board, pulse the boxes
    const on = this.hlBox && this.opT ? 1 : 0;
    this.hlOp = damp(this.hlOp, on, 4, dt);
    const pulse = 0.75 + 0.25 * Math.sin(t * 3.2);
    this.hlMatFill.opacity = 0.32 * this.hlOp * pulse;
    this.hlMatLine.opacity = 0.95 * this.hlOp;
    for (const m of this.mats) {
      if (m.userData.kind === 'pcb') continue;
      m.color.copy(m.userData.base).multiplyScalar(1 - 0.55 * this.hlOp);
    }
  }
}
