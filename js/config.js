// ─────────────────────────────────────────────────────────────
//  Everything you are likely to tweak lives in this file.
// ─────────────────────────────────────────────────────────────

// The four generations. `model` paths are relative to index.html.
// `dims` are bounding-box sizes in mm, measured from the CAD (L × W × H).
export const GENERATIONS = [
  {
    id: 'g1i',
    name: 'Gen 1 iGBT',
    tech: 'Si IGBT · single motor',
    years: '2024 – 2025',
    car: 'NFR25',
    color: '#7fb2e5',
    model: 'models/gen1_igbt.glb',
    // Enclosure shell only (InverterBody.STEP from the NFR25 CAD repo).
    // Swap in a full assembly export when you have one.
    note: 'enclosure shell',
    dims: [314, 146, 102],
  },
  {
    id: 'g2i',
    name: 'Gen 2 iGBT',
    tech: 'Si IGBT · single motor',
    years: 'Sep – Nov 2025',
    car: 'NFR26',
    color: '#4c8fe0',
    model: 'models/gen2_igbt.glb',
    dims: [236, 119, 62],
  },
  {
    id: 'g1s',
    name: 'Gen 1 SiC Dual',
    tech: 'SiC MOSFET · two motors',
    years: 'Feb – Jun 2026',
    car: 'NFR26',
    color: '#b89cff',
    model: 'models/gen1_sic_dual.glb',
    note: '×2 per car',
    dims: [215, 113, 62],
  },
  {
    id: 'g2s',
    name: 'Gen 2 SiC Dual',
    tech: 'SiC MOSFET · two motors',
    years: 'Fall 2026 →',
    car: 'NFR27',
    color: '#8b5cf6',
    model: 'models/gen2_sic_dual.glb',
    note: '×2 per car',
    dims: null, // filled in automatically from the model's bounding box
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

// Where each inverter sits in the car (mm, car frame above), yaw in degrees.
// The ghost car is the NFR25 block model for every generation. Positions are approximate.
//   IGBTs (single rear motor): behind the main hoop, where Gen 1 IGBT sat on NFR25
//   SiC Duals (four hub motors): two units per car —
//     front unit low between the front wheels, under the driver's legs / steering wheel
//     rear unit where the IGBTs sat
// Front axle is at z ≈ +765, rear axle at z ≈ -765, floor at y ≈ 52.
// Each entry is a list: one item per physical unit on the car.
export const PLACEMENT = {
  g1i: [{ pos: [0, 330, -560], yaw: 90 }],
  g2i: [{ pos: [0, 330, -560], yaw: 90 }],
  g1s: [{ pos: [0, 95, 620], yaw: 0 }, { pos: [0, 330, -560], yaw: 0 }],
  g2s: [{ pos: [0, 95, 620], yaw: 0 }, { pos: [0, 330, -560], yaw: 0 }],
};
