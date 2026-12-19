// levels.js — โหมดฝึกหัด 6 โหมด: Sandbox + ด่าน 1–5
// ทุกด่าน "ตรวจผ่านจากพฤติกรรมไฟฟ้า" ไม่บังคับตำแหน่งวาง:
// โปรแกรมลองสับสวิตช์/เบรกเกอร์ จำลองไฟรั่ว/ลัดวงจรบนสำเนาของแบบงาน แล้วดูผลจากแกนจำลอง (solver.js)
// ไฟล์นี้ไม่ใช้ window/document จึงรัน Unit Test ใน Node.js ได้
import { emptyDoc } from './model.js';
import { DEFS, CU, termWorld, cuWidth, cuHeight, cuBarCount } from './catalog.js';
import { solve, circuitsOf, isConnected, probeVoltage, key, TRUE_EARTH } from './solver.js';

export const MODES = [
  { id: 'sandbox', name: 'Sandbox อิสระ', ready: true },
  {
    id: 'lv1', name: 'ด่าน 1: สายเมน & TN-C-S + หลักดิน', ready: true,
    brief: [
      'เดินสาย L และ N จากมิเตอร์เข้าเมนเบรกเกอร์ ด้วยสายที่รับกระแสได้ไม่น้อยกว่าพิกัดเมน',
      'เดินสาย N จากเมนเข้าบาร์ N ในตู้',
      'ต่อจุด N-G 1 จุดก่อนเข้า RCD (เช่น จากขั้ว N เข้าของเมนไปบาร์ G)',
      'ต่อบาร์ G ลงหลักดิน',
    ],
  },
  {
    id: 'lv2', name: 'ด่าน 2: วงจรแสงสว่าง (1 ทาง / บันได 2 ทาง)', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว ลูกย่อย MCB 10A รับไฟจากเมนแล้ว',
      'ต่อหลอด H1 ให้สวิตช์ 1 ทาง S1 เปิด-ปิดได้',
      'ต่อหลอด H2 แบบวงจรบันได ให้สวิตช์ 2 ทาง S2A และ S2B เปิด-ปิดได้จากทั้ง 2 จุด',
      'สวิตช์ต้องตัดสาย L (ใช้สายเทา/ดำเป็นสาย SW และ Traveler)',
    ],
  },
  {
    id: 'lv3', name: 'ด่าน 3: เต้ารับมีกราวด์ + RCBO', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว RCBO 16A 30mA รับไฟ L จากเมนแล้ว (ขั้ว N เข้าของ RCBO ยังไม่ได้ต่อ)',
      'ต่อเต้ารับ P1 และ P2 ผ่าน RCBO ทั้งสาย L และ N',
      'ต่อขา G ของเต้ารับทุกตัวลงบาร์ G',
      'ระวัง: ถ้าต่อ N ของเต้ารับตรงจากบาร์ N (ข้าม RCBO) เสียบเครื่องแล้ว RCBO จะตัดเอง',
    ],
  },
  {
    id: 'lv4', name: 'ด่าน 4: โหลดหนัก จับคู่สายกับเบรกเกอร์', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว มีลูกย่อย MCB 2 ตัว และ RCBO 1 ตัวในตู้ (ปรับพิกัดได้)',
      'ต่อเครื่องทำน้ำอุ่น 4500W และแอร์ 1200W แยกคนละวงจร',
      'เลือกพิกัดเบรกเกอร์และขนาดสายให้ผ่าน Ib ≤ In ≤ Iz',
      'สายไปเครื่องทำน้ำอุ่นยาว 25 m (กรอกความยาวที่แผง Properties) แรงดันตกต้องไม่เกิน 5%',
      'เครื่องทำน้ำอุ่นต้องมีเครื่องตัดไฟรั่ว ≤ 30 mA และทุกเครื่องต้องต่อสายดิน',
    ],
  },
  {
    id: 'lv5', name: 'ด่าน 5: บ้าน 2 ชั้น 11 วงจร (ไล่เช็ก/ซ่อม)', ready: true,
    brief: [
      'ตู้บ้าน 2 ชั้น 11 วงจรนี้มีจุดผิด 5 จุด หาให้เจอแล้วซ่อม',
      'ใช้โวลต์มิเตอร์ (V) แคลมป์มิเตอร์ (C) และคำเตือนในแผงด้านขวาช่วยไล่เช็ก',
      'เมื่อซ่อมครบ กด "ตรวจคำตอบ" ทุกข้อต้องผ่าน',
    ],
  },
];
export const modeById = (id) => MODES.find((m) => m.id === id) || MODES[0];

// ---------- ตัวช่วยสร้างแบบงาน ----------
function builder(store) {
  const add = (type, x, y, props = {}, extra = {}) => {
    const c = store.addComp(type, x, y, 0, props);
    if (extra.label) c.label = extra.label;
    if (extra.state) c.state = { ...c.state, ...extra.state };
    return c;
  };
  const seat = (c, cu, u) => store.placeInSlot(c, cu, u);
  const T = (c, t) => termWorld(c, t);
  const wire = (a, ta, b, tb, props = {}, pts = []) => {
    const def = { L: 2.5, N: 2.5, G: 2.5, SWG: 1.5, SWB: 1.5 };
    const type = props.type || 'L';
    return store.addWire({ c: a.id, t: ta }, { c: b.id, t: tb }, pts, { type, size: def[type], length: 10, ...props });
  };
  return { add, seat, T, wire };
}

// ระบบเมนมาตรฐาน: มิเตอร์ → เมน (ช่องเมน) → บาร์ N · จุดต่อ N-G ที่ขั้ว N เข้าของเมน → บาร์ G → หลักดิน
function buildBase(store, { slots = 6, cuX = 420, cuY = 200, mainType = 'main_breaker', mainProps = { rating: 50 }, meter = '15(45)A', wired = true } = {}) {
  const b = builder(store);
  const cu = b.add('consumer_unit', cuX, cuY, { slots });
  const W = cuWidth(slots);
  const m = b.add('meter', cuX - 140, cuY - 140, { rating: meter });
  const rod = b.add('earth_rod', cuX + W + 80, cuY + 220, { R: 5 });
  const mb = b.add(mainType, cuX - 400, cuY + 600, mainProps);
  b.seat(mb, cu, 0);
  if (wired) {
    const big = { size: 16, length: 5 };
    const Lin = b.T(mb, 'L_in'), Nin = b.T(mb, 'N_in'), Nout = b.T(mb, 'N_out');
    const mL = b.T(m, 'L_out'), mN = b.T(m, 'N_out');
    b.wire(m, 'L_out', mb, 'L_in', { type: 'L', ...big }, [[mL.x, cuY + 20], [Lin.x, cuY + 20]]);
    b.wire(m, 'N_out', mb, 'N_in', { type: 'N', ...big }, [[mN.x, cuY + 40], [Nin.x, cuY + 40]]);
    b.wire(mb, 'N_out', cu, 'N1', { type: 'N', size: 16, length: 0.5 }, [[Nout.x, cuY + 280], [cuX + 60, cuY + 280], [cuX + 60, cuY + CU.nBarY0]]);
    const g1 = b.T(cu, 'G1');
    b.wire(mb, 'N_in', cu, 'G1', { type: 'G', size: 16, length: 0.5 }, [[Nin.x, cuY + 100], [g1.x, cuY + 100]]);
    const gk = 'G' + cuBarCount(slots), gp = b.T(cu, gk);
    b.wire(cu, gk, rod, 'E', { type: 'G', size: 10, length: 5 }, [[cuX + W + 80, gp.y]]);
  }
  return { b, cu, m, rod, mb, W, H: cuHeight(slots) };
}

// สายจากเบรกเกอร์ในตู้ไปอุปกรณ์ใต้ตู้ ผ่านช่องทางเดินสาย (lane) แนวนอน
function laneWire(b, from, ft, to, tt, laneY, props) {
  const a = b.T(from, ft), z = b.T(to, tt);
  return b.wire(from, ft, to, tt, props, [[a.x, laneY], [z.x, laneY]]);
}
// สายพ่วงไฟ L จากเมนไปลูกย่อยตัวแรก แล้วพ่วงต่อตัวถัดไป
function busWire(b, cu, from, ft, to, props) {
  const a = b.T(from, ft), z = b.T(to, 'L_in');
  const pts = from.slot < 2 ? [[a.x, cu.y + 300], [z.x - 10, cu.y + 300], [z.x - 10, cu.y + 116]] : [[a.x, cu.y + 116], [z.x, cu.y + 116]];
  return b.wire(from, ft, to, 'L_in', { type: 'L', size: 16, length: 0.5, ...props }, pts);
}

export function newSandbox(store) {
  store.replaceDoc(emptyDoc('Sandbox อิสระ', 'sandbox'));
  store.addComp('consumer_unit', 400, 200, 0, { slots: 8 });
  store.view = { x: 40, y: 20, zoom: 1 };
}

// ---------- ตั้งกระดานเริ่มต้นของแต่ละโหมด ----------
export function setupMode(store, id) {
  const mode = modeById(id);
  if (mode.id === 'sandbox') return newSandbox(store);
  store.replaceDoc(emptyDoc(mode.name, mode.id));
  SETUPS[mode.id](store);
  store.view = { x: 20, y: 10, zoom: mode.id === 'lv5' ? 0.45 : 0.8 };
}

const SETUPS = {
  lv1(store) {
    buildBase(store, { slots: 4, mainProps: { rating: 40 }, wired: false });
  },
  lv2(store) {
    const { b, cu, mb } = buildBase(store, { slots: 4, mainProps: { rating: 40 } });
    const cb = b.add('mcb', 0, 1200, { rating: 10, curve: 'B', circuit: 'แสงสว่าง' }); b.seat(cb, cu, 2);
    busWire(b, cu, mb, 'L_out', cb, { size: 4 });
    const y0 = cu.y + cuHeight(4) + 200;
    b.add('switch1', cu.x + 140, y0, {}, { label: 'S1' });
    b.add('lamp', cu.x + 140, y0 + 180, { watt: 18 }, { label: 'H1' });
    b.add('switch2', cu.x + 360, y0, {}, { label: 'S2A' });
    b.add('switch2', cu.x + 600, y0, {}, { label: 'S2B' });
    b.add('lamp', cu.x + 480, y0 + 180, { watt: 18 }, { label: 'H2' });
  },
  lv3(store) {
    const { b, cu, mb } = buildBase(store, { slots: 4, mainProps: { rating: 40 } });
    const rb = b.add('rcbo', 0, 1200, { rating: 16, sens: 30, circuit: 'เต้ารับ' }); b.seat(rb, cu, 2);
    busWire(b, cu, mb, 'L_out', rb, { size: 4 });
    const y0 = cu.y + cuHeight(4) + 220;
    b.add('socket', cu.x + 200, y0, { plugW: 0 }, { label: 'P1' });
    b.add('socket', cu.x + 440, y0, { plugW: 0 }, { label: 'P2' });
  },
  lv4(store) {
    const { b, cu, mb } = buildBase(store, { slots: 6, mainProps: { rating: 50 } });
    const c1 = b.add('mcb', 0, 1200, { rating: 16, curve: 'C' }); b.seat(c1, cu, 2);
    const c2 = b.add('mcb', 0, 1200, { rating: 16, curve: 'C' }); b.seat(c2, cu, 3);
    const r1 = b.add('rcbo', 0, 1200, { rating: 16, sens: 30 }); b.seat(r1, cu, 4);
    busWire(b, cu, mb, 'L_out', c1, { size: 10 });
    busWire(b, cu, c1, 'L_in', c2, { size: 10 });
    busWire(b, cu, c2, 'L_in', r1, { size: 10 });
    const y0 = cu.y + cuHeight(6) + 240;
    b.add('load', cu.x + 180, y0, { kind: 'heater', W: 4500, PF: 1 }, { label: 'WH1' });
    b.add('load', cu.x + 480, y0, { kind: 'air', W: 1200, PF: 0.9 }, { label: 'AC1' });
  },
  lv5(store) { buildHouse(store); },
};

// ---------- ด่าน 5: บ้าน 2 ชั้น 11 วงจร (มีจุดผิดฝังไว้ 5 จุด) ----------
// จุดผิด: (1) N-G จุดที่ 2 หลังเมนกันดูด (2) สวิตช์แสงสว่างชั้น 2 ตัดสาย N
//        (3) เต้ารับชั้น 2 ไม่ต่อสายดิน (4) แอร์ 18000 BTU ใช้ MCB 10A (5) น้ำอุ่น 1 ใช้ MCB 32A กับสาย 2.5 mm²
export const HOUSE_CIRCUITS = [
  { name: 'แสงสว่าง ชั้น 1', In: 10, curve: 'B', size: 1.5, len: 20, dev: 'lamp', W: 18, sw: true },
  { name: 'แสงสว่าง ชั้น 2', In: 10, curve: 'B', size: 1.5, len: 25, dev: 'lamp', W: 18, sw: true, swOnN: true },
  { name: 'เต้ารับ โถง/โรงรถ', In: 16, size: 2.5, len: 20, dev: 'socket', W: 300 },
  { name: 'เต้ารับ ห้องครัว', In: 20, size: 2.5, len: 15, dev: 'socket', W: 1500 },
  { name: 'เต้ารับ ชั้น 2', In: 16, size: 2.5, len: 25, dev: 'socket', W: 300, noEarth: true },
  { name: 'แอร์ ห้องนอน 1', In: 16, size: 2.5, len: 15, dev: 'load', kind: 'air', W: 1200, PF: 0.9 },
  { name: 'แอร์ ห้องนอน 2', In: 10, size: 2.5, len: 15, dev: 'load', kind: 'air', W: 2400, PF: 0.9 },
  { name: 'แอร์ ห้องนอน 3', In: 16, size: 2.5, len: 20, dev: 'load', kind: 'air', W: 1200, PF: 0.9 },
  { name: 'ปั๊มน้ำ', In: 16, size: 2.5, len: 10, dev: 'load', kind: 'pump', W: 750, PF: 0.8 },
  { name: 'น้ำอุ่น ห้องน้ำ 1', In: 32, size: 2.5, len: 15, dev: 'load', kind: 'heater', W: 4500, PF: 1 },
  { name: 'น้ำอุ่น ห้องน้ำ 2', In: 20, size: 2.5, len: 15, dev: 'load', kind: 'heater', W: 3500, PF: 1, sw: true },
];

function buildHouse(store) {
  const slots = 12;
  const { b, cu, mb, W, H } = buildBase(store, {
    slots, cuX: 460, cuY: 220, mainType: 'rcd_main', mainProps: { kind: 'RCBO', rating: 63, sens: 30 }, meter: '30(100)A',
  });
  const bottom = cu.y + H;
  let prev = mb, prevT = 'L_out';
  HOUSE_CIRCUITS.forEach((ci, i) => {
    const cb = b.add('mcb', 0, 3000, { rating: ci.In, curve: ci.curve || 'C', circuit: ci.name });
    cb.label = 'C' + (i + 1);
    b.seat(cb, cu, 2 + i);
    busWire(b, cu, prev, prevT, cb, {});
    prev = cb; prevT = 'L_in';

    const dx = cu.x + 120 + i * 150, dy = bottom + 560;
    const p = { type: 'L', size: ci.size, length: ci.len };
    const laneL = bottom + 60 + i * 10, laneN = bottom + 200 + i * 10, laneG = bottom + 340 + i * 10;
    let dev;
    if (ci.dev === 'lamp') dev = b.add('lamp', dx, dy, { watt: ci.W }, { label: 'H' + (i + 1) });
    else if (ci.dev === 'socket') dev = b.add('socket', dx, dy, { plugW: ci.W }, { label: 'P' + (i + 1) });
    else dev = b.add('load', dx, dy, { kind: ci.kind, W: ci.W, PF: ci.PF }, { label: { air: 'AC', pump: 'PM', heater: 'WH' }[ci.kind] + (i + 1) });
    const nTerm = 'N' + (i + 3);
    const nP = b.T(cu, nTerm), nx = cu.x - 20 - i * 10;
    const nWire = (to, tt) => {
      const fz = b.T(to, tt);
      return b.wire(cu, nTerm, to, tt, { type: 'N', size: ci.size, length: ci.len }, [[nx, nP.y], [nx, laneN], [fz.x, laneN]]);
    };
    if (ci.sw) {
      const sw = b.add('switch1', dx, dy - 150, {}, { label: 'S' + (i + 1), state: { on: ci.dev === 'lamp' } });
      if (ci.swOnN) {
        // จุดผิด: สวิตช์อยู่ฝั่ง N — สาย L จาก MCB เข้าหลอดตรง
        laneWire(b, cb, 'L_out', dev, 'L', laneL, p);
        const dn = b.T(dev, 'N'), si = b.T(sw, 'L_in');
        b.wire(dev, 'N', sw, 'L_in', { type: 'SWG', size: ci.size, length: 3 }, [[dn.x, dy - 70], [si.x + 30, dy - 70], [si.x + 30, si.y - 20], [si.x, si.y - 20]]);
        nWire(sw, 'L_out');
      } else {
        laneWire(b, cb, 'L_out', sw, 'L_in', laneL, p);
        b.wire(sw, 'L_out', dev, 'L', { type: 'SWG', size: ci.size, length: 3 });
        nWire(dev, 'N');
      }
    } else {
      laneWire(b, cb, 'L_out', dev, 'L', laneL, p);
      nWire(dev, 'N');
    }
    if (DEFS[dev.type].faults && !ci.noEarth) {
      const gT = 'G' + (i + 2), gp = b.T(cu, gT), gx = cu.x + W + 30 + i * 10, gy = cu.y - 20 - i * 10;
      const dz = b.T(dev, 'G');
      b.wire(cu, gT, dev, 'G', { type: 'G', size: ci.size, length: ci.len }, [[gp.x, gy], [gx, gy], [gx, laneG], [dz.x, laneG]]);
    }
  });
  // จุดผิด: N-G จุดที่ 2 ที่บาร์ N (หลังเมนกันดูด)
  const n2 = b.T(cu, 'N2'), g13 = b.T(cu, 'G13');
  b.wire(cu, 'N2', cu, 'G13', { type: 'G', size: 2.5, length: 0.5 }, [[n2.x + 20, n2.y], [n2.x + 20, cu.y + 110], [g13.x, cu.y + 110]]);
}

// ---------- ตรวจคำตอบ ----------
const clone = (doc) => JSON.parse(JSON.stringify({ comps: doc.comps, wires: doc.wires }));
function variant(doc, patch) { // patch: { compId: { state, props } }
  const d = clone(doc);
  for (const [id, p] of Object.entries(patch)) {
    const c = d.comps.find((x) => x.id === id); if (!c) continue;
    if (p.state) c.state = { ...c.state, ...p.state };
    if (p.props) c.props = { ...c.props, ...p.props };
  }
  return d;
}
const byLabel = (doc, label) => doc.comps.find((c) => c.label === label);
const ofType = (doc, ...types) => doc.comps.filter((c) => types.includes(c.type));
const protOn = (doc) => Object.fromEntries(doc.comps.filter((c) => DEFS[c.type].protect).map((c) => [c.id, { state: { on: true, tripped: null } }]));
const noFaults = (doc) => Object.fromEntries(doc.comps.filter((c) => DEFS[c.type].faults).map((c) => [c.id, { state: { fault: null } }]));
const meterOK = (doc) => Object.fromEntries(ofType(doc, 'meter').map((c) => [c.id, { state: { blown: false } }]));
function merge(...ps) {
  const o = {};
  for (const p of ps) for (const [k, v] of Object.entries(p)) o[k] = { state: { ...(o[k]?.state || {}), ...(v.state || {}) }, props: { ...(o[k]?.props || {}), ...(v.props || {}) } };
  return o;
}
// จำลองในสภาพเบรกเกอร์สับขึ้นทุกตัว ไม่มีความผิดปกติจำลอง แล้วใส่การทดลอง (patch)
const runOK = (doc, patch = {}, opts = {}) => { const d = variant(doc, merge(protOn(doc), noFaults(doc), meterOK(doc), patch)); return { d, r: solve(d, opts) }; };
const touchV = (r, c, t) => { const v = probeVoltage(r, key(c.id, t), TRUE_EARTH); return v === null ? 0 : v; };
const item = (text, ok, hint = '') => ({ text, ok: !!ok, hint: ok ? '' : hint });

// อุปกรณ์ป้องกันที่จ่ายไฟให้โหลดตัวนี้โดยตรง
function feederOf(doc, loadId) {
  const cm = circuitsOf(doc);
  return Object.keys(cm).filter((id) => cm[id].loads.includes(loadId)).map((id) => doc.comps.find((c) => c.id === id));
}

export function checkMode(doc, id) {
  const C = CHECKS[id];
  if (!C) return [];
  try { return C(doc); } catch (e) { return [item('ตรวจไม่ได้: ' + e.message, false)]; }
}

const CHECKS = {
  lv1(doc) {
    const mb = ofType(doc, 'main_breaker', 'rcd_main')[0], cu = ofType(doc, 'consumer_unit')[0];
    const m = ofType(doc, 'meter')[0], rod = ofType(doc, 'earth_rod')[0];
    if (!mb || !cu || !m || !rod) return [item('ต้องมีมิเตอร์ ตู้ เมนเบรกเกอร์ และหลักดินบนกระดาน', false)];
    const { r } = runOK(doc);
    const off = runOK(doc, { [mb.id]: { state: { on: false } } }).r;
    const feeders = doc.wires.filter((w) => [w.from.c, w.to.c].includes(m.id));
    const minIz = feeders.length ? Math.min(...feeders.map((w) => r.wires[w.id]?.Iz ?? 0)) : 0;
    return [
      item('มิเตอร์จ่ายไฟเข้าเมนเบรกเกอร์ทั้ง L และ N', r.terminals[key(mb.id, 'L_in')] === 'L' && isConnected(doc, key(m.id, 'N_out'), key(mb.id, 'N_in')), 'ตรวจสาย L และ N จากมิเตอร์เข้าขั้วบนของเมน'),
      item('บาร์ N ได้ไฟผ่านเมน (สับเมนลงแล้วบาร์ N ถูกตัด)', r.terminals[key(cu.id, 'N1')] === 'N' && off.terminals[key(cu.id, 'N1')] !== 'N', 'เดินสาย N จากขั้ว N ออกของเมนเข้าบาร์ N'),
      item('จุดต่อ N-G 1 จุด อยู่ก่อน RCD (TN-C-S)', r.notes.some((n) => n.includes('N-G')), 'ต่อสายจากขั้ว N เข้าของเมนไปบาร์ G เพียง 1 จุด'),
      item('บาร์ G ต่อลงหลักดิน', isConnected(doc, key(cu.id, 'G1'), key(rod.id, 'E')), 'เดินสาย G จากบาร์ G ไปหลักดิน'),
      item(`สายเมนรับกระแสได้ไม่น้อยกว่าพิกัดเมน ${mb.props.rating} A (Iz ≥ In)`, feeders.length >= 2 && minIz >= Number(mb.props.rating), 'สาย 10 mm² (Iz ≈ 46 A) ใช้กับเมน 40 A ได้'),
      item('ไม่มีลัดวงจรหรือเบรกเกอร์ทริป และเมนมีไฟ', !r.events.length && r.terminals[key(mb.id, 'L_in')] === 'L'),
    ];
  },
  lv2(doc) {
    const s1 = byLabel(doc, 'S1'), h1 = byLabel(doc, 'H1'), sa = byLabel(doc, 'S2A'), sb = byLabel(doc, 'S2B'), h2 = byLabel(doc, 'H2');
    const cb = ofType(doc, 'mcb')[0];
    if (!s1 || !h1 || !sa || !sb || !h2 || !cb) return [item('ต้องมี S1, H1, S2A, S2B, H2 และ MCB บนกระดาน (อย่าเปลี่ยนชื่อ)', false)];
    const st = (on1, pa, pb) => ({ [s1.id]: { state: { on: on1 } }, [sa.id]: { state: { pos: pa } }, [sb.id]: { state: { pos: pb } } });
    const R = (on1, pa, pb) => runOK(doc, st(on1, pa, pb)).r;
    const a = R(true, 1, 1), b = R(false, 1, 1);
    const combos = { 11: a, 21: R(true, 2, 1), 12: R(true, 1, 2), 22: R(true, 2, 2) };
    const on = (x) => combos[x].comps[h2.id].on;
    const offKey = Object.keys(combos).find((x) => !on(x));
    const r2off = offKey ? combos[offKey] : null;
    const cbOff = runOK(doc, merge(st(true, 1, 1), { [cb.id]: { state: { on: false } } })).r;
    const anyEvent = [b, ...Object.values(combos)].some((x) => x.events.length);
    return [
      item('สวิตช์ S1 เปิด-ปิดหลอด H1 ได้', a.comps[h1.id].on && !b.comps[h1.id].on, 'S1 ต้องต่ออนุกรมกับหลอด H1'),
      item('สวิตช์บันได S2A / S2B เปิด-ปิดหลอด H2 ได้จากทั้ง 2 จุด', on(11) !== on(21) && on(11) !== on(12) && on(11) === on(22), 'COM ตัวหนึ่งรับไฟ L, COM อีกตัวไปหลอด, T1–T1 และ T2–T2 ต่อถึงกัน (Traveler)'),
      item('สวิตช์ตัดสาย L: ปิดสวิตช์แล้วขั้วหลอดไม่มีไฟค้าง', a.comps[h1.id].on && touchV(b, h1, 'L') < 50 && touchV(b, h1, 'N') < 50 && (!r2off || (touchV(r2off, h2, 'L') < 50 && touchV(r2off, h2, 'N') < 50)), 'ให้สวิตช์อยู่บนสาย L (สายจาก MCB) ไม่ใช่สาย N'),
      item('หลอดรับไฟผ่านลูกย่อย MCB (สับ MCB ลงแล้วหลอดดับ)', !cbOff.comps[h1.id].on && !cbOff.comps[h2.id].on && a.comps[h1.id].on),
      item('วงจรแสงสว่างผ่าน Ib ≤ In ≤ Iz', a.comps[cb.id]?.check?.ok === true, 'สาย 1.5 mm² (Iz ≈ 14 A) ใช้กับ MCB 10 A ได้'),
      item('ไม่มีลัดวงจรไม่ว่าจะโยกสวิตช์อย่างไร', a.comps[h1.id].on && !anyEvent),
    ];
  },
  lv3(doc) {
    const ps = ofType(doc, 'socket'), rb = ofType(doc, 'rcbo')[0];
    const cu = ofType(doc, 'consumer_unit')[0];
    if (!ps.length || !rb || !cu) return [item('ต้องมีเต้ารับ RCBO และตู้บนกระดาน', false)];
    const { r } = runOK(doc);
    const rOff = runOK(doc, { [rb.id]: { state: { on: false } } }).r;
    const powered = ps.every((p) => (probeVoltage(r, key(p.id, 'L'), key(p.id, 'N')) || 0) > 200 && (probeVoltage(rOff, key(p.id, 'L'), key(p.id, 'N')) || 0) < 1);
    const earthed = ps.every((p) => isConnected(doc, key(p.id, 'G'), key(cu.id, 'G1')));
    const leakTrip = ps.every((p) => runOK(doc, { [p.id]: { state: { fault: 'leak' } } }).r.events.some((e) => e.cause === 'leak'));
    const noNuisance = ps.every((p) => !runOK(doc, { [p.id]: { props: { plugW: 1500 } } }).r.events.length);
    const shortTrip = ps.every((p) => runOK(doc, { [p.id]: { state: { fault: 'shortLN' } } }).r.events.some((e) => e.id === rb.id && e.cause === 'short'));
    return [
      item('เต้ารับทุกตัวมีไฟ 220 V และรับไฟผ่าน RCBO', powered, 'ต่อ L และ N ของเต้ารับจากขั้วล่างของ RCBO'),
      item('ขา G ของเต้ารับทุกตัวต่อลงบาร์ G', earthed, 'เดินสายเขียว-เหลืองจากบาร์ G ไปขา G'),
      item('ทดสอบไฟรั่ว 35 mA ที่เต้ารับทุกตัว → RCBO ตัด', leakTrip, 'ไฟรั่วต้องมีทางลงดินผ่านสาย G'),
      item('เสียบเครื่อง 1500 W แล้ว RCBO ไม่ตัดเอง (N กลับผ่าน RCBO)', powered && noNuisance, 'สาย N ของเต้ารับต้องต่อจาก N ออกของ RCBO ไม่ใช่จากบาร์ N ตรง'),
      item('ลัดวงจรที่เต้ารับ → RCBO ตัดทันที', shortTrip),
      item('วงจรเต้ารับผ่าน Ib ≤ In ≤ Iz', r.comps[rb.id]?.check?.ok === true, 'สาย 2.5 mm² (Iz ≈ 20 A) ใช้กับ RCBO 16 A ได้'),
    ];
  },
  lv4(doc) {
    const wh = ofType(doc, 'load').find((c) => c.props.kind === 'heater'), ac = ofType(doc, 'load').find((c) => c.props.kind === 'air');
    if (!wh || !ac) return [item('ต้องมีเครื่องทำน้ำอุ่นและแอร์บนกระดาน', false)];
    const { r } = runOK(doc);
    const fw = feederOf(doc, wh.id), fa = feederOf(doc, ac.id);
    const ocOf = (fs) => fs.filter((f) => DEFS[f.type].protect({ ...f, state: f.state }).oc);
    const okCheck = (fs) => ocOf(fs).length > 0 && ocOf(fs).every((f) => r.comps[f.id]?.check?.ok === true);
    const leak = runOK(doc, { [wh.id]: { state: { fault: 'leak' } } }).r;
    const cu = ofType(doc, 'consumer_unit')[0];
    const grounded = !!cu && [wh, ac].every((x) => isConnected(doc, key(x.id, 'G'), key(cu.id, 'G1')));
    return [
      item('น้ำอุ่นและแอร์ทำงานพร้อมกันได้ ไม่มีเบรกเกอร์ทริปหรือใช้งานเกินพิกัด', r.comps[wh.id].on && r.comps[ac.id].on && !r.events.length && !(r.overloads || []).length),
      item('น้ำอุ่นและแอร์แยกคนละวงจร', fw.length > 0 && fa.length > 0 && !fw.some((f) => fa.includes(f)), 'ต่อแต่ละเครื่องกับเบรกเกอร์ของตัวเอง'),
      item('วงจรน้ำอุ่นผ่าน Ib ≤ In ≤ Iz', okCheck(fw), 'น้ำอุ่น 4500 W ≈ 20.5 A → เบรกเกอร์ 25 A กับสาย 4 mm² หรือ 32 A กับสาย 6 mm²'),
      item('วงจรแอร์ผ่าน Ib ≤ In ≤ Iz', okCheck(fa), 'แอร์ 1200 W ≈ 6 A → เบรกเกอร์ 10–16 A กับสาย 2.5 mm²'),
      item('แรงดันตกที่น้ำอุ่นและแอร์ไม่เกิน 5%', r.comps[wh.id].on && r.comps[ac.id].on && r.comps[wh.id].vdrop <= 5 && r.comps[ac.id].vdrop <= 5, 'ถ้าสายยาว ให้เพิ่มขนาดสาย'),
      item('น้ำอุ่นมีเครื่องตัดไฟรั่ว ≤ 30 mA (ทดสอบรั่วแล้วตัด)', leak.events.some((e) => e.cause === 'leak'), 'ใช้ RCBO 30 mA กับวงจรน้ำอุ่น และต่อสายดินที่เครื่อง'),
      item('เครื่องทั้งสองต่อสายดิน', grounded),
    ];
  },
  lv5(doc) {
    const sw = ofType(doc, 'switch1');
    const allOn = Object.fromEntries(sw.map((s) => [s.id, { state: { on: true } }]));
    const { r } = runOK(doc);
    const nr = { noRcd: true }; // ข้อ 2–5 และ 7 ตรวจแม้เมนกันดูดยังตัดเองอยู่
    const rn = runOK(doc, {}, nr).r;
    const rAll = runOK(doc, allOn, nr).r;
    const lightsOff = runOK(doc, Object.fromEntries(sw.map((s) => [s.id, { state: { on: false } }])), nr).r;
    const ocs = doc.comps.filter((c) => DEFS[c.type].protect?.({ ...c, state: c.state })?.oc && rn.comps[c.id]?.check);
    const heaters = ofType(doc, 'load').filter((c) => c.props.kind === 'heater');
    const leakOK = heaters.every((h) => runOK(doc, merge(allOn, { [h.id]: { state: { fault: 'leak' } } })).r.events.some((e) => e.cause === 'leak'));
    const lamps = ofType(doc, 'lamp');
    const loads = doc.comps.filter((c) => ['lamp', 'load'].includes(c.type) || (c.type === 'socket' && Number(c.props.plugW) > 0));
    return [
      item('เมนกันดูดไม่ตัดเองเมื่อใช้ไฟ (จุดต่อ N-G 1 จุด ก่อน RCD)', !r.events.length && r.notes.some((n) => n.includes('N-G')), 'มองหาสาย N-G ที่เกินมา'),
      item('ทุกวงจรผ่าน Ib ≤ In ≤ Iz', ocs.length > 0 && ocs.every((c) => rn.comps[c.id].check.ok), 'ดูเบรกเกอร์ที่ใหญ่เกินสาย'),
      item('ไม่มีสายร้อนเกินพิกัด และไม่มีเบรกเกอร์ใช้งานเกินพิกัด', rn.hasSource && !rn.events.length && !Object.values(rn.wires).some((w) => w.heat === 'hot') && !(rn.overloads || []).length, 'ใช้แคลมป์มิเตอร์วัดกระแสเทียบพิกัดเบรกเกอร์'),
      item('สวิตช์ทุกตัวตัดสาย L (ปิดสวิตช์แล้วหลอดไม่มีไฟค้าง)', lamps.length > 0 && lamps.every((h) => rAll.comps[h.id]?.on) && lamps.every((h) => touchV(lightsOff, h, 'L') < 50 && touchV(lightsOff, h, 'N') < 50), 'ปิดสวิตช์แล้วใช้โวลต์มิเตอร์วัดขั้วหลอดเทียบหลักดิน'),
      item('เต้ารับและเครื่องใช้ทุกตัวต่อสายดิน', !rn.warnings.some((w) => w.includes('ยังไม่ได้ต่อสายดิน'))),
      item('ทดสอบไฟรั่วที่เครื่องทำน้ำอุ่นทุกเครื่อง → เครื่องตัดไฟรั่วตัด', heaters.length > 0 && leakOK),
      item('เปิดสวิตช์ทุกตัว โหลดทุกตัวทำงาน', loads.length > 0 && loads.every((c) => rAll.comps[c.id]?.on)),
    ];
  },
};
