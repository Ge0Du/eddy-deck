// ─────────────────────────────────────────────────────────────
//  Everything you are likely to tweak lives in this file.
// ─────────────────────────────────────────────────────────────

// The four generations. `model` paths are relative to index.html.
// `dims` are bounding-box sizes in mm, measured from the CAD (L × W × H).
export const GENERATIONS = [
  {
    id: 'g1i',
    name: 'Gen 1 iGBT',
    tech: 'Si IGBT · 1 motor',
    years: '2024 – 2025',
    car: 'NFR25',
    color: '#6f6f6f',
    model: 'models/gen1_igbt.glb',
    // Internals of _Inverter_Assembly_NFR25 (NFR25 CAD repo): boards, cold plate, DC link cap, current sensors.
    // Enclosure walls, glands and hardware left out (KEEP filter in tools/step2glb.py).
    dims: null,
  },
  {
    id: 'g2i',
    name: 'Gen 2 iGBT',
    tech: 'Si IGBT · 1 motor',
    years: 'Sep – Nov 2025',
    car: 'NFR26',
    color: '#a3a3a3',
    model: 'models/gen2_igbt.glb', // boards (Gen2_iGBT.step) on the cold plate + fittings from Rear Inverter Enclosure Assembly
    dims: null,
  },
  {
    id: 'g1s',
    name: 'Gen 1 SiC Dual',
    tech: 'SiC · 2 motors',
    years: 'Feb – Jun 2026',
    car: 'NFR26',
    color: '#d8d8d8',
    model: 'models/gen1_sic_dual.glb', // board stack (Gen1_SiC_Dual.step) on the cold plate + fittings from lance FI assem
    dims: null,
  },
  {
    id: 'g2s',
    name: 'Gen 2 SiC Dual',
    tech: 'SiC · 2 motors',
    years: 'Fall 2026 →',
    car: 'NFR27',
    color: '#e31937',
    model: 'models/gen2_sic_dual.glb',
    note: '×2 on NFR27 · boards only',
    dims: null, // filled in automatically from the model's bounding box
  },
  {
    // Not ours: a commercial dual SiC inverter of the same spec, shown in the lineup for comparison only.
    id: 'ref',
    ref: true,
    name: 'Industry reference',
    tech: 'Dual SiC · same spec',
    years: '',
    car: '',
    color: '#5c5c5c',
    model: 'models/ref_dual_sic.glb',
    note: 'packaged unit',
    dims: null,
  },
];

// Preset buttons on the skin-depth calculator (root-cause slide).
// VERIFY these: electrical frequency = rpm / 60 × pole pairs at the test speed; switching = your PWM frequency.
export const FREQ_PRESETS = [
  { label: 'f_e ≈ 500 Hz', hz: 500 },
  { label: 'f_sw = 10 kHz', hz: 10000 },
];

// Ghost car used on the placement slide (NFR25 block model from the CAD repo).
// Car frame: +Y up, +Z toward the nose, origin on the centreline at ground level. Units: mm.
export const CAR_MODEL = 'models/car_nfr25_block.glb';

// The car slide steps through the cars by year. Each car lists the inverters on it.
// The ghost chassis is the NFR25 block model for every car, so positions are approximate.
// Car frame: front axle z ≈ +765, rear axle z ≈ -765, floor y ≈ 52 (mm). yaw in degrees.
const REAR = { pos: [0, 330, -560], yaw: 90 };   // behind the main hoop, where Gen 1 IGBT sat on NFR25
const FRONT = { pos: [0, 95, 620], yaw: 0 };     // low between the front wheels, under the driver's legs
export const CARS = [
  { name: 'NFR25', years: '2024 – 25', desc: 'single rear motor',
    units: [{ gen: 'g1i', ...REAR }] },
  { name: 'NFR26', years: '2025 – 26', desc: 'front hubs + rear motor',
    units: [{ gen: 'g1s', ...FRONT }, { gen: 'g2i', ...REAR }] },
  { name: 'NFR27', years: '2026 – 27', desc: 'four hub motors',
    units: [{ gen: 'g2s', ...FRONT }, { gen: 'g2s', ...REAR, yaw: 0 }] },
];
