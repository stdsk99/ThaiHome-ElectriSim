// catalog.js — รายการอุปกรณ์ทั้งหมด (ข้อมูลล้วน ไม่มีโค้ดหน้าจอ)
// ไฟล์นี้ถูกใช้ทั้งในหน้าเว็บและใน Node.js (Unit Test) จึงห้ามอ้างถึง window/document

export const GRID = 20;          // ระยะตารางกริด (px)
export const MOD = 40;           // ความกว้าง 1 โมดูลราง DIN (px)
export const V_NOMINAL = 220;    // แรงดันระบบ 1 เฟส (V)

// ---------- ค่าคงที่ของแกนจำลอง (ช่วง 2) ----------
export const RHO_CU = 0.0225;        // สภาพต้านทานทองแดงที่อุณหภูมิใช้งาน (Ω·mm²/m)
export const R_LINK = 0.001;         // ความต้านทานหน้าสัมผัส/บัสบาร์ภายในอุปกรณ์ (Ω)
export const R_SUPPLY_EARTH = 1;     // ดินฝั่งหม้อแปลงการไฟฟ้า ต่อกับ N (Ω)
export const Z_SUPPLY = 0.2;         // อิมพีแดนซ์ระบบจ่ายไฟถึงมิเตอร์ ใช้ประมาณกระแสลัดวงจร (Ω)
export const LEAK_A = 0.035;         // ปุ่มจำลองไฟรั่ว 35 mA
export const DEFAULT_WIRE = { type: 'L', size: 2.5, length: 10 };
// เบรกเกอร์ตัดทันที (Magnetic) เมื่อกระแส ≥ จำนวนเท่าของ In: Curve B = 5 เท่า, Curve C = 10 เท่า
export function magMultiple(c) { return c.props.curve === 'B' ? 5 : 10; }
// กระแสสูงสุดของมิเตอร์ เช่น 15(45)A → 45 A
export function meterMaxA(m) { const r = /\((\d+)\)/.exec(String(m.props.rating)); return r ? Number(r[1]) : Infinity; }

// ---------- สายไฟ (สีตามมาตรฐาน วสท.) ----------
export const WIRE_TYPES = {
  L:   { label: 'L เฟส (น้ำตาล)',            color: '#8b4513' },
  N:   { label: 'N นิวทรัล (ฟ้า)',            color: '#1e6fd9' },
  G:   { label: 'G ดิน (เขียว-เหลือง)',        color: '#1f9d3a', stripe: '#f2c500' },
  SWG: { label: 'SW / Traveler (เทา)',       color: '#8a8a8a' },
  SWB: { label: 'SW / Traveler (ดำ)',        color: '#222222' },
};
export const WIRE_SIZES = [1.5, 2.5, 4, 6, 10, 16];

// ค่า Iz โดยประมาณ สายแกนเดี่ยว IEC 01 เดินร้อยท่อ อุณหภูมิแวดล้อม ~40°C (ช่วง ต่ำ–สูง, A)
export const WIRE_IZ = {
  1.5: [14, 15], 2.5: [20, 21], 4: [27, 28], 6: [34, 36], 10: [46, 50], 16: [61, 68],
};
export const IZ_NOTE =
  'ค่า Iz เป็นค่าโดยประมาณสำหรับสายแกนเดี่ยว IEC 01 เดินร้อยท่อ อุณหภูมิแวดล้อมประมาณ 40°C ' +
  'ยังไม่ได้เทียบกับตารางของ วสท. ฉบับทางการ ควรตรวจกับตารางจริงก่อนใช้ออกแบบงานจริง';

// ---------- ตัวช่วย ----------
const opts = (arr) => arr.map((v) => ({ value: v, label: String(v) }));
const chain = (ids) => ids.slice(1).map((id, i) => [ids[i], id]);

// ขั้วของอุปกรณ์ราง DIN
const T1P = [
  { id: 'L_in', x: 0, y: -60, kind: 'L', label: 'L เข้า' },
  { id: 'L_out', x: 0, y: 60, kind: 'L', label: 'L ออก' },
];
const T2P = [
  { id: 'L_in', x: -20, y: -60, kind: 'L', label: 'L เข้า' },
  { id: 'N_in', x: 20, y: -60, kind: 'N', label: 'N เข้า' },
  { id: 'L_out', x: -20, y: 60, kind: 'L', label: 'L ออก' },
  { id: 'N_out', x: 20, y: 60, kind: 'N', label: 'N ออก' },
];
const box = (w, h) => ({ x: -w / 2, y: -h / 2, w, h });

// ไฟรั่ว/ลัดวงจร เก็บใน state.fault (กดปุ่มในแผง Properties): shortLN, shortLG, leak (35 mA L→G)

// โหลดสำเร็จรูป
export const LOAD_KINDS = {
  air:     { label: 'แอร์',            W: 1200, PF: 0.9 },
  heater:  { label: 'เครื่องทำน้ำอุ่น',  W: 4500, PF: 1.0 },
  pump:    { label: 'ปั๊มน้ำ',          W: 750,  PF: 0.8 },
  general: { label: 'โหลดทั่วไป',       W: 1000, PF: 1.0 },
};

// ---------- นิยามอุปกรณ์ ----------
// terms(props)       : ขั้วต่อ (พิกัดสัมพัทธ์กับจุดยึดของอุปกรณ์ หน่วย px)
// links(comp)        : คู่ขั้วที่ต่อถึงกันภายในอุปกรณ์ ณ สถานะปัจจุบัน (ความต้านทาน ≈ 0)
// loads(comp)        : โหลดที่ต่อคร่อมขั้ว {a, b, P(W), PF}
// protect            : ความสามารถป้องกัน { oc: ตัดกระแสเกิน/ลัดวงจร, rcd: ตัดไฟรั่ว }
// din                : จำนวนโมดูลบนราง DIN (0 = ไม่ใช่อุปกรณ์ราง)
export const DEFS = {
  meter: {
    name: 'มิเตอร์ไฟ 1 เฟส 220V', group: 'แหล่งจ่าย & โครงสร้าง', din: 0, prefix: 'M',
    props: { rating: { label: 'ขนาดมิเตอร์', type: 'select', options: opts(['5(15)A', '15(45)A', '30(100)A']), default: '15(45)A' } },
    state: { blown: false },
    box: () => box(120, 140),
    terms: () => [
      { id: 'L_out', x: -20, y: 80, kind: 'L', label: 'L ออก' },
      { id: 'N_out', x: 20, y: 80, kind: 'N', label: 'N ออก' },
    ],
    links: () => [],
    loads: () => [],
    source: true,
  },
  earth_rod: {
    name: 'หลักดิน (Earth Rod)', group: 'แหล่งจ่าย & โครงสร้าง', din: 0, prefix: 'E',
    props: { R: { label: 'ความต้านทานดิน (Ω)', type: 'number', min: 0.5, max: 200, step: 0.5, default: 5 } },
    state: {},
    box: () => ({ x: -30, y: -30, w: 60, h: 80 }),
    terms: () => [{ id: 'E', x: 0, y: -40, kind: 'G', label: 'หลักดิน' }],
    links: () => [], loads: () => [],
    earth: true,
  },
  consumer_unit: {
    name: 'ตู้ Consumer Unit (ราง DIN)', group: 'แหล่งจ่าย & โครงสร้าง', din: 0, prefix: 'CU',
    anchor: 'topleft', noRotate: true,
    props: { slots: { label: 'จำนวนช่อง', type: 'select', options: opts([4, 6, 8, 12, 14]), default: 8 } },
    state: {},
    box: (p) => ({ x: 0, y: 0, w: cuWidth(p.slots), h: 400 }),
    terms: (p) => {
      const n = Number(p.slots) + 1, t = [];
      for (let i = 0; i < n; i++) t.push({ id: 'N' + (i + 1), x: 40 + i * 40, y: 300, kind: 'N', label: 'บาร์ N' });
      for (let i = 0; i < n; i++) t.push({ id: 'G' + (i + 1), x: 40 + i * 40, y: 360, kind: 'G', label: 'บาร์ G' });
      return t;
    },
    links: (c) => {
      const n = Number(c.props.slots) + 1, N = [], G = [];
      for (let i = 1; i <= n; i++) { N.push('N' + i); G.push('G' + i); }
      return [...chain(N), ...chain(G)];
    },
    loads: () => [],
  },
  junction: {
    name: 'ตัวแยกสาย Junction/Wago', group: 'แหล่งจ่าย & โครงสร้าง', din: 0, prefix: 'J',
    props: { ways: { label: 'จำนวนช่อง', type: 'select', options: opts([3, 5]), default: 3 } },
    state: {},
    box: (p) => box(Number(p.ways) * 20 + 20, 40),
    terms: (p) => {
      const n = Number(p.ways), t = [];
      for (let i = 0; i < n; i++) t.push({ id: 'P' + (i + 1), x: (i - (n - 1) / 2) * 20, y: 0, kind: 'any', label: 'ช่อง ' + (i + 1) });
      return t;
    },
    links: (c) => {
      const ids = []; for (let i = 1; i <= Number(c.props.ways); i++) ids.push('P' + i);
      return chain(ids);
    },
    loads: () => [],
  },

  // ---------- ป้องกัน & วัดค่าหน้าตู้ ----------
  main_breaker: {
    name: 'เมนเบรกเกอร์ 2P', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'MB',
    props: { rating: { label: 'พิกัด In (A)', type: 'select', options: opts([32, 40, 50, 63, 80, 100]), default: 50 } },
    state: { on: true, tripped: null },
    box: () => box(80, 100), terms: () => T2P,
    links: (c) => (c.state.on ? [['L_in', 'L_out'], ['N_in', 'N_out']] : []),
    loads: () => [], protect: () => ({ oc: true, rcd: false }), toggle: 'onoff',
  },
  rcd_main: {
    name: 'เมนกันดูด RCD/RCBO 2P', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'RCD',
    props: {
      kind: { label: 'ชนิด', type: 'select', options: [{ value: 'RCD', label: 'RCD (ตัดไฟรั่วอย่างเดียว)' }, { value: 'RCBO', label: 'RCBO (ไฟรั่ว + กระแสเกิน)' }], default: 'RCBO' },
      rating: { label: 'พิกัด In (A)', type: 'select', options: opts([32, 40, 50, 63, 80, 100]), default: 63 },
      sens: { label: 'ความไว IΔn (mA)', type: 'select', options: opts([30, 100, 300]), default: 30 },
    },
    state: { on: true, tripped: null },
    box: () => box(80, 100), terms: () => T2P,
    links: (c) => (c.state.on ? [['L_in', 'L_out'], ['N_in', 'N_out']] : []),
    loads: () => [], protect: (c) => ({ oc: c.props.kind === 'RCBO', rcd: true }), toggle: 'onoff',
  },
  mcb: {
    name: 'ลูกย่อย MCB 1P', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 1, prefix: 'CB',
    props: {
      rating: { label: 'พิกัด In (A)', type: 'select', options: opts([6, 10, 16, 20, 25, 32, 40]), default: 16 },
      curve: { label: 'Curve', type: 'select', options: opts(['B', 'C']), default: 'C' },
    },
    state: { on: true, tripped: null },
    box: () => box(40, 100), terms: () => T1P,
    links: (c) => (c.state.on ? [['L_in', 'L_out']] : []),
    loads: () => [], protect: () => ({ oc: true, rcd: false }), toggle: 'onoff',
  },
  rcbo: {
    name: 'ลูกย่อย RCBO 1P+N', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'RB',
    props: {
      rating: { label: 'พิกัด In (A)', type: 'select', options: opts([10, 16, 20, 25, 32, 40]), default: 16 },
      sens: { label: 'ความไว IΔn (mA)', type: 'select', options: opts([10, 30]), default: 30 },
    },
    state: { on: true, tripped: null },
    box: () => box(80, 100), terms: () => T2P,
    links: (c) => (c.state.on ? [['L_in', 'L_out'], ['N_in', 'N_out']] : []),
    loads: () => [], protect: () => ({ oc: true, rcd: true }), toggle: 'onoff',
  },
  spd: {
    name: 'SPD 1P+N (กันฟ้าผ่า/ไฟกระชาก)', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'SPD',
    props: {}, state: {},
    box: () => box(80, 100),
    terms: () => [
      { id: 'L', x: -20, y: -60, kind: 'L', label: 'L' },
      { id: 'N', x: 20, y: -60, kind: 'N', label: 'N' },
      { id: 'G', x: 0, y: 60, kind: 'G', label: 'G' },
    ],
    links: () => [], loads: () => [],
  },
  voltmeter: {
    name: 'โวลต์มิเตอร์ดิจิทัล (DIN)', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'VM',
    props: {}, state: {},
    box: () => box(80, 100),
    terms: () => [
      { id: 'L', x: -20, y: -60, kind: 'L', label: 'L' },
      { id: 'N', x: 20, y: -60, kind: 'N', label: 'N' },
    ],
    links: () => [], loads: () => [], meterKind: 'V',
  },
  ammeter: {
    name: 'แอมป์มิเตอร์ดิจิทัล (DIN)', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'AM',
    props: {}, state: {},
    box: () => box(80, 100),
    terms: () => [
      { id: 'L_in', x: 0, y: -60, kind: 'L', label: 'L เข้า' },
      { id: 'L_out', x: 0, y: 60, kind: 'L', label: 'L ออก' },
    ],
    links: () => [['L_in', 'L_out']], loads: () => [], meterKind: 'A',
  },

  // ---------- ควบคุม & โหลดปลายทาง ----------
  switch1: {
    name: 'สวิตช์ 1 ทาง', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'S',
    props: {}, state: { on: false },
    box: () => box(40, 60),
    terms: () => [
      { id: 'L_in', x: 0, y: -40, kind: 'L', label: 'เข้า' },
      { id: 'L_out', x: 0, y: 40, kind: 'SW', label: 'ออก' },
    ],
    links: (c) => (c.state.on ? [['L_in', 'L_out']] : []),
    loads: () => [], toggle: 'onoff',
  },
  switch2: {
    name: 'สวิตช์ 2 ทาง (บันได)', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'S2',
    props: {}, state: { pos: 1 },
    box: () => box(60, 60),
    terms: () => [
      { id: 'COM', x: 0, y: -40, kind: 'L', label: 'COM' },
      { id: 'T1', x: -20, y: 40, kind: 'SW', label: 'T1' },
      { id: 'T2', x: 20, y: 40, kind: 'SW', label: 'T2' },
    ],
    links: (c) => [['COM', c.state.pos === 2 ? 'T2' : 'T1']],
    loads: () => [], toggle: 'pos2',
  },
  socket: {
    name: 'เต้ารับมีกราวด์ 3 ขา', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'P',
    props: {
      plugW: { label: 'เครื่องที่เสียบ (W)', type: 'number', min: 0, max: 5000, step: 50, default: 0 },
      plugPF: { label: 'PF เครื่องที่เสียบ', type: 'number', min: 0.3, max: 1, step: 0.05, default: 1 },
    },
    state: { fault: null },
    box: () => box(60, 60),
    terms: () => [
      { id: 'L', x: -20, y: -40, kind: 'L', label: 'L' },
      { id: 'N', x: 0, y: -40, kind: 'N', label: 'N' },
      { id: 'G', x: 20, y: -40, kind: 'G', label: 'G' },
    ],
    links: faultLinks,
    loads: (c) => (Number(c.props.plugW) > 0 ? [{ a: 'L', b: 'N', P: Number(c.props.plugW), PF: Number(c.props.plugPF) || 1 }] : []),
    faults: true,
  },
  lamp: {
    name: 'หลอดไฟ', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'H',
    props: { watt: { label: 'กำลังไฟ (W)', type: 'number', min: 1, max: 500, step: 1, default: 18 } },
    state: {},
    box: () => box(60, 60),
    terms: () => [
      { id: 'L', x: -20, y: -40, kind: 'SW', label: 'L' },
      { id: 'N', x: 20, y: -40, kind: 'N', label: 'N' },
    ],
    links: () => [],
    loads: (c) => [{ a: 'L', b: 'N', P: Number(c.props.watt) || 0, PF: 1 }],
  },
  load: {
    name: 'โหลดปรับค่า', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'LD',
    props: {
      kind: { label: 'ชนิดโหลด', type: 'select', options: Object.entries(LOAD_KINDS).map(([k, v]) => ({ value: k, label: v.label })), default: 'general' },
      W: { label: 'กำลังไฟ (W)', type: 'number', min: 0, max: 20000, step: 50, default: 1000 },
      PF: { label: 'ตัวประกอบกำลัง PF', type: 'number', min: 0.3, max: 1, step: 0.05, default: 1 },
    },
    state: { fault: null },
    box: () => box(100, 60),
    terms: () => [
      { id: 'L', x: -20, y: -40, kind: 'L', label: 'L' },
      { id: 'N', x: 0, y: -40, kind: 'N', label: 'N' },
      { id: 'G', x: 20, y: -40, kind: 'G', label: 'G (โครงโลหะ)' },
    ],
    links: faultLinks,
    loads: (c) => [{ a: 'L', b: 'N', P: Number(c.props.W) || 0, PF: Number(c.props.PF) || 1 }],
    faults: true,
  },
};

// ลัดวงจรจำลอง: L-N หรือ L-G (ต่อถึงกันโดยตรงภายในเครื่อง) — ไฟรั่ว 35 mA คิดใน solver.js
function faultLinks(c) {
  if (c.state.fault === 'shortLN') return [['L', 'N']];
  if (c.state.fault === 'shortLG') return [['L', 'G']];
  return [];
}

export function cuWidth(slots) { return Number(slots) * MOD + 80; }
export const CU_RAIL = { x0: 40, yCenter: 140, top: 60, bottom: 220 };

// ค่าเริ่มต้นของ props / state ของอุปกรณ์ชนิดหนึ่ง
export function defaultProps(type) {
  const def = DEFS[type], p = {};
  for (const [k, v] of Object.entries(def.props)) p[k] = v.default;
  if (type === 'load') { p.W = LOAD_KINDS[p.kind].W; p.PF = LOAD_KINDS[p.kind].PF; }
  return p;
}
export function defaultState(type) { return JSON.parse(JSON.stringify(DEFS[type].state || {})); }

// ลำดับในแถบอุปกรณ์ (preset = ค่าเริ่มต้นพิเศษของปุ่มนั้น)
export const PALETTE = [
  { type: 'meter' }, { type: 'earth_rod' }, { type: 'consumer_unit' },
  { type: 'junction', label: 'Junction/Wago 3 ช่อง', preset: { ways: 3 } },
  { type: 'junction', label: 'Junction/Wago 5 ช่อง', preset: { ways: 5 } },
  { type: 'main_breaker' }, { type: 'rcd_main' }, { type: 'mcb' }, { type: 'rcbo' }, { type: 'spd' },
  { type: 'voltmeter' }, { type: 'ammeter' },
  { type: 'switch1' }, { type: 'switch2' }, { type: 'socket' }, { type: 'lamp' },
  { type: 'load', label: 'แอร์', preset: { kind: 'air', W: 1200, PF: 0.9 } },
  { type: 'load', label: 'เครื่องทำน้ำอุ่น', preset: { kind: 'heater', W: 4500, PF: 1 } },
  { type: 'load', label: 'ปั๊มน้ำ', preset: { kind: 'pump', W: 750, PF: 0.8 } },
  { type: 'load', label: 'โหลดทั่วไป', preset: { kind: 'general', W: 1000, PF: 1 } },
];

// หมุนพิกัดตามมุม 0/90/180/270
export function rotatePt(x, y, rot) {
  switch (((rot % 360) + 360) % 360) {
    case 90: return [-y, x];
    case 180: return [-x, -y];
    case 270: return [y, -x];
    default: return [x, y];
  }
}

// ตำแหน่งขั้วบนกระดาน (พิกัดโลก)
export function termWorld(comp, termId) {
  const t = DEFS[comp.type].terms(comp.props).find((q) => q.id === termId);
  if (!t) return null;
  const [rx, ry] = rotatePt(t.x, t.y, comp.rot || 0);
  return { x: comp.x + rx, y: comp.y + ry, kind: t.kind, label: t.label };
}

// สีสายแนะนำจากชนิดขั้วต้นทาง
export function suggestWireType(kind) {
  return kind === 'N' ? 'N' : kind === 'G' ? 'G' : kind === 'SW' ? 'SWG' : 'L';
}
