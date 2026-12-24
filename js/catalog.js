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

// ---------- ค่าที่ตั้งเองเพื่อการเรียน (ชุดอุปกรณ์ใหม่ 20 ธ.ค. 2569) — ยังไม่ได้ตรวจกับเล่มมาตรฐานโดยตรง ----------
export const JOINT_R = { slight: 0.2, heavy: 1 };   // จุดต่อหลวมในกล่องพักสาย: หลวมเล็กน้อย / หลวมมาก (Ω) · 'open' = หลุด
export const JOINT_WARM_W = 5;                       // ความร้อนที่จุดต่อ ≥ 5 W = อุ่น (เริ่มเปลี่ยนสี)
export const JOINT_HOT_W = 20;                       // ≥ 20 W = ร้อนอันตราย (แดง มีควัน)
export const MEGGER_V = 500;                         // เครื่องวัดฉนวน 500 V DC
export const INSUL_PASS_MOHM = 1;                    // ผ่านเมื่อ ≥ 1 MΩ (อ้าง IEC 60364-6 สำหรับวงจรแรงดันต่ำ ≤ 500 V)
export const INSUL_GOOD_MOHM = 200;                  // ฉนวนดี: เครื่องอ่านได้มากกว่า 200 MΩ
export const EARTH_PASS_OHM = 5;                     // หลักดินผ่านเมื่อ ≤ 5 Ω (ตามที่เอกสารสอนอ้าง วสท.)
export const TESTER_V = 70;                           // ไขควงเช็คไฟ: หลอดนีออนติดเมื่อจุดที่แตะมีแรงดันเทียบดินเกินราว 70 V (ค่าที่ตั้งเองเพื่อการเรียน)
export const BEEP_OHM = 10;                          // มัลติมิเตอร์โหมดเสียงต่อเนื่อง: ดังเมื่อความต้านทาน ≤ 10 Ω (ค่าที่ตั้งเองเพื่อการเรียน)
export const MOTION_HOLD = 10;                       // เซนเซอร์จับความเคลื่อนไหว: เปิดค้างหลังตรวจพบ 10 วินาที (ตั้งได้ 5–60)
export const TOOL_NOTE =
  'ค่าที่ตั้งเองเพื่อการเรียน: ไขควงเช็คไฟติดเมื่อแรงดันเทียบดินเกินราว 70 V · มัลติมิเตอร์ดังปี๊บเมื่อ ≤ 10 Ω · ' +
  'ความต้านทานหลอดและเครื่องใช้คิดจากกำลังไฟตอนทำงาน (ของจริงตอนเย็นจะต่ำกว่านี้)';
export const DEFAULT_CLOCK = 12 * 60;                // นาฬิกาจำลองเริ่มต้น 12:00 (ไฟล์เก่าที่ยังไม่มีนาฬิกา)
export const TEST_NOTE =
  'เกณฑ์ในโปรแกรม: ฉนวนผ่านเมื่อ ≥ 1 MΩ ที่ 500 V (อ้าง IEC 60364-6) · หลักดินผ่านเมื่อ ≤ 5 Ω (ตามเอกสารสอนที่อ้าง วสท.) ' +
  '· ความต้านทานจุดหลวม 0.2/1 Ω และเกณฑ์ความร้อน 5 W/20 W เป็นค่าที่ตั้งเองเพื่อการเรียน · ยังไม่ได้ตรวจกับเล่มมาตรฐานโดยตรง';
export const DIMMER_NOTE =
  'ดิมเมอร์/ตัวปรับรอบคิดแบบง่าย: ตั้ง 50% กำลังและกระแสของโหลดปลายทางเหลือครึ่ง (ตัวปรับรอบระดับ 1–5 = 20–100%) ' +
  'เป็นค่าประมาณเพื่อการเรียน ไม่จำลองรูปคลื่น · พัดลมเพดาน 70 W และพิกัดดิมเมอร์ 300 W เป็นค่าตั้งต้นที่ตั้งเอง';
// เวลา "HH:MM" → นาทีตั้งแต่เที่ยงคืน
export function parseHM(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s ?? '').trim());
  if (!m) return null;
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}
export function fmtHM(t) { const v = ((Math.round(Number(t)) % 1440) + 1440) % 1440; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); }
// เวลา t อยู่ในช่วงเปิด on → off ไหม (ข้ามเที่ยงคืนได้ เช่น 18:30 → 06:00)
export function inWindow(t, on, off) {
  const a = parseHM(on), b = parseHM(off);
  if (a === null || b === null || a === b) return false;
  return a < b ? t >= a && t < b : t >= a || t < b;
}
export function docClock(doc) { const t = Number(doc?.clock); return Number.isFinite(t) && t >= 0 && t < 1440 ? t : DEFAULT_CLOCK; }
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
  // สาย DC จากแผงโซล่าเซลล์ (dc: แสดงในรายการสีสายเฉพาะโหมดโซล่าเซลล์ หรือเมื่อสายนั้นเป็นสาย DC อยู่แล้ว)
  DCP: { label: 'DC + จากแผงโซล่า (แดง)',     color: '#d62828', dc: true },
  DCN: { label: 'DC − จากแผงโซล่า (ดำ)',      color: '#1a1a1a', dc: true },
};
export const WIRE_SIZES = [1.5, 2.5, 4, 6, 10, 16];

// ค่า Iz (A) สายแกนเดี่ยว IEC 01 ทองแดง ฉนวน PVC 70°C, 2 เส้นมีกระแส, อุณหภูมิแวดล้อม 40°C
// ตามตาราง 5-20 กลุ่มที่ 2 (เดินในท่อเกาะผนัง/เพดาน หรือฝังผนังปูน) มาตรฐานการติดตั้งทางไฟฟ้าฯ วสท. พ.ศ. 2556
// ที่มา: เอกสารประกอบการสอนที่อ้างมาตรฐาน (ยังไม่ได้ตรวจกับเล่มมาตรฐานโดยตรง)
// เทียบ: กลุ่มที่ 1 (ท่อในฝ้าที่มีฉนวนกันความร้อน) = 13, 17, 23, 30, 40, 53 A
export const WIRE_IZ = { 1.5: 15, 2.5: 21, 4: 28, 6: 36, 10: 50, 16: 66 };
export const IZ_NOTE =
  'ค่า Iz ตามตาราง 5-20 กลุ่มที่ 2 (ท่อเกาะผนัง/เพดาน หรือฝังผนังปูน) สายแกนเดี่ยว IEC 01 สองเส้น อุณหภูมิแวดล้อม 40°C ' +
  'ของมาตรฐานการติดตั้งทางไฟฟ้าฯ วสท. พ.ศ. 2556 อ้างจากเอกสารประกอบการสอน ยังไม่ได้ตรวจกับเล่มมาตรฐานโดยตรง ' +
  'ถ้าเดินท่อในฝ้าที่มีฉนวนกันความร้อน (กลุ่มที่ 1) ค่าจะต่ำกว่านี้ ควรตรวจกับเล่มมาตรฐานก่อนใช้ออกแบบงานจริง';

// ---------- ตัวช่วย ----------
const opts = (arr) => arr.map((v) => ({ value: v, label: String(v) }));
const CU_SLOT_OPTIONS_ = [4, 6, 8, 10, 12];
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
// ลูกย่อยแบบเสียบบัสบาร์: ขั้ว L เข้า อยู่ภายใน (internal) รับไฟจากบัสบาร์ L ในตู้ ไม่มีจุดให้ต่อสาย
const T1P_BUS = [
  { id: 'L_in', x: 0, y: -60, kind: 'L', label: 'L เข้า (จากบัสบาร์)', internal: true },
  { id: 'L_out', x: 0, y: 60, kind: 'L', label: 'L ออก' },
];
const T2P_BUS = [
  { id: 'L_in', x: -20, y: -60, kind: 'L', label: 'L เข้า (จากบัสบาร์)', internal: true },
  { id: 'N_in', x: 20, y: -60, kind: 'N', label: 'N เข้า (เดินสายจากบาร์ N)' },
  { id: 'L_out', x: -20, y: 60, kind: 'L', label: 'L ออก' },
  { id: 'N_out', x: 20, y: 60, kind: 'N', label: 'N ออก' },
];
// เมน 2P ในช่องเมนของตู้: ขา L ออกต่อลงบัสบาร์ภายใน (ไม่มีขั้วให้เดินสาย) เหลือขั้ว N ออกให้เดินไปบาร์ N
// props._bus ถูกตั้งโดย model.js ตอนติดตั้งในช่องที่จ่ายบัสบาร์ (ช่องเมน หรือช่องเมนกันดูดเมื่อตู้เปิดช่องนี้) ไม่แสดงในแผง Properties
const T2P_MAINBUS = [
  { id: 'L_in', x: -20, y: -60, kind: 'L', label: 'L เข้า' },
  { id: 'N_in', x: 20, y: -60, kind: 'N', label: 'N เข้า' },
  { id: 'L_out', x: -20, y: 60, kind: 'L', label: 'L ออก (ลงบัสบาร์)', internal: true },
  { id: 'N_out', x: 20, y: 60, kind: 'N', label: 'N ออก' },
];
const mainTerms = (p) => (p._bus ? T2P_MAINBUS : T2P);
const MOUNT_PROP = {
  label: 'แบบการติดตั้ง', type: 'select', default: 'wired',
  options: [{ value: 'wired', label: 'แบบ 2 ขั้ว (เดินสาย L เข้าเอง)' }, { value: 'bus', label: 'แบบเสียบบัสบาร์ (รับ L จากบัสบาร์)' }],
};
const box = (w, h) => ({ x: -w / 2, y: -h / 2, w, h });
// ขั้วของกล่องพักสาย: L1–L4, N1–N4, G1–G4 · วางแถว L N G เรียงซ้าย→ขวา (ขั้วห่างกัน 20 px ตามกริด สายจะไม่ทับขั้วแถวอื่น)
export const JB_ROW_X0 = { L: -120, N: -20, G: 80 };
export const jbTermX = (id) => JB_ROW_X0[id[0]] + (Number(id[1]) - 1) * 20;
const JB_TERMS = ['L', 'N', 'G'].flatMap((r) => [1, 2, 3, 4].map((i) => r + i));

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
// links(comp, ctx)   : คู่ขั้วที่ต่อถึงกันภายในอุปกรณ์ ณ สถานะปัจจุบัน (ความต้านทาน ≈ 0) · ctx = { clock, enabled, allOn } จาก solver
// resist(comp)       : (ถ้ามี) ความต้านทานภายในอุปกรณ์ [{a, b, R}] เช่น จุดต่อหลวมในกล่องพักสาย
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
  // ผังตู้ (ช่วง 3): ช่องเมน 2 โมดูลด้านซ้าย มีเส้นกั้นแยกจากแถวลูกย่อย
  // บาร์ N แนวตั้งข้างช่องเมน, บาร์ G แนวนอนด้านบนค่อนขวา (สายดินออกขวาไปหลักดิน)
  // slots = จำนวนช่องลูกย่อย (4/6/8/10/12) ไม่รวมช่องเมน
  consumer_unit: {
    name: 'ตู้ Consumer Unit (ราง DIN)', group: 'แหล่งจ่าย & โครงสร้าง', din: 0, prefix: 'CU',
    anchor: 'topleft', noRotate: true,
    props: {
      slots: { label: 'จำนวนช่องลูกย่อย', type: 'select', options: opts(CU_SLOT_OPTIONS_), default: 8 },
      busRating: { label: 'พิกัดบัสบาร์ L (A)', type: 'select', options: opts([63, 80, 100, 125]), default: 100 },
      rcdSlot: { label: 'ช่องเมนกันดูด', type: 'select', default: 'no',
        options: [{ value: 'no', label: 'ไม่มี (เมนจ่ายบัสบาร์เอง)' }, { value: 'yes', label: 'มีช่องเมนกันดูด 2 โมดูล (เมน → เมนกันดูด → บัสบาร์)' }] },
    },
    state: {},
    box: (p) => ({ x: 0, y: 0, w: cuWidth(p.slots, p), h: cuHeight(p.slots) }),
    terms: (p) => {
      const k = cuBarCount(p.slots), t = [];
      for (let i = 0; i < k; i++) t.push({ id: 'N' + (i + 1), x: CU.nBarX, y: CU.nBarY0 + i * 20, kind: 'N', label: 'บาร์ N' });
      const gx0 = cuWidth(p.slots, p) - 60 - 20 * (k - 1);
      for (let i = 0; i < k; i++) t.push({ id: 'G' + (i + 1), x: gx0 + i * 20, y: CU.gBarY, kind: 'G', label: 'บาร์ G' });
      return t;
    },
    links: (c) => {
      const k = cuBarCount(c.props.slots), N = [], G = [];
      for (let i = 1; i <= k; i++) { N.push('N' + i); G.push('G' + i); }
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

  // กล่องพักสาย + เทอร์มินัล: แถว L, N, G แถวละ 4 ขั้ว ขั้วในแถวเดียวกันต่อถึงกัน
  // ตั้งขั้วที่ต่อหลวมได้ (ใช้ตั้งโจทย์): หลวมเล็กน้อย 0.2 Ω / หลวมมาก 1 Ω / หลุด (เท่ากับสายขาด)
  jbox: {
    name: 'กล่องพักสาย + เทอร์มินัล', group: 'แหล่งจ่าย & โครงสร้าง', din: 0, prefix: 'JB',
    props: {
      loose: { label: 'ขั้วที่ต่อหลวม (ตั้งโจทย์)', type: 'select', default: 'none',
        options: [{ value: 'none', label: 'ไม่มี (ขันแน่นทุกขั้ว)' }, ...JB_TERMS.map((id) => ({ value: id, label: 'ขั้ว ' + id }))] },
      looseLevel: { label: 'ระดับการหลวม', type: 'select', default: 'heavy', show: (p) => p.loose && p.loose !== 'none',
        options: [{ value: 'slight', label: `หลวมเล็กน้อย (${JOINT_R.slight} Ω)` }, { value: 'heavy', label: `หลวมมาก (${JOINT_R.heavy} Ω)` }, { value: 'open', label: 'หลุด (เท่ากับสายขาด)' }] },
    },
    state: {},
    box: () => ({ x: -140, y: -30, w: 300, h: 70 }),
    terms: () => JB_TERMS.map((id) => ({ id, x: jbTermX(id), y: 0, kind: id[0], label: 'แถว ' + id[0] + ' ขั้ว ' + id[1] })),
    links: (c) => {
      const out = [];
      for (const r of ['L', 'N', 'G']) out.push(...chain([1, 2, 3, 4].map((i) => r + i).filter((id) => id !== c.props.loose)));
      return out;
    },
    // จุดต่อหลวม = ความต้านทานอนุกรมระหว่างขั้วนั้นกับแถวของมัน (หลุด = ไม่ต่อเลย)
    resist: (c) => {
      const id = c.props.loose, R = JOINT_R[c.props.looseLevel];
      if (!id || id === 'none' || !JB_TERMS.includes(id) || !R) return [];
      const other = [1, 2, 3, 4].map((i) => id[0] + i).find((x) => x !== id);
      return [{ a: id, b: other, R }];
    },
    loads: () => [],
  },

  // ---------- ป้องกัน & วัดค่าหน้าตู้ ----------
  main_breaker: {
    name: 'เมนเบรกเกอร์ 2P', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'MB',
    props: { rating: { label: 'พิกัด In (A)', type: 'select', options: opts([32, 40, 50, 63, 80, 100]), default: 50 } },
    state: { on: true, tripped: null },
    box: () => box(80, 100), terms: mainTerms,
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
    box: () => box(80, 100), terms: mainTerms,
    links: (c) => (c.state.on ? [['L_in', 'L_out'], ['N_in', 'N_out']] : []),
    loads: () => [], protect: (c) => ({ oc: c.props.kind === 'RCBO', rcd: true }), toggle: 'onoff',
  },
  mcb: {
    name: 'ลูกย่อย MCB 1P', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 1, prefix: 'CB',
    props: {
      mount: MOUNT_PROP,
      rating: { label: 'พิกัด In (A)', type: 'select', options: opts([6, 10, 16, 20, 25, 32, 40]), default: 16 },
      curve: { label: 'Curve', type: 'select', options: opts(['B', 'C']), default: 'C' },
      circuit: { label: 'ชื่อวงจร', type: 'text', default: '' },
    },
    state: { on: true, tripped: null },
    box: () => box(40, 100), terms: (p) => (p.mount === 'bus' ? T1P_BUS : T1P),
    links: (c) => (c.state.on ? [['L_in', 'L_out']] : []),
    loads: () => [], protect: () => ({ oc: true, rcd: false }), toggle: 'onoff',
  },
  rcbo: {
    name: 'ลูกย่อย RCBO 1P+N', group: 'ป้องกัน & วัดค่าหน้าตู้', din: 2, prefix: 'RB',
    props: {
      mount: MOUNT_PROP,
      rating: { label: 'พิกัด In (A)', type: 'select', options: opts([10, 16, 20, 25, 32, 40]), default: 16 },
      sens: { label: 'ความไว IΔn (mA)', type: 'select', options: opts([10, 30]), default: 30 },
      circuit: { label: 'ชื่อวงจร', type: 'text', default: '' },
    },
    state: { on: true, tripped: null },
    box: () => box(80, 100), terms: (p) => (p.mount === 'bus' ? T2P_BUS : T2P),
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
    links: (c) => (c.state.pos === 'both' ? [['COM', 'T1'], ['COM', 'T2']] : [['COM', c.state.pos === 2 ? 'T2' : 'T1']]), // 'both' ใช้ภายใน solver เพื่อหาโหลดของแต่ละวงจร
    loads: () => [], toggle: 'pos2',
  },
  switch4: {
    name: 'สวิตช์ 4 ทาง (กลางบันได)', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'S4',
    props: {}, state: { pos: 'straight' },
    box: () => box(60, 60),
    terms: () => [
      { id: 'A1', x: -20, y: -40, kind: 'SW', label: 'A1' },
      { id: 'A2', x: 20, y: -40, kind: 'SW', label: 'A2' },
      { id: 'B1', x: -20, y: 40, kind: 'SW', label: 'B1' },
      { id: 'B2', x: 20, y: 40, kind: 'SW', label: 'B2' },
    ],
    // ท่าตรง A1–B1, A2–B2 · ท่าไขว้ A1–B2, A2–B1 · 'both' ใช้ภายใน solver เพื่อหาโหลดของแต่ละวงจร
    links: (c) => (c.state.pos === 'both' ? [['A1', 'B1'], ['A2', 'B2'], ['A1', 'B2'], ['A2', 'B1']]
      : c.state.pos === 'cross' ? [['A1', 'B2'], ['A2', 'B1']] : [['A1', 'B1'], ['A2', 'B2']]),
    loads: () => [], toggle: 'pos4',
  },
  dimmer: {
    name: 'ดิมเมอร์ / ตัวปรับรอบพัดลม', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'DM',
    props: {
      kind: { label: 'ชนิด', type: 'select', default: 'lamp', options: [{ value: 'lamp', label: 'ดิมเมอร์หลอดไฟ (0–100%)' }, { value: 'fan', label: 'ตัวปรับรอบพัดลม (ระดับ 1–5)' }] },
      pct: { label: 'ความสว่าง (%)', type: 'select', options: opts([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]), default: 100, show: (p) => p.kind !== 'fan' },
      speed: { label: 'ระดับรอบ', type: 'select', options: [0, 1, 2, 3, 4, 5].map((v) => ({ value: v, label: v ? 'ระดับ ' + v : 'ปิด' })), default: 3, show: (p) => p.kind === 'fan' },
      maxW: { label: 'พิกัดโหลดสูงสุด (W)', type: 'number', min: 50, max: 2000, step: 50, default: 300 },
    },
    state: {},
    box: () => box(40, 60),
    terms: () => [
      { id: 'L_in', x: 0, y: -40, kind: 'L', label: 'L เข้า' },
      { id: 'L_out', x: 0, y: 40, kind: 'SW', label: 'L ออก' },
    ],
    links: (c, ctx) => (ctx?.allOn || dimFactor(c) > 0 ? [['L_in', 'L_out']] : []),
    loads: () => [], dimmer: true,
  },
  photo_sw: {
    name: 'สวิตช์แสงแดด (Photo Switch)', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'PS',
    props: {
      on: { label: 'เปิดไฟเมื่อมืด (เวลา)', type: 'time', default: '18:30' },
      off: { label: 'ปิดไฟเมื่อสว่าง (เวลา)', type: 'time', default: '06:00' },
    },
    state: {},
    box: () => box(60, 60), terms: () => TIMED_TERMS,
    links: timedLinks, loads: () => [], timed: true,
  },
  timer_sw: {
    name: 'สวิตช์ตั้งเวลา (Timer)', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'TS',
    props: {
      on: { label: 'เวลาเปิด', type: 'time', default: '18:00' },
      off: { label: 'เวลาปิด', type: 'time', default: '22:00' },
    },
    state: {},
    box: () => box(60, 60), terms: () => TIMED_TERMS,
    links: timedLinks, loads: () => [], timed: true,
  },
  motion_sw: {
    name: 'เซนเซอร์จับความเคลื่อนไหว (Motion Sensor)', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'MS',
    props: {
      hold: { label: 'เปิดค้างหลังตรวจพบ (วินาที)', type: 'select', options: opts([5, 10, 20, 30, 60]), default: MOTION_HOLD },
      dark: { label: 'ทำงานเฉพาะตอนมืด', type: 'select', options: [{ value: 'no', label: 'ไม่ (ทำงานทั้งวัน)' }, { value: 'yes', label: 'ใช่ (ใช้นาฬิกาจำลอง)' }], default: 'no' },
      on: { label: 'มืดตั้งแต่ (เวลา)', type: 'time', default: '18:30', show: (p) => p.dark === 'yes' },
      off: { label: 'สว่างตั้งแต่ (เวลา)', type: 'time', default: '06:00', show: (p) => p.dark === 'yes' },
    },
    state: {},
    box: () => box(60, 60), terms: () => TIMED_TERMS,
    links: timedLinks, loads: () => [], timed: true, motion: true, toggle: 'motion',
  },
  socket: {
    name: 'เต้ารับมีกราวด์ 3 ขา', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'P',
    props: {
      plugW: { label: 'เครื่องที่เสียบ (W)', type: 'number', min: 0, max: 5000, step: 50, default: 0 },
      plugPF: { label: 'PF เครื่องที่เสียบ', type: 'number', min: 0.3, max: 1, step: 0.05, default: 1 },
    },
    state: { fault: null },
    box: () => box(90, 90), // ภาพขยาย 1.5 เท่า ให้สมดุลกับตู้
    terms: () => [
      { id: 'L', x: -20, y: -60, kind: 'L', label: 'L' },
      { id: 'N', x: 0, y: -60, kind: 'N', label: 'N' },
      { id: 'G', x: 20, y: -60, kind: 'G', label: 'G' },
    ],
    links: faultLinks,
    loads: (c) => (Number(c.props.plugW) > 0 ? [{ a: 'L', b: 'N', P: Number(c.props.plugW), PF: Number(c.props.plugPF) || 1 }] : []),
    faults: true,
  },
  lamp: {
    name: 'หลอดไฟ', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'H',
    props: { watt: { label: 'กำลังไฟ (W)', type: 'number', min: 1, max: 500, step: 1, default: 18 } },
    state: {},
    box: () => ({ x: -45, y: -56, w: 90, h: 112 }), // ภาพขยาย 1.5 เท่า
    terms: () => [
      { id: 'L', x: -20, y: -60, kind: 'SW', label: 'L' },
      { id: 'N', x: 20, y: -60, kind: 'N', label: 'N' },
    ],
    links: () => [],
    loads: (c) => [{ a: 'L', b: 'N', P: Number(c.props.watt) || 0, PF: 1 }],
  },
  fan: {
    name: 'พัดลมเพดาน', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'F',
    props: {
      W: { label: 'กำลังไฟ (W)', type: 'number', min: 10, max: 500, step: 5, default: 70 },
      PF: { label: 'ตัวประกอบกำลัง PF', type: 'number', min: 0.3, max: 1, step: 0.05, default: 0.9 },
    },
    state: { fault: null },
    box: () => ({ x: -80, y: -50, w: 160, h: 120 }),
    terms: () => [
      { id: 'L', x: -20, y: -60, kind: 'SW', label: 'L' },
      { id: 'N', x: 0, y: -60, kind: 'N', label: 'N' },
      { id: 'G', x: 20, y: -60, kind: 'G', label: 'G (โครงโลหะ)' },
    ],
    links: faultLinks,
    loads: (c) => [{ a: 'L', b: 'N', P: Number(c.props.W) || 0, PF: Number(c.props.PF) || 1 }],
    faults: true,
  },
  load: {
    name: 'โหลดปรับค่า', group: 'ควบคุม & โหลดปลายทาง', din: 0, prefix: 'LD',
    props: {
      kind: { label: 'ชนิดโหลด', type: 'select', options: Object.entries(LOAD_KINDS).map(([k, v]) => ({ value: k, label: v.label })), default: 'general' },
      W: { label: 'กำลังไฟ (W)', type: 'number', min: 0, max: 20000, step: 50, default: 1000 },
      PF: { label: 'ตัวประกอบกำลัง PF', type: 'number', min: 0.3, max: 1, step: 0.05, default: 1 },
    },
    state: { fault: null },
    box: () => ({ x: -90, y: -56, w: 180, h: 132 }), // ภาพขยาย 1.8 เท่า + บรรทัดกำลังไฟ/กระแสใต้ภาพ
    terms: () => [
      { id: 'L', x: -20, y: -60, kind: 'L', label: 'L' },
      { id: 'N', x: 0, y: -60, kind: 'N', label: 'N' },
      { id: 'G', x: 20, y: -60, kind: 'G', label: 'G (โครงโลหะ)' },
    ],
    links: faultLinks,
    loads: (c) => [{ a: 'L', b: 'N', P: Number(c.props.W) || 0, PF: Number(c.props.PF) || 1 }],
    faults: true,
  },

  // ---------- โหมดโซล่าเซลล์ (ฝั่ง AC เท่านั้น ไม่เดินสาย DC) — วางได้จากแถบอุปกรณ์เฉพาะในโหมดนี้ ----------
  // ไม่มีหน้าสัมผัส/โหลดในแกนจำลองเดิม: การจ่ายไฟคิดใน solar.js และทำงานเฉพาะเมื่อ solve() ได้ opts.solar
  inverter: {
    name: 'อินเวอร์เตอร์ออนกริด 1 เฟส', group: 'โซล่าเซลล์', din: 0, prefix: 'INV',
    props: {
      kw: { label: 'ขนาดอินเวอร์เตอร์ (kW)', type: 'select', options: opts([3, 5]), default: 3 },
      anti: { label: 'ระบบกันไฟย้อน (ตั้งโจทย์)', type: 'select', default: 'ok',
        options: [{ value: 'ok', label: 'ปกติ (ไฟการไฟฟ้าหายแล้วหยุดจ่าย)' }, { value: 'fail', label: 'เสีย (ยังจ่ายไฟต่อเมื่อไฟการไฟฟ้าหาย)' }] },
    },
    state: {},
    box: () => ({ x: -70, y: -50, w: 140, h: 130 }),
    terms: () => [
      { id: 'L', x: -20, y: -60, kind: 'L', label: 'L (AC ออก)' },
      { id: 'N', x: 0, y: -60, kind: 'N', label: 'N (AC ออก)' },
      { id: 'G', x: 20, y: -60, kind: 'G', label: 'G (โครงโลหะ)' },
      { id: 'PVP', x: 80, y: 20, kind: 'DCP', label: 'PV+ (DC เข้าจากแผง)' },
      { id: 'PVN', x: 80, y: 50, kind: 'DCN', label: 'PV− (DC เข้าจากแผง)' },
    ],
    links: () => [], loads: () => [],
    inverter: true,
  },
  // แผงโซล่าเซลล์ (ทั้งชุดรวมเป็นแผงเดียว) วางไว้บนหลังคา · นักศึกษาเดินสาย + − เข้าขั้ว PV+ PV− ของอินเวอร์เตอร์เอง
  // ไม่คิดแรงดัน/กระแส DC จริง: กำลังที่จ่ายยังคิดจากขนาดอินเวอร์เตอร์ × แสงแดด (solar.js)
  pv_panel: {
    name: 'แผงโซล่าเซลล์ (บนหลังคา)', group: 'โซล่าเซลล์', din: 0, prefix: 'PV',
    props: {}, state: {},
    box: () => ({ x: -110, y: -60, w: 220, h: 120 }),
    terms: () => [
      { id: 'P', x: -20, y: 70, kind: 'DCP', label: '+ (DC ออก)' },
      { id: 'M', x: 20, y: 70, kind: 'DCN', label: '− (DC ออก)' },
    ],
    links: () => [], loads: () => [],
    pvPanel: true,
  },
};

// ลัดวงจรจำลอง: L-N หรือ L-G (ต่อถึงกันโดยตรงภายในเครื่อง) — ไฟรั่ว 35 mA คิดใน solver.js
function faultLinks(c) {
  if (c.state.fault === 'shortLN') return [['L', 'N']];
  if (c.state.fault === 'shortLG') return [['L', 'G']];
  return [];
}

// ดิมเมอร์: สัดส่วนกำลังที่ส่งให้โหลดปลายทาง (0 = ปิด)
export function dimFactor(c) {
  if (c.props.kind === 'fan') return Math.max(0, Math.min(5, Number(c.props.speed) || 0)) / 5;
  return Math.max(0, Math.min(100, Number(c.props.pct) || 0)) / 100;
}
// สวิตช์แสงแดด / ตั้งเวลา: L เข้า, N (เลี้ยงวงจรในตัว), L ออก
const TIMED_TERMS = [
  { id: 'L_in', x: -20, y: -40, kind: 'L', label: 'L เข้า' },
  { id: 'N', x: 20, y: -40, kind: 'N', label: 'N (เลี้ยงวงจรในตัว)' },
  { id: 'L_out', x: 0, y: 40, kind: 'SW', label: 'L ออก' },
];
// หน้าสัมผัสปิดเมื่อ: ถึงเวลาเปิด และวงจรในตัวมีไฟเลี้ยง (L เข้า + N) — solver ตัดสินว่ามีไฟเลี้ยงไหมใน ctx.enabled
export function timedClosed(c, ctx) {
  if (ctx?.allOn) return true;
  // เซนเซอร์จับความเคลื่อนไหว: ต่อเมื่อมีไฟเลี้ยง + กำลังตรวจพบคน (ctx.motion) + (ถ้าตั้งไว้) อยู่ในช่วงมืด
  if (DEFS[c.type]?.motion) return !!ctx?.enabled?.has(c.id) && !!ctx?.motion?.has(c.id) && (c.props.dark !== 'yes' || inWindow(ctx.clock ?? DEFAULT_CLOCK, c.props.on, c.props.off));
  return !!ctx?.enabled?.has(c.id) && inWindow(ctx.clock ?? DEFAULT_CLOCK, c.props.on, c.props.off);
}
function timedLinks(c, ctx) { return timedClosed(c, ctx) ? [['L_in', 'L_out']] : []; }

// ---------- ผังตู้ Consumer Unit ----------
export const CU_SLOT_OPTIONS = [4, 6, 8, 10, 12];
export const CU = {
  mainX0: 80,      // ช่องเมน 2 โมดูล: x 80–160
  mainMods: 2,
  divX: 180,       // เส้นกั้นช่องเมน / แถวลูกย่อย
  subX0: 200,      // ช่องลูกย่อยช่องแรก
  yCenter: 200, top: 130, bottom: 270, // แนวราง DIN (เบรกเกอร์สูง 100, ขั้วบน/ล่าง ±60)
  stripY: 290,     // แถบป้ายวงจรใต้ลูกย่อย
  nBarX: 40, nBarY0: 100, // บาร์ N แนวตั้ง
  gBarY: 60,       // บาร์ G แนวนอนด้านบน
  busY: 176,       // บัสบาร์ L ทองแดง (อยู่หลังเบรกเกอร์ เหนือราง DIN)
  rcdMods: 2,      // ช่องเมนกันดูด (เลือกเปิดได้) 2 โมดูล อยู่ระหว่างช่องเมนกับแถวลูกย่อย
  rcdShift: 100,   // เมื่อเปิดช่องเมนกันดูด แถวลูกย่อยเลื่อนไปทางขวา (2 โมดูล + ช่องเส้นกั้น)
};
// ตู้นี้เปิดช่องเมนกันดูดไหม (p = props ของตู้)
export function hasRcdSlot(p) { return p?.rcdSlot === 'yes'; }
// ผังช่องของตู้ตาม props: เลขช่องรวม u = 0–1 ช่องเมน, [2–3 ช่องเมนกันดูด], ที่เหลือ = ลูกย่อย
export function cuLayout(p) {
  const rcd = hasRcdSlot(p);
  return {
    rcd,
    subStart: CU.mainMods + (rcd ? CU.rcdMods : 0),
    rcdX0: CU.subX0,                                   // ช่องเมนกันดูดเริ่มตรงที่เดิมเป็นช่องลูกย่อยแรก
    rcdDivX: CU.subX0 + CU.rcdMods * MOD + 20,         // เส้นกั้นระหว่างช่องเมนกันดูดกับแถวลูกย่อย
    subX0: CU.subX0 + (rcd ? CU.rcdShift : 0),
  };
}
// จำนวนช่องลูกย่อยที่ใช้ได้ (ไฟล์เก่าที่ตั้ง 14 ช่อง → 12)
export function cuSlots(v) {
  const n = Number(v);
  if (CU_SLOT_OPTIONS.includes(n)) return n;
  return CU_SLOT_OPTIONS.reduce((b, o) => (o <= n ? o : b), CU_SLOT_OPTIONS[0]);
}
export function cuBarCount(slots) { return cuSlots(slots) + 2; }
export function cuWidth(slots, p) { return cuLayout(p).subX0 + cuSlots(slots) * MOD + 60; }
export function cuHeight(slots) { return Math.max(400, CU.nBarY0 + 20 * cuBarCount(slots) + 40); }
// ตำแหน่งช่อง: เลขช่องรวม u = 0–1 ช่องเมน, [2–3 ช่องเมนกันดูด ถ้าเปิด], ที่เหลือ = ลูกย่อย
// p = props ของตู้ (ไม่ส่ง = ตู้ที่ไม่มีช่องเมนกันดูด แบบเดิม)
export function cuSlotX(u, p) {
  const L = cuLayout(p);
  if (u < CU.mainMods) return CU.mainX0 + u * MOD;
  if (u < L.subStart) return L.rcdX0 + (u - CU.mainMods) * MOD;
  return L.subX0 + (u - L.subStart) * MOD;
}
export function cuZone(u, p) {
  const L = cuLayout(p);
  return u < CU.mainMods ? 'main' : u < L.subStart ? 'rcd' : 'sub';
}
export function cuCap(p) { return cuSlots(p?.slots) + cuLayout(p).subStart; }
// ช่องที่จ่ายไฟลงบัสบาร์: ช่องเมนกันดูดถ้าตู้เปิดไว้ ไม่งั้นช่องเมน
export function cuFeedZone(p) { return hasRcdSlot(p) ? 'rcd' : 'main'; }
// อุปกรณ์ที่ติดตั้งในช่องตู้ได้ (เฉพาะเบรกเกอร์), และโซนที่ควรอยู่
export const CU_ALLOWED = { main_breaker: 'main', rcd_main: 'any', mcb: 'sub', rcbo: 'sub' };
export const CU_RAIL = CU; // ชื่อเดิม (ช่วง 1–2)
// บัสบาร์ L: เมนในช่องเมนจ่าย L ลงบัสบาร์เอง · ลูกย่อยแบบเสียบ (mount = 'bus') ในช่องลูกย่อยรับ L จากบัสบาร์
export const BUS_MAINS = ['main_breaker', 'rcd_main'];
export function isPlugOn(c) { return (c.type === 'mcb' || c.type === 'rcbo') && c.props?.mount === 'bus'; }
export function busRating(cu) { return Number(cu.props?.busRating) || 100; }
// ขั้วที่ผู้ใช้ต่อสายได้ (ไม่รวมขั้วภายใน)
export function wireableTerms(c) { return DEFS[c.type].terms(c.props).filter((t) => !t.internal); }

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
  { type: 'junction', label: 'Junction/Wago 3 ช่อง', preset: { ways: 3 }, sub: 'จุดต่อสาย' },
  { type: 'junction', label: 'Junction/Wago 5 ช่อง', preset: { ways: 5 }, sub: 'จุดต่อสาย' },
  { type: 'jbox', sub: 'จุดต่อสาย', tip: 'กล่องพักสาย แถว L N G แถวละ 4 ขั้ว · ตั้งขั้วที่ต่อหลวมได้ที่ Properties เพื่อดูความร้อนที่จุดต่อ' },
  // sub = หัวข้อย่อยในกลุ่ม, badge = ป้ายเล็กที่มุมปุ่ม, tip = คำอธิบายเมื่อเอาเมาส์ชี้
  { type: 'main_breaker', label: 'เมนเบรกเกอร์ 2P · จ่ายลงบัสบาร์', sub: 'เมนของตู้ (วางช่องเมน)', badge: 'เมน', tip: 'เมนของตู้ วางในช่องเมนซ้ายสุด จ่ายไฟ L ลงบัสบาร์ให้ลูกย่อย' },
  { type: 'rcd_main', label: 'เมนกันดูด RCD/RCBO 2P · จ่ายลงบัสบาร์', sub: 'เมนของตู้ (วางช่องเมน)', badge: 'เมน', tip: 'เมนของตู้ วางในช่องเมนซ้ายสุด หรือในช่องเมนกันดูด (ถ้าตู้เปิดช่องนี้) จ่ายไฟ L ลงบัสบาร์ให้ลูกย่อย' },
  { type: 'mcb', label: 'ลูกย่อย MCB 1P แบบเสียบบัสบาร์', preset: { mount: 'bus' }, sub: 'ลูกย่อย (วางช่องลูกย่อย)' },
  { type: 'rcbo', label: 'ลูกย่อย RCBO 1P+N แบบเสียบบัสบาร์', preset: { mount: 'bus' }, sub: 'ลูกย่อย (วางช่องลูกย่อย)' },
  { type: 'mcb', label: 'ลูกย่อย MCB 1P แบบ 2 ขั้ว (เดินสายเอง)', preset: { mount: 'wired' }, sub: 'ลูกย่อย (วางช่องลูกย่อย)' },
  { type: 'rcbo', label: 'ลูกย่อย RCBO 1P+N แบบ 2 ขั้ว (เดินสายเอง)', preset: { mount: 'wired' }, sub: 'ลูกย่อย (วางช่องลูกย่อย)' },
  { type: 'spd', sub: 'อุปกรณ์เสริม (วางนอกตู้)' },
  { type: 'voltmeter', sub: 'อุปกรณ์เสริม (วางนอกตู้)' }, { type: 'ammeter', sub: 'อุปกรณ์เสริม (วางนอกตู้)' },
  { type: 'switch1', sub: 'สวิตช์' }, { type: 'switch2', sub: 'สวิตช์' },
  { type: 'switch4', sub: 'สวิตช์', tip: 'ต่อคั่นกลางระหว่างสวิตช์ 2 ทาง 2 ตัว ใช้เปิด-ปิดไฟจุดเดียวจาก 3 จุดขึ้นไป · คลิกปุ่มกดเพื่อสลับท่าตรง/ไขว้' },
  { type: 'dimmer', label: 'ดิมเมอร์หลอดไฟ', preset: { kind: 'lamp' }, sub: 'ปรับระดับและควบคุมอัตโนมัติ', tip: 'ต่อแทนสวิตช์ 1 ทาง ปรับความสว่าง 0–100% (คิดแบบง่าย)' },
  { type: 'dimmer', label: 'ตัวปรับรอบพัดลม', preset: { kind: 'fan' }, sub: 'ปรับระดับและควบคุมอัตโนมัติ', tip: 'ต่อแทนสวิตช์ 1 ทาง ปรับรอบพัดลมระดับ 1–5' },
  { type: 'photo_sw', sub: 'ปรับระดับและควบคุมอัตโนมัติ', tip: 'เปิดไฟเมื่อมืด ปิดเมื่อสว่าง (ใช้เวลาจากนาฬิกาจำลองบนแถบเครื่องมือ) ต้องต่อ N ด้วย' },
  { type: 'timer_sw', sub: 'ปรับระดับและควบคุมอัตโนมัติ', tip: 'เปิด-ปิดตามเวลาที่ตั้ง (ใช้เวลาจากนาฬิกาจำลองบนแถบเครื่องมือ) ต้องต่อ N ด้วย' },
  { type: 'motion_sw', sub: 'ปรับระดับและควบคุมอัตโนมัติ', tip: 'คลิกที่เซนเซอร์บนกระดาน = มีคนเดินผ่าน ไฟติดแล้วดับเองตามเวลาที่ตั้ง ต้องต่อ N ด้วย' },
  { type: 'socket', sub: 'เต้ารับและเครื่องใช้' }, { type: 'lamp', sub: 'เต้ารับและเครื่องใช้' }, { type: 'fan', sub: 'เต้ารับและเครื่องใช้' },
  { type: 'load', label: 'แอร์', preset: { kind: 'air', W: 1200, PF: 0.9 }, sub: 'เต้ารับและเครื่องใช้' },
  { type: 'load', label: 'เครื่องทำน้ำอุ่น', preset: { kind: 'heater', W: 4500, PF: 1 }, sub: 'เต้ารับและเครื่องใช้' },
  { type: 'load', label: 'ปั๊มน้ำ', preset: { kind: 'pump', W: 750, PF: 0.8 }, sub: 'เต้ารับและเครื่องใช้' },
  { type: 'load', label: 'โหลดทั่วไป', preset: { kind: 'general', W: 1000, PF: 1 }, sub: 'เต้ารับและเครื่องใช้' },
  // solar: แสดงเฉพาะในโหมดโซล่าเซลล์
  { type: 'pv_panel', solar: true, tip: 'แผงโซล่าเซลล์บนหลังคา · เดินสาย + (แดง) และ − (ดำ) เข้าขั้ว PV+ PV− ของอินเวอร์เตอร์ · สว่างตามแถบแสงแดด' },
  { type: 'inverter', solar: true, tip: 'อินเวอร์เตอร์ออนกริด (ฝั่ง AC) ต่อเข้าลูกย่อยของตัวเองในตู้ · จ่ายไฟตามแสงแดด และหยุดจ่ายเมื่อไฟการไฟฟ้าหาย' },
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
  return kind === 'N' ? 'N' : kind === 'G' ? 'G' : kind === 'SW' ? 'SWG' : kind === 'DCP' ? 'DCP' : kind === 'DCN' ? 'DCN' : 'L';
}
