import * as THREE from 'three';
import { GLTFLoader } from '../vendor/addons/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/addons/meshopt_decoder.module.js';
import { RoomEnvironment } from '../vendor/addons/RoomEnvironment.js';
import { GENERATIONS, CAR_MODEL, CARS } from './config.js';
import { Boards, BOARD_STEPS } from './boards.js';

const DEG = Math.PI / 180;
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

export class Stage {
  constructor(canvas, labelsEl) {
    this.canvas = canvas;
    this.labelsEl = labelsEl;
    this.state = 'none';
    this.step = 0;
    this.gens = [];
    this.clock = new THREE.Clock();
    this.t = 0;

    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.95;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;

    // key light from upper left casts the shadows; fill and rim keep the dark side readable
    const key = this.key = new THREE.DirectionalLight(0xffffff, 3.2);
    key.position.set(-500, 1100, 700);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -900, right: 900, top: 600, bottom: -600, near: 10, far: 4000 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 1.5; key.shadow.radius = 4;
    this.scene.add(key, key.target);
    const fill = new THREE.DirectionalLight(0xd8d8d8, 0.6); fill.position.set(900, 300, 400); this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffffff, 0.9); rim.position.set(-200, 500, -1000); this.scene.add(rim);

    // invisible floor that only shows the shadows
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), new THREE.ShadowMaterial({ opacity: 0, transparent: true }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.floor.position.y = 0.5;
    this.scene.add(this.floor);

    this.camera = new THREE.PerspectiveCamera(30, 1, 5, 40000);
    this.cam = { pos: new THREE.Vector3(0, 400, 1400), look: new THREE.Vector3(0, 60, 0) };
    this.camNow = { pos: this.cam.pos.clone(), look: this.cam.look.clone() };
    this.camera.position.copy(this.cam.pos);

    // floor grid for the lineup
    const grid = this.grid = new THREE.GridHelper(4000, 80, 0x262626, 0x141414);
    grid.material.transparent = true; grid.material.opacity = 0; grid.material.depthWrite = false;
    this.scene.add(grid);

    this.car = new THREE.Group(); this.car.visible = false; this.scene.add(this.car);
    this.boards = new Boards(this);
    // mouse orbit on top of each slide's own camera move
    this.user = { yaw: 0, pitch: 0, zoom: 1 };
    this.userNow = { yaw: 0, pitch: 0, zoom: 1 };
    this.carOpacity = 0;

    this.resize(innerWidth, innerHeight);
    this.loop();
  }

  orbitBy(dx, dy) {
    this.user.yaw -= dx * Math.PI * 1.6;
    // keep the total elevation (slide's camera + drag) between just under the model and straight above it
    const base = this.baseElev || 0;
    this.user.pitch = Math.max(-1.35 - base, Math.min(1.45 - base, this.user.pitch + dy * Math.PI));
  }
  zoomBy(delta) { this.user.zoom = Math.max(0.35, Math.min(2.5, this.user.zoom * Math.exp(delta * 0.0012))); }
  resetView() { this.user.yaw = 0; this.user.pitch = 0; this.user.zoom = 1; }

  // w, h: size of the stage rectangle the canvas is fitted to (see fitStage in main.js)
  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.w = w; this.h = h;
    if (this.ready && this.state === 'lineup') this.apply();
  }

  async load(onProgress) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const get = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));
    let done = 0;
    const total = GENERATIONS.length + 1;
    const tick = () => onProgress && onProgress(++done / total);

    const genJobs = GENERATIONS.map(async (g) => {
      const gltf = await get(g.model).catch((e) => { console.warn('model failed', g.model, e); return null; });
      tick();
      return gltf ? this.addGen(g, gltf.scene) : null;
    });
    const carJob = get(CAR_MODEL).then((gl) => { this.buildCar(gl.scene); tick(); })
      .catch((e) => { console.warn('car failed', e); tick(); });

    this.boards.load().catch((e) => console.warn('boards failed', e));
    this.gens = (await Promise.all(genJobs)).filter(Boolean);
    await carJob;
    this.layoutLineup();
    this.buildLabels();
    this.ready = true;
    this.apply();
  }

  // Normalise a model: centre it, lay its longest side along X, shortest side vertical, sit it on y=0.
  addGen(cfg, root) {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3()), centre = box.getCenter(new THREE.Vector3());
    root.position.sub(centre);
    const ax = [0, 1, 2].sort((a, b) => [size.x, size.y, size.z][b] - [size.x, size.y, size.z][a]); // largest → smallest
    const e = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    // new X = largest axis, new Y = smallest, new Z = middle
    const rx = e[ax[0]], ry = e[ax[2]], rz = e[ax[1]].clone();
    const m = new THREE.Matrix4().makeBasis(rx, ry, rz).transpose();
    if (m.determinant() < 0) { rz.negate(); m.makeBasis(rx, ry, rz).transpose(); }
    const orient = new THREE.Group();
    orient.add(root);
    orient.applyMatrix4(m);

    const holder = new THREE.Group();
    const spinner = new THREE.Group();
    spinner.add(orient);
    holder.add(spinner);
    const b2 = new THREE.Box3().setFromObject(holder);
    orient.position.y -= b2.min.y;
    const s = b2.getSize(new THREE.Vector3());
    cfg.dims = cfg.dims || [Math.round(s.x), Math.round(s.z), Math.round(s.y)];

    const tint = new THREE.Color(cfg.color);
    const base = cfg.ref ? new THREE.Color(0x5c5c5c) : new THREE.Color(0xb0b0b0).lerp(tint, 0.12);
    const mats = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const orig = o.material;
      const keep = orig && orig.color && (orig.color.r + orig.color.g + orig.color.b < 1.2); // keep darker CAD colours (PCB parts etc.)
      const mat = new THREE.MeshStandardMaterial({
        color: keep ? orig.color.clone().lerp(tint, 0.15) : base,
        metalness: keep ? 0.15 : 0.45, roughness: keep ? 0.65 : 0.5,
        emissive: tint, emissiveIntensity: 0, transparent: true, opacity: 0, side: THREE.DoubleSide, flatShading: true,
      });
      o.material = mat; mats.push(mat);
      o.castShadow = true; o.receiveShadow = true;
    });

    // outline box used to highlight the unit inside the car
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(s.x * 1.12, s.y * 1.25, s.z * 1.12)),
      new THREE.LineBasicMaterial({ color: tint, transparent: true, opacity: 0 }));
    outline.position.y = s.y / 2;
    holder.add(outline);

    this.scene.add(holder);
    // extra physical units (e.g. front + rear SiC Dual): clones share geometry and materials
    const most = Math.max(0, ...CARS.map((c) => c.units.filter((u) => u.gen === cfg.id).length));
    const units = Array.from({ length: Math.max(0, most - 1) }, () => {
      const h = holder.clone(true); h.visible = false; this.scene.add(h);
      return { holder: h, pos: new THREE.Vector3(), rotY: 0 };
    });
    return {
      cfg, holder, spinner, orient, mats, outline, size: s, units,
      cur: { pos: new THREE.Vector3(), rotY: 0, scale: 1, op: 0, glow: 0, line: 0 },
      tgt: { pos: new THREE.Vector3(), rotY: 0, scale: 1, op: 0, glow: 0, line: 0 },
      spin: 0,
    };
  }

  buildCar(root) {
    const faceMat = new THREE.MeshBasicMaterial({ color: 0xa6a6a6, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
    const lineMat = new THREE.LineBasicMaterial({ color: 0xb4b4b4, transparent: true, opacity: 0, depthWrite: false });
    this.carMats = { faceMat, lineMat };
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const face = new THREE.Mesh(g, faceMat); face.renderOrder = 1;
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), lineMat); edges.renderOrder = 2;
      this.car.add(face, edges);
    });
    // centre the car on x, put it on the ground
    const box = new THREE.Box3().setFromObject(this.car);
    this.carBox = box;
  }

  layoutLineup() {
    const gap = 150;
    const widths = this.gens.map((g) => g.size.x);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (this.gens.length - 1) + (this.gens.some((g) => g.cfg.ref) ? gap * 1.6 : 0);
    let x = -total / 2;
    this.gens.forEach((g, i) => {
      if (g.cfg.ref) x += gap * 1.6; // set the reference apart from our four
      g.lineup = new THREE.Vector3(x + widths[i] / 2, 0, 0);
      x += widths[i] + gap;
    });
    this.lineupWidth = total;
  }

  buildLabels() {
    this.labelsEl.innerHTML = '';
    for (const g of this.gens) {
      const el = document.createElement('div');
      el.className = 'lbl' + (g.cfg.ref ? ' ref' : '');
      el.style.setProperty('--c', g.cfg.color);
      const [L, W, H] = g.cfg.dims;
      const vol = (L * W * H) / 1e6;
      el.innerHTML = `<div class="n">${g.cfg.name}</div><div class="t">${g.cfg.tech}${g.cfg.note ? ' · ' + g.cfg.note : ''}</div><div class="d">${L} × ${W} × ${H} mm · ${vol.toFixed(2)} L</div>`;
      this.labelsEl.appendChild(el);
      g.label = el;
    }
  }

  // Put each model above its HTML column: choose a camera distance so the widest model fits its
  // column, then unproject each column centre onto the vertical plane z = 0.
  placeOnColumns() {
    const cols = (this.anchors && this.anchors()) || [];
    const byId = Object.fromEntries(cols.map((c) => [c.id, c]));
    const dir = new THREE.Vector3(0, 0.5, 1).normalize();
    const look = new THREE.Vector3(0, 75, 0);
    if (!cols.length || !cols[0].w) { // fallback: plain row
      const fit = this.lineupWidth / (2 * Math.tan((this.camera.fov * DEG) / 2) * this.camera.aspect) * 1.25;
      this.cam.pos.copy(dir).multiplyScalar(fit * 1.12); this.cam.look.copy(look);
      this.gens.forEach((g) => g.tgt.pos.copy(g.lineup));
      return;
    }
    // mm per pixel needed so every model fills at most 80% of its column
    let mmPerPx = 0;
    for (const g of this.gens) { const c = byId[g.cfg.id]; if (c) mmPerPx = Math.max(mmPerPx, g.size.x / (c.w * 0.8)); }
    const viewW = mmPerPx * this.w;
    const d = viewW / (2 * Math.tan((this.camera.fov * DEG) / 2) * this.camera.aspect);
    this.cam.pos.copy(dir).multiplyScalar(d).add(look); this.cam.look.copy(look);
    // a camera at the target pose, to unproject with
    const cam = this.camera.clone(); cam.clearViewOffset();
    cam.position.copy(this.cam.pos); cam.lookAt(look); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const origin = new THREE.Vector3(0, 0, 0).project(cam);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), ray = new THREE.Raycaster(), hit = new THREE.Vector3();
    for (const g of this.gens) {
      const c = byId[g.cfg.id]; if (!c) { g.tgt.pos.copy(g.lineup); continue; }
      ray.setFromCamera(new THREE.Vector2((c.x / this.w) * 2 - 1, origin.y), cam);
      ray.ray.intersectPlane(plane, hit);
      g.tgt.pos.set(hit.x, 0, 0);
    }
  }

  set(state, step) {
    this.state = state; this.step = step;
    if (this.ready) this.apply();
  }

  apply() {
    const { state, step } = this;
    document.body.classList.toggle('scene-on', state !== 'none');
    const n = this.gens.length;

    const boardState = state === 'stack' || state in BOARD_STEPS;
    if (boardState) this.boards.apply(state, step); else this.boards.hide();
    if (state === 'lineup') {
      this.car.visible = this.carOpacity > 0.01;
      this.carTarget = 0;
      this.gridTarget = 0.5;
      const t0 = this.t;
      this.gens.forEach((g, i) => {
        g.tgt.pos.copy(g.lineup);
        g.tgt.scale = 1; g.tgt.rotY = 0; g.tgt.op = 1; g.tgt.glow = 0; g.tgt.line = 0;
        g.spinOn = true;
        // models rise in one after another
        if (g.cur.op < 0.05) g.showAt = t0 + 0.25 + i * 0.18;
      });
      this.placeOnColumns();
    } else if (state === 'car') {
      this.car.visible = true;
      this.carTarget = 1;
      this.gridTarget = 0;
      const car = CARS[Math.min(step, CARS.length - 1)];
      const focus = new THREE.Vector3(); let count = 0;
      this.gens.forEach((g) => {
        const list = car.units.filter((u) => u.gen === g.cfg.id);
        const on = list.length > 0;
        if (on) { g.tgt.pos.set(...list[0].pos); g.tgt.rotY = (list[0].yaw || 0) * DEG; }
        g.units.forEach((u, k) => {
          const p = list[k + 1];
          u.tpos = p ? new THREE.Vector3(...p.pos) : null; u.trot = p ? (p.yaw || 0) * DEG : 0;
        });
        for (const p of list) { focus.add(new THREE.Vector3(...p.pos)); count++; }
        g.tgt.scale = 1;
        g.tgt.op = on ? 1 : 0; g.tgt.glow = on ? 0.55 : 0; g.tgt.line = on ? 1 : 0;
        g.spinOn = false;
      });
      if (count) focus.divideScalar(count); else focus.set(0, 300, 0);
      this.cam.look.copy(focus).lerp(new THREE.Vector3(0, 380, 0), 0.35);
      // look from the end the inverters are on; from the side when they span the car
      const zs = car.units.map((u) => u.pos[2]);
      const spans = Math.max(...zs) - Math.min(...zs) > 400;
      this.carOrbitBase = spans ? -0.6 : focus.z > 100 ? 0.75 : -2.35;
    } else {
      this.carTarget = 0; this.gridTarget = 0;
      this.gens.forEach((g) => { g.tgt.op = 0; g.tgt.glow = 0; g.tgt.line = 0; });
    }
    if (state === 'lineup') for (const g of this.gens) if (g.cur.op < 0.05) { g.cur.pos.copy(g.tgt.pos); g.cur.pos.y = -80; }
    this.updateLabels(true);
  }

  updateLabels() {
    const showLabels = this.state === 'lineup';
    const n = this.gens.length;
    for (const [i, g] of this.gens.entries()) {
      const vis = showLabels;
      g.label.classList.toggle('show', vis && g.cur.op > 0.6);
      if (!vis) continue;
      const p = new THREE.Vector3(0, (g.size.y + Math.max(g.size.x, g.size.z) * 0.32 + 15) * g.cur.scale, 0).add(g.cur.pos).project(this.camera); // clear of the model as it turns
      g.label.style.left = ((p.x + 1) / 2) * this.w + 'px';
      g.label.style.top = ((1 - p.y) / 2) * this.h + 'px';
    }
    void n;
  }

  loop() {
    requestAnimationFrame(() => this.loop());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.t += dt;
    if (!this.ready) return;
    const idle = this.state === 'none' && this.gens.every((g) => g.cur.op < 0.005) && this.carOpacity < 0.005 && this.boards.op < 0.01;
    if (idle) return;

    // car ghost
    if (this.state === 'car') {
      const a = this.carOrbitBase + Math.sin(this.t * 0.18) * 0.25;
      const R = 4600;
      this.cam.pos.set(Math.cos(a) * R * 0.8, 2300, Math.sin(a) * R);
    }
    this.carOpacity = damp(this.carOpacity, this.carTarget || 0, this.carTarget ? 3 : 7, dt);
    if (this.carMats) {
      this.carMats.faceMat.opacity = this.carOpacity * 0.018;
      this.carMats.lineMat.opacity = this.carOpacity * 0.4;
    }
    this.car.visible = this.carOpacity > 0.02;
    this.grid.material.opacity = damp(this.grid.material.opacity, this.gridTarget || 0, 3, dt);
    this.floor.material.opacity = this.grid.material.opacity * 1.1;
    this.renderer.shadowMap.enabled = this.state === 'lineup';
    this.boards.frame(dt, this.t);

    for (const g of this.gens) {
      const c = g.cur, t = { ...g.tgt };
      if (g.showAt && this.t < g.showAt) { t.op = 0; t.pos = c.pos; }
      c.pos.x = damp(c.pos.x, t.pos.x, 3.2, dt); c.pos.y = damp(c.pos.y, t.pos.y, 3.2, dt); c.pos.z = damp(c.pos.z, t.pos.z, 3.2, dt);
      c.op = damp(c.op, t.op, 4, dt); c.glow = damp(c.glow, t.glow, 4, dt); c.line = damp(c.line, t.line, 4, dt);
      c.scale = damp(c.scale, t.scale, 3, dt);
      if (g.spinOn) g.spin += dt * 0.35; else g.spin = damp(g.spin, Math.round(g.spin / (2 * Math.PI)) * 2 * Math.PI, 2.5, dt);
      g.holder.position.copy(c.pos);
      g.holder.rotation.y = damp(g.holder.rotation.y, t.rotY, 3, dt);
      g.spinner.rotation.y = g.spin;
      g.holder.scale.setScalar(c.scale);
      g.holder.visible = c.op > 0.003;
      for (const u of g.units) {
        const inCar = this.state === 'car' && u.tpos;
        const tp = inCar ? u.tpos : c.pos;
        u.pos.lerp(tp, 1 - Math.exp(-3.2 * dt));
        u.rotY = damp(u.rotY, inCar ? u.trot : g.holder.rotation.y, 3, dt);
        u.holder.position.copy(u.pos); u.holder.rotation.y = u.rotY;
        u.holder.children[0].rotation.y = g.spin;
        u.holder.visible = inCar && c.op > 0.003;
      }
      const pulse = this.state === 'car' ? 0.75 + 0.25 * Math.sin(this.t * 3) : 1;
      for (const m of g.mats) { m.opacity = c.op; m.depthWrite = c.op > 0.95; m.emissiveIntensity = c.glow * pulse; }
      g.outline.material.opacity = c.line * pulse;
      g.outline.visible = c.line > 0.01;
      for (const u of g.units) u.holder.children[1].visible = g.outline.visible;
    }

    // faster when changing between the lineup and the car, gentle while orbiting
    const kCam = this.state === 'car' ? 2.6 : 4;
    this.camNow.pos.lerp(this.cam.pos, 1 - Math.exp(-kCam * dt));
    this.camNow.look.lerp(this.cam.look, 1 - Math.exp(-kCam * dt));
    // apply the mouse orbit: rotate the camera around its look target, then scale the distance
    for (const k of ['yaw', 'pitch', 'zoom']) this.userNow[k] = damp(this.userNow[k], this.user[k], 10, dt);
    const look = this.camNow.look, off = this.camNow.pos.clone().sub(look);
    // orbit in spherical coordinates so up/down drag works from any slide's starting angle
    const r = off.length() || 1;
    const az = Math.atan2(off.x, off.z) + this.userNow.yaw;
    this.baseElev = Math.asin(Math.max(-1, Math.min(1, off.y / r)));
    const el = Math.max(-1.35, Math.min(1.45, this.baseElev + this.userNow.pitch));
    off.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(r);
    off.multiplyScalar(this.userNow.zoom);
    this.camera.position.copy(look).add(off);
    this.camera.lookAt(look);
    // shift the car to the right of the title/legend
    this.offX = damp(this.offX || 0, this.state === 'car' ? -this.w * 0.13 : (this.boards.shift || 0) * this.w, 4, dt);
    if (Math.abs(this.offX) > 0.5) this.camera.setViewOffset(this.w, this.h, this.offX, 0, this.w, this.h);
    else this.camera.clearViewOffset();
    this.updateLabels();
    this.renderer.render(this.scene, this.camera);
  }
}
