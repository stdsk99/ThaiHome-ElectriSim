// solver.js — แกนจำลองไฟฟ้า (แยกจากหน้าจอ รัน Unit Test ใน Node.js ได้)
//
// ขั้นที่ 1 ตรวจลัดวงจรจากโครงข่ายการเชื่อมต่อ (Netlist)
//   รวมขั้วที่ต่อถึงกันด้วยสายไฟ/หน้าสัมผัสที่ปิดอยู่เป็นจุดต่อ (node) เดียวกัน
//   ถ้า L ของมิเตอร์ชนกับ N โดยไม่ผ่านโหลด = ลัดวงจร → ตัวป้องกันที่ใกล้จุดเกิดเหตุที่สุดทริปทันที
// ขั้นที่ 2 คำนวณแรงดันและกระแสทั้งวงจร (Nodal Analysis)
//   สายไฟ = ความต้านทานตามขนาดและความยาว, โหลด = ความต้านทานเทียบเท่า V²/S,
//   หลักดิน = ความต้านทานดิน, ดินฝั่งหม้อแปลงต่อกับ N ของการไฟฟ้า
//   แล้วตรวจ: Magnetic trip, RCD (กระแสขา L + กระแสขา N ไม่เป็นศูนย์ = มีไฟรั่ว), Thermal trip
// ขั้นที่ 3 รายงาน: สายร้อน, แรงดันตก, Ib ≤ In ≤ Iz, จุดต่อ N-G (TN-C-S), สายดิน, แรงดันสัมผัส
//
// หมายเหตุ: คิดแบบค่าขนาด (ไม่คิดมุมเฟสของ PF) เพื่อให้เข้าใจง่าย ผลจึงเป็นค่าประมาณเพื่อการเรียนรู้

import {
  DEFS, V_NOMINAL, WIRE_IZ, RHO_CU, R_LINK, R_SUPPLY_EARTH, Z_SUPPLY, LEAK_A,
  DEFAULT_WIRE, magMultiple, meterMaxA, CU, BUS_MAINS, isPlugOn, busRating, cuZone, cuFeedZone, hasRcdSlot,
  docClock, dimFactor, timedClosed, JOINT_WARM_W, JOINT_HOT_W,
} from './catalog.js';
import { pvSources, pvIslandCheck, pvSummary, isInverter, hasSolar, pvDcLinks, pvDcWarnings, invKW } from './solar.js';

export const key = (cid, tid) => cid + ':' + tid;
export const TRUE_EARTH = '__TRUE_EARTH';
const TE = TRUE_EARTH;

class DSU {
  constructor() { this.p = new Map(); }
  add(a) { if (!this.p.has(a)) this.p.set(a, a); }
  find(a) {
    if (!this.p.has(a)) return null;
    let r = a; while (this.p.get(r) !== r) r = this.p.get(r);
    while (this.p.get(a) !== r) { const n = this.p.get(a); this.p.set(a, r); a = n; }
    return r;
  }
  union(a, b) { this.add(a); this.add(b); const ra = this.find(a), rb = this.find(b); if (ra !== rb) this.p.set(ra, rb); }
}

const wireProps = (w) => ({ ...DEFAULT_WIRE, ...(w.props || {}) });
export const wireR = (w) => { const p = wireProps(w); return Math.max(1e-4, RHO_CU * Number(p.length) / Number(p.size)); };
export const wireIz = (w) => WIRE_IZ[wireProps(w).size] ?? Infinity;

// ---------- บัสบาร์ L ในตู้ (ต่ออัตโนมัติตามตำแหน่งในช่อง) ----------
// เมน (main_breaker / rcd_main) ในช่องจ่ายบัสบาร์: L ออก → บัสบาร์ · ลูกย่อยแบบเสียบในช่องลูกย่อย: บัสบาร์ → L เข้า
// ช่องจ่ายบัสบาร์ = ช่องเมน (ตู้แบบเดิม) หรือช่องเมนกันดูด (ตู้ที่เปิดช่องเมนกันดูด: มิเตอร์ → เมน → เมนกันดูด → บัสบาร์)
export const busKey = (cuId) => key(cuId, 'BUS');
export function busLinks(circuit) {
  const out = [];
  const cus = new Map(circuit.comps.filter((c) => c.type === 'consumer_unit').map((c) => [c.id, c.props]));
  for (const c of circuit.comps) {
    if (!c.parent || !cus.has(c.parent)) continue;
    const P = cus.get(c.parent), zone = cuZone(c.slot, P);
    if (zone === cuFeedZone(P) && BUS_MAINS.includes(c.type)) out.push({ a: key(c.id, 'L_out'), b: busKey(c.parent), cu: c.parent, comp: c.id, role: 'main' });
    else if (zone === 'sub' && isPlugOn(c)) out.push({ a: busKey(c.parent), b: key(c.id, 'L_in'), cu: c.parent, comp: c.id, role: 'feed' });
  }
  return out;
}

// ---------- โครงข่ายการเชื่อมต่อ (ไม่สนความต้านทาน) ----------
// ctx = { clock, enabled:Set(สวิตช์ตั้งเวลา/แสงแดดที่มีไฟเลี้ยง), allOn, open:Set(อุปกรณ์ที่ให้ถือว่าเปิดวงจร) } — ดู makeCtx()
function buildGraph(circuit, states, skipWires, ctx = {}) {
  const dsu = new DSU();
  const adj = new Map();
  const termsOf = new Map();
  const addAdj = (a, b, edge) => {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push({ to: b, edge }); adj.get(b).push({ to: a, edge });
  };
  for (const c of circuit.comps) {
    const def = DEFS[c.type]; if (!def) continue;
    const ids = new Set(def.terms(c.props).map((t) => t.id));
    termsOf.set(c.id, ids);
    for (const id of ids) dsu.add(key(c.id, id));
  }
  for (const w of circuit.wires) {
    if (skipWires?.has(w.id)) continue;
    // สายขาดใน (ตั้งโจทย์/ด่านหาจุดเสีย): ไม่มีทางต่อทางไฟฟ้า · ctx.asBuilt = ดูตามแบบที่เดินสายไว้ (ใช้ตรวจแบบ/Load Schedule)
    if (w.props?.cut && !ctx.asBuilt) continue;
    const a = key(w.from.c, w.from.t), b = key(w.to.c, w.to.t);
    if (!termsOf.get(w.from.c)?.has(w.from.t) || !termsOf.get(w.to.c)?.has(w.to.t)) continue;
    dsu.union(a, b); addAdj(a, b, { kind: 'wire', id: w.id });
  }
  for (const c of circuit.comps) {
    const def = DEFS[c.type]; if (!def) continue;
    if (ctx.open?.has(c.id)) continue;
    const view = { ...c, state: states[c.id] || {} };
    for (const [ta, tb] of def.links(view, ctx)) {
      const a = key(c.id, ta), b = key(c.id, tb);
      dsu.union(a, b); addAdj(a, b, { kind: 'link', comp: c.id, pole: ta });
    }
    // จุดต่อหลวม (ยังต่อถึงกัน แต่มีความต้านทาน) นับเป็นทางต่อในโครงข่าย
    for (const r of def.resist?.(view) || []) {
      const a = key(c.id, r.a), b = key(c.id, r.b);
      dsu.union(a, b); addAdj(a, b, { kind: 'res', comp: c.id, pole: r.a });
    }
  }
  for (const bl of busLinks(circuit)) { dsu.union(bl.a, bl.b); addAdj(bl.a, bl.b, { kind: 'bus', comp: bl.comp, cu: bl.cu }); }
  return { dsu, adj };
}

// ---------- บริบทการจำลอง: นาฬิกา, สวิตช์ตั้งเวลา/แสงแดดที่มีไฟเลี้ยง, ดิมเมอร์ ----------
// enabled: สวิตช์ตั้งเวลา/แสงแดดที่ขั้ว L เข้าต่อถึงสาย L และขั้ว N ต่อถึงสาย N ของมิเตอร์ (วงจรในตัวมีไฟเลี้ยง)
// scale  : สัดส่วนกำลังของโหลดที่อยู่ปลายดิมเมอร์ (เช่น ดิมเมอร์ 50% → โหลด 0.5) · dimLoads: อุปกรณ์ปลายทางของดิมเมอร์แต่ละตัว
export function makeCtx(circuit, states, extra = {}) {
  const ctx = { clock: docClock(circuit), enabled: new Set(), scale: new Map(), dimLoads: new Map(), bypassed: new Set(), ...extra };
  const meter = circuit.comps.find((c) => DEFS[c.type]?.source);
  const timed = circuit.comps.filter((c) => DEFS[c.type]?.timed);
  const dims = circuit.comps.filter((c) => DEFS[c.type]?.dimmer);
  if (timed.length && meter && !states[meter.id]?.blown) {
    const g = buildGraph(circuit, states, null, { ...ctx, open: new Set(timed.map((c) => c.id)) });
    const rL = g.dsu.find(key(meter.id, 'L_out')), rN = g.dsu.find(key(meter.id, 'N_out'));
    for (const t of timed) if (g.dsu.find(key(t.id, 'L_in')) === rL && g.dsu.find(key(t.id, 'N')) === rN && rL !== rN) ctx.enabled.add(t.id);
  }
  if (dims.length) {
    const g = buildGraph(circuit, states, null, { ...ctx, open: new Set(dims.map((c) => c.id)) });
    for (const d of dims) {
      const out = g.dsu.find(key(d.id, 'L_out'));
      if (out === g.dsu.find(key(d.id, 'L_in'))) { ctx.bypassed.add(d.id); ctx.dimLoads.set(d.id, []); continue; } // ต่อลัดข้ามดิมเมอร์
      const fed = circuit.comps.filter((c) => c.id !== d.id && ['lamp', 'fan', 'socket', 'load'].includes(c.type)
        && DEFS[c.type].terms(c.props).some((t) => (t.kind === 'L' || t.kind === 'SW') && g.dsu.find(key(c.id, t.id)) === out));
      ctx.dimLoads.set(d.id, fed.map((c) => c.id));
      const f = dimFactor(d);
      for (const c of fed) ctx.scale.set(c.id, (ctx.scale.get(c.id) ?? 1) * f);
    }
  }
  return ctx;
}

function bfsPath(adj, from, to) {
  if (from === to) return [];
  const prev = new Map([[from, null]]);
  const q = [from];
  while (q.length) {
    const u = q.shift();
    for (const { to: v, edge } of adj.get(u) || []) {
      if (prev.has(v)) continue;
      prev.set(v, { u, edge });
      if (v === to) {
        const edges = []; let x = v;
        while (prev.get(x)) { edges.push(prev.get(x).edge); x = prev.get(x).u; }
        return edges;
      }
      q.push(v);
    }
  }
  return null;
}

function cloneStates(circuit) {
  const s = {};
  for (const c of circuit.comps) s[c.id] = JSON.parse(JSON.stringify(c.state || {}));
  return s;
}

const prot = (c, st) => DEFS[c.type]?.protect?.({ ...c, state: st || {} }) || {};

// ชนิดขั้ว (L / N / G / SW / any) ของทุกขั้วในวงจร
function kindMap(circuit) {
  const m = new Map();
  for (const c of circuit.comps) for (const t of DEFS[c.type]?.terms(c.props) || []) m.set(key(c.id, t.id), t.kind);
  return m;
}

// ---------- แก้สมการเชิงเส้น (Gaussian elimination + partial pivoting) ----------
function solveLinear(A, b) {
  const n = b.length;
  for (let col = 0; col < n; col++) {
    let piv = col, best = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) { const v = Math.abs(A[r][col]); if (v > best) { best = v; piv = r; } }
    if (best < 1e-300) continue;
    if (piv !== col) { [A[piv], A[col]] = [A[col], A[piv]]; [b[piv], b[col]] = [b[col], b[piv]]; }
    const rowC = A[col], d = rowC[col];
    for (let r = col + 1; r < n; r++) {
      const row = A[r], f = row[col] / d;
      if (f === 0) continue;
      for (let k = col; k < n; k++) row[k] -= f * rowC[k];
      b[r] -= f * b[col];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = Math.abs(A[r][r]) < 1e-300 ? 0 : s / A[r][r];
  }
  return x;
}

// ---------- คำนวณแรงดัน/กระแส ----------
// องค์ประกอบไฟฟ้าทั้งหมด (สาย หน้าสัมผัส โหลด หลักดิน บัสบาร์ จุดต่อหลวม ฉนวนสายเสื่อม) — ใช้ทั้งคำนวณกระแสและเครื่องวัดฉนวน
function buildElems(circuit, states, ctx = {}) {
  const elems = [];
  const add = (a, b, R, info) => elems.push({ a, b, g: 1 / R, R, ...info });
  const termSet = new Set();
  for (const c of circuit.comps) for (const t of DEFS[c.type]?.terms(c.props) || []) termSet.add(key(c.id, t.id));
  for (const w of circuit.wires) {
    const a = key(w.from.c, w.from.t), b = key(w.to.c, w.to.t);
    if (!termSet.has(a) || !termSet.has(b)) continue;
    if (w.props?.cut) continue; // สายขาดใน: ไม่มีกระแสผ่าน วัดโอห์มได้ OL
    add(a, b, wireR(w), { kind: 'wire', id: w.id });
    // ฉนวนสายเสื่อม (ตั้งโจทย์): กระแสรั่วเล็กน้อยจากตัวนำลงดิน
    const ins = Number(w.props?.insul);
    if (ins > 0) add(a, TE, ins * 1e6, { kind: 'ins', id: w.id });
  }
  for (const c of circuit.comps) {
    const def = DEFS[c.type]; if (!def) continue;
    const view = { ...c, state: states[c.id] || {} };
    if (!ctx.open?.has(c.id)) {
      for (const [ta, tb] of def.links(view, ctx)) add(key(c.id, ta), key(c.id, tb), R_LINK, { kind: 'link', comp: c.id, ta, tb });
      for (const r of def.resist?.(view) || []) add(key(c.id, r.a), key(c.id, r.b), r.R, { kind: 'res', comp: c.id, ta: r.a, tb: r.b });
    }
    const k = ctx.scale?.get(c.id) ?? 1;
    for (const ld of def.loads(view)) {
      if (!(ld.P > 0) || !(k > 0)) continue;
      const S = ld.P * k / (ld.PF || 1);
      add(key(c.id, ld.a), key(c.id, ld.b), (V_NOMINAL * V_NOMINAL) / S, { kind: 'load', comp: c.id });
    }
    if (def.faults && view.state.fault === 'leak') add(key(c.id, 'L'), key(c.id, 'G'), V_NOMINAL / LEAK_A, { kind: 'leak', comp: c.id });
    if (def.earth) add(key(c.id, 'E'), TE, Math.max(0.1, Number(c.props.R) || 5), { kind: 'rod', comp: c.id });
  }
  for (const bl of busLinks(circuit)) add(bl.a, bl.b, R_LINK, { kind: 'bus', comp: bl.comp, cu: bl.cu, role: bl.role });
  return { elems, add };
}

function analyze(circuit, states, meter, ctx = {}) {
  const { elems, add } = buildElems(circuit, states, ctx);
  const fixed = new Map();
  // gridOk: การไฟฟ้าจ่ายไฟถึงมิเตอร์ (ctx.pv มีเฉพาะโหมดโซล่าเซลล์ — ปุ่ม "ไฟการไฟฟ้าดับ")
  const gridOk = !!meter && !states[meter.id].blown && !ctx.pv?.gridDown;
  if (meter) {
    add(TE, key(meter.id, 'N_out'), R_SUPPLY_EARTH, { kind: 'tx' });
    fixed.set(key(meter.id, 'N_out'), 0);
    if (gridOk) fixed.set(key(meter.id, 'L_out'), V_NOMINAL);
  }
  // โหมดโซล่าเซลล์: อินเวอร์เตอร์ (แหล่งจ่ายกระแส หรือแหล่งจ่ายแรงดันเมื่อระบบกันไฟย้อนเสีย) — ดู solar.js
  const pv = ctx.pv ? pvSources({ circuit, states, meter, pv: ctx.pv, gridOk, graph: () => buildGraph(circuit, states, null, ctx), key }) : null;
  if (pv) for (const [k, v] of pv.fix) fixed.set(k, v);
  // คิดเฉพาะจุดที่เชื่อมถึงแหล่งจ่าย (จุดที่ไม่ต่อกับอะไรเลยไม่มีค่าแรงดัน)
  const nbr = new Map();
  for (const e of elems) {
    if (!nbr.has(e.a)) nbr.set(e.a, []);
    if (!nbr.has(e.b)) nbr.set(e.b, []);
    nbr.get(e.a).push(e.b); nbr.get(e.b).push(e.a);
  }
  const reach = new Set(fixed.keys());
  const q = [...fixed.keys()];
  while (q.length) { const u = q.shift(); for (const v of nbr.get(u) || []) if (!reach.has(v)) { reach.add(v); q.push(v); } }
  const unknown = [...reach].filter((k) => !fixed.has(k));
  const idx = new Map(unknown.map((k, i) => [k, i]));
  const n = unknown.length;
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  const b = new Array(n).fill(0);
  for (const e of elems) {
    if (!reach.has(e.a)) continue;
    const ia = idx.get(e.a), ib = idx.get(e.b);
    if (ia !== undefined) { A[ia][ia] += e.g; if (ib !== undefined) A[ia][ib] -= e.g; else b[ia] += e.g * fixed.get(e.b); }
    if (ib !== undefined) { A[ib][ib] += e.g; if (ia !== undefined) A[ib][ia] -= e.g; else b[ib] += e.g * fixed.get(e.a); }
  }
  if (pv) for (const { k, I } of pv.inject) { const i = idx.get(k); if (i !== undefined) b[i] += I; }
  const x = n ? solveLinear(A, b) : [];
  const V = new Map(fixed);
  unknown.forEach((k, i) => V.set(k, x[i]));
  const volt = (k) => (V.has(k) ? V.get(k) : null);
  for (const e of elems) {
    const va = volt(e.a), vb = volt(e.b);
    e.I = va === null || vb === null ? 0 : (va - vb) * e.g; // ทิศ a → b
  }

  // กระแสผ่านอุปกรณ์แต่ละขั้ว และกระแสรั่ว (ขา L + ขา N) ของ RCD
  const devI = {}, poleI = {};
  for (const e of elems) {
    if (e.kind !== 'link') continue;
    (poleI[e.comp] ||= {})[e.ta + '>' + e.tb] = e.I;
    devI[e.comp] = Math.max(devI[e.comp] || 0, Math.abs(e.I));
  }
  const imbalance = (cid) => {
    const p = poleI[cid]; if (!p) return 0;
    return Math.abs((p['L_in>L_out'] || 0) + (p['N_in>N_out'] || 0));
  };
  let totalI = 0;
  if (gridOk) {
    const Lk = key(meter.id, 'L_out');
    for (const e of elems) { if (e.a === Lk) totalI += e.I; else if (e.b === Lk) totalI -= e.I; }
  }
  if (pv) {
    // อินเวอร์เตอร์ที่จ่ายไฟเอง (ระบบกันไฟย้อนเสีย) แต่โหลดเกินกำลังที่ผลิตได้ → หยุด แล้วคำนวณใหม่
    const over = pvIslandCheck(pv, elems, volt, ctx.pv, key, circuit);
    if (over) { (ctx.pv.off ||= new Set()).add(over); return analyze(circuit, states, meter, ctx); }
  }
  return { elems, volt, devI, imbalance, totalI, pv: pv?.info || null };
}

// y อยู่ถัดจากตัวที่ถูกสับลงในกราฟ gOff ไหม (ขั้ว L เข้าของ y ไม่มีไฟ) — ใช้ตัดสินเมื่อสองตัวดูแลสายชุดเดียวกัน
// (เช่น เมนจ่ายผ่านบัสบาร์ให้ลูกย่อยแบบเสียบ โดยไม่มีสายพ่วงคั่นกลาง) ให้ลูกย่อยเป็นเจ้าของวงจร
function isDownstream(gOff, y, Lk) {
  const r = gOff.dsu.find(key(y.id, 'L_in'));
  return r !== null && r !== gOff.dsu.find(Lk);
}

// ---------- เลือกตัวป้องกันที่อยู่ "ปลายน้ำ" สุด (ใกล้จุดเกิดเหตุ) ----------
function pickDownstream(circuit, states, cands, Lk, ctx) {
  if (cands.length <= 1) return cands[0];
  const g2 = new Map(cands.map((c) => [c.id, buildGraph(circuit, { ...states, [c.id]: { ...states[c.id], on: false } }, null, ctx)]));
  const downstreamOf = (x, y) => { // y อยู่ถัดจาก x (ตัด x แล้ว ขั้วเข้าของ y ไม่มีไฟ)
    const g = g2.get(x.id);
    return g.dsu.find(key(y.id, 'L_in')) !== g.dsu.find(Lk);
  };
  let pick = cands.filter((x) => !cands.some((y) => y !== x && downstreamOf(x, y)));
  if (!pick.length) pick = cands;
  pick.sort((a, b) => Number(a.props.rating) - Number(b.props.rating));
  return pick[0];
}

/**
 * จำลองวงจร
 * @param {{comps:Array, wires:Array}} circuit
 * @returns ผลการจำลอง (ไม่แก้ไข circuit เดิม) — states คือสถานะใหม่ของอุปกรณ์หลังเกิดทริป
 */
export function solve(circuit, opts = {}) {
  // opts.deferThermal = true: ไม่สั่ง Thermal Trip ทันที ให้หน้าจอสะสมความร้อนแบบเร่งเวลาเอง (ดู overloads)
  // opts.noRcd = true: ไม่ให้ RCD ตัด (ใช้ตรวจเรื่องอื่นในด่านฝึกหัด แม้ RCD ตัดอยู่)
  // opts.dead = true: หยุดจ่ายไฟ (ปุ่ม "หยุดจ่ายไฟ") — ไม่มีแรงดันจากมิเตอร์ ไม่คำนวณกระแส ไม่มีทริป
  //   ยังตรวจการต่อสาย (จุดต่อ N-G สายดิน สีสาย วางผิดช่อง Ib ≤ In ≤ Iz ฯลฯ) และสถานะอุปกรณ์ไม่ถูกเปลี่ยน
  const dead = !!opts.dead;
  // opts.motion = Set ของเซนเซอร์จับความเคลื่อนไหวที่กำลังตรวจพบคน (สถานะชั่วคราวบนหน้าจอ ไม่อยู่ในไฟล์)
  const mx = opts.motion ? { motion: opts.motion } : {};
  // opts.solar = { sun: 0–100 (%), gridDown, wait:Set } โหมดโซล่าเซลล์เท่านั้น · ไม่มีอินเวอร์เตอร์บนกระดาน = คำนวณแบบเดิม
  const pvOn = !!opts.solar && !dead && circuit.comps.some(isInverter);
  if (pvOn) mx.pv = { sun: Math.max(0, Math.min(100, Number(opts.solar.sun) || 0)) / 100, gridDown: !!opts.solar.gridDown, wait: opts.solar.wait || new Set(), off: new Set() };
  const gridDown = pvOn && mx.pv.gridDown;
  const states = cloneStates(circuit);
  const events = [];
  const warnings = [];
  const notes = [];
  const meters = circuit.comps.filter((c) => DEFS[c.type]?.source);
  if (meters.length > 1) warnings.push('มีมิเตอร์มากกว่า 1 ตัว — ระบบใช้ตัวแรกเป็นแหล่งจ่าย');
  const meter = meters[0] || null;
  const Lk = meter ? key(meter.id, 'L_out') : null;
  const Nk = meter ? key(meter.id, 'N_out') : null;
  const kinds = kindMap(circuit);
  const faultWires = new Set();
  const label = (id) => circuit.comps.find((c) => c.id === id)?.label || id;
  const wireById = new Map(circuit.wires.map((w) => [w.id, w]));

  for (let iter = 0; meter && !dead && iter < 60; iter++) {
    if (states[meter.id].blown) break;

    // ---- 1) ลัดวงจรตรง (L ชน N โดยไม่ผ่านโหลด) → Magnetic Trip ----
    const ctx = makeCtx(circuit, states, mx);
    const g = buildGraph(circuit, states, null, ctx);
    if (!gridDown && g.dsu.find(Lk) === g.dsu.find(Nk)) {
      const shortPath = bfsPath(g.adj, Lk, Nk) || [];
      const sw = shortPath.filter((e) => e.kind === 'wire').map((e) => e.id);
      const shortComps = [...new Set(shortPath.filter((e) => e.kind === 'link').map((e) => e.comp))];
      const Ik = V_NOMINAL / (Z_SUPPLY + sw.reduce((s, id) => s + wireR(wireById.get(id)), 0));
      const clearing = circuit.comps.filter((c) => {
        if (!prot(c, states[c.id]).oc || !states[c.id].on) return false;
        const g2 = buildGraph(circuit, { ...states, [c.id]: { ...states[c.id], on: false } }, null, ctx);
        return g2.dsu.find(Lk) !== g2.dsu.find(Nk);
      });
      sw.forEach((id) => faultWires.add(id));
      if (!clearing.length) {
        states[meter.id] = { ...states[meter.id], blown: true };
        events.push({ type: 'blown', id: meter.id, cause: 'short', I: Ik, wires: sw, comps: shortComps });
        break;
      }
      const chosen = pickDownstream(circuit, states, clearing, Lk, ctx);
      states[chosen.id] = { ...states[chosen.id], on: false, tripped: 'short' };
      events.push({ type: 'trip', id: chosen.id, cause: 'short', I: Ik, In: Number(chosen.props.rating), wires: sw, comps: shortComps.filter((id) => id !== chosen.id) });
      continue;
    }

    // ---- 2) คำนวณกระแสจริง แล้วตรวจอุปกรณ์ป้องกัน ----
    const an = analyze(circuit, states, meter, ctx);
    const mag = [], rcd = [], thermal = [];
    for (const c of circuit.comps) {
      const st = states[c.id], p = prot(c, st);
      if (!st?.on || !(p.oc || p.rcd)) continue;
      const I = an.devI[c.id] || 0, In = Number(c.props.rating);
      if (p.oc && I >= magMultiple(c) * In) mag.push(c);
      else if (p.rcd && !opts.noRcd && an.imbalance(c.id) * 1000 >= Number(c.props.sens)) rcd.push(c);
      else if (p.oc && I >= 1.45 * In) thermal.push(c);
    }
    const cause = mag.length ? 'magnetic' : rcd.length ? 'leak' : thermal.length && !opts.deferThermal ? 'overload' : null;
    if (!cause) break;
    const chosen = pickDownstream(circuit, states, cause === 'magnetic' ? mag : cause === 'leak' ? rcd : thermal, Lk, ctx);
    // ไฟรั่ว: กะพริบสายดินที่กระแสรั่วไหลผ่าน และเครื่องที่รั่ว
    const evWires = cause === 'leak'
      ? an.elems.filter((e) => e.kind === 'wire' && Math.abs(e.I) > 1e-3 && (kinds.get(e.a) === 'G' || kinds.get(e.b) === 'G')).map((e) => e.id)
      : [];
    const leakComps = cause === 'leak' ? circuit.comps.filter((c) => ['leak', 'shortLG'].includes(states[c.id]?.fault)).map((c) => c.id) : [];
    evWires.forEach((id) => faultWires.add(id));
    events.push({
      type: 'trip', id: chosen.id, cause,
      I: cause === 'leak' ? an.imbalance(chosen.id) : an.devI[chosen.id] || 0,
      In: Number(chosen.props.rating), sens: Number(chosen.props.sens) || null, wires: evWires, comps: leakComps,
    });
    states[chosen.id] = { ...states[chosen.id], on: false, tripped: cause };
  }

  // ---------- สถานะสุดท้าย ----------
  const live = !!meter && !states[meter.id].blown && !dead && !gridDown;
  const ctx = makeCtx(circuit, states, mx);
  // หยุดจ่ายไฟ: คำนวณเหมือนไม่มีแรงดันจากมิเตอร์ (ใช้สำเนาสถานะ ไม่แก้สถานะจริงของมิเตอร์)
  const anStates = dead && meter ? { ...states, [meter.id]: { ...states[meter.id], blown: true } } : states;
  const an = meter ? analyze(circuit, anStates, meter, ctx) : null;
  const volt = (k) => (an ? an.volt(k) : null);
  const g = buildGraph(circuit, states, null, ctx);
  const rootN = meter ? g.dsu.find(Nk) : null;
  const rods = circuit.comps.filter((c) => DEFS[c.type]?.earth);
  const earthRoots = new Set(rods.map((c) => g.dsu.find(key(c.id, 'E'))));
  const Vte = volt(TE) ?? 0;

  // ป้ายศักย์ของขั้ว: L = มีไฟ (>110 V), N = นิวทรัล, E = ระบบสายดิน, null = ลอย/ไม่มีไฟ
  const potential = (k) => {
    const v = volt(k);
    if (v !== null && v > V_NOMINAL / 2) return 'L';
    const r = g.dsu.find(k);
    if (r === null) return null;
    const kd = kinds.get(k);
    if (kd === 'G' && (earthRoots.has(r) || (meter && r === rootN))) return 'E';
    if (meter && r === rootN) return 'N';
    if (earthRoots.has(r)) return 'E';
    return null;
  };
  const terminals = {};
  for (const k of g.dsu.p.keys()) terminals[k] = potential(k);

  // ---- สายไฟ: กระแส แรงดันตก ความร้อน ----
  const wires = {};
  const elemOfWire = new Map((an?.elems || []).filter((e) => e.kind === 'wire').map((e) => [e.id, e]));
  for (const w of circuit.wires) {
    const pa = potential(key(w.from.c, w.from.t)), pb = potential(key(w.to.c, w.to.t));
    const e = elemOfWire.get(w.id);
    const I0 = e ? Math.abs(e.I) : 0, I = I0 < 1e-6 ? 0 : I0;
    const R = wireR(w), Iz = wireIz(w), ratio = Iz ? I / Iz : 0;
    const temp = 40 + 30 * ratio * ratio; // ฉนวน PVC: ที่กระแส = Iz ≈ 70°C เมื่ออุณหภูมิแวดล้อม 40°C
    wires[w.id] = {
      live: pa === 'L' || pb === 'L', neutral: pa === 'N' && pb !== 'L', earth: pa === 'E' || pb === 'E',
      I, R, Vd: I * R, Iz, ratio, temp,
      heat: ratio > 1 ? 'hot' : ratio > 0.8 ? 'warm' : '', fault: faultWires.has(w.id),
    };
    if (ratio > 1) warnings.push(`สาย ${label(w.from.c)} → ${label(w.to.c)} (${wireProps(w).size} mm²) มีกระแส ${I.toFixed(1)} A เกิน Iz ≈ ${Iz} A — ร้อนประมาณ ${temp.toFixed(0)}°C (ฉนวน PVC ทนได้ 70°C)`);
  }

  // ---- อุปกรณ์ ----
  const comps = {};
  let totalP = 0;
  const Vref = live ? Math.abs(volt(Lk) - volt(Nk)) : V_NOMINAL;
  for (const c of circuit.comps) {
    const def = DEFS[c.type]; if (!def) continue;
    const info = { on: false, I: 0, V: 0 };
    const view = { ...c, state: states[c.id] };
    const kScale = ctx.scale.get(c.id) ?? 1; // โหลดปลายดิมเมอร์/ตัวปรับรอบ
    for (const ld of def.loads(view)) {
      const va = volt(key(c.id, ld.a)), vb = volt(key(c.id, ld.b));
      if (va === null || vb === null || !(ld.P > 0) || !(kScale > 0)) continue;
      const Vl = Math.abs(va - vb);
      if (Vl < V_NOMINAL * 0.5) continue; // แรงดันไม่พอ ถือว่าไม่ทำงาน
      const R = (V_NOMINAL * V_NOMINAL) / (ld.P * kScale / (ld.PF || 1));
      const I = Vl / R, P = (Vl * Vl / R) * (ld.PF || 1);
      info.on = true; info.I += I; info.V = Vl; info.P = (info.P || 0) + P;
      totalP += P;
      info.vdrop = ((Vref - Vl) / V_NOMINAL) * 100;
    }
    if (info.on && info.vdrop > 5) warnings.push(`${c.label}: แรงดันตก ${info.vdrop.toFixed(1)}% (เหลือ ${info.V.toFixed(0)} V) เกิน 5% — ควรใช้สายใหญ่ขึ้นหรือลดความยาวสาย`);
    if (def.meterKind === 'V') {
      const vl = volt(key(c.id, 'L')), vn = volt(key(c.id, 'N'));
      info.V = vl === null || vn === null ? 0 : Math.abs(vl - vn);
      info.on = info.V > 1;
    }
    if (an && an.devI[c.id] !== undefined && !info.I) info.I = an.devI[c.id];
    if (def.meterKind === 'A') info.on = live && potential(key(c.id, 'L_in')) === 'L';
    // เต้ารับ: มีไฟที่ช่องเสียบไหม (ใช้แสดงภาพรูเรืองแสง แม้ยังไม่ได้เสียบเครื่อง)
    if (c.type === 'socket') {
      const vl = volt(key(c.id, 'L')), vn = volt(key(c.id, 'N'));
      info.live = vl !== null && vn !== null && Math.abs(vl - vn) > V_NOMINAL / 2;
    }
    if (DEFS[c.type].protect && prot(c, states[c.id]).rcd) info.leak = an ? an.imbalance(c.id) : 0;
    if (ctx.scale.has(c.id)) info.scale = ctx.scale.get(c.id); // อยู่ปลายดิมเมอร์/ตัวปรับรอบ
    // สวิตช์ 4 ทาง / ตั้งเวลา / แสงแดด: สถานะหน้าสัมผัส
    if (def.timed) {
      info.enabled = ctx.enabled.has(c.id);
      info.closed = timedClosed(c, ctx);
      // หยุดจ่ายไฟ: ตรวจจากการเดินสายแทน (ต่อสาย L เข้าแล้ว แต่ขั้ว N ยังไม่มีสาย)
      const wired = (t) => { const k = key(c.id, t); return circuit.wires.some((w) => key(w.from.c, w.from.t) === k || key(w.to.c, w.to.t) === k); };
      if (dead ? wired('L_in') && !wired('N') : potential(key(c.id, 'L_in')) === 'L' && !info.enabled) warnings.push(`${c.label}: ${def.name} ${dead ? 'ต่อสาย L เข้าแล้ว' : 'มีไฟเข้า'}แต่ยังไม่ได้ต่อขั้ว N — วงจรในตัวไม่มีไฟเลี้ยงจึงไม่ทำงาน ต้องเดินสาย N มาที่ขั้ว N ด้วย`);
    }
    if (def.dimmer) {
      const fed = ctx.dimLoads.get(c.id) || [];
      const comp = (id) => circuit.comps.find((x) => x.id === id);
      const totW = fed.reduce((s, id) => { const x = comp(id); return s + (x.type === 'lamp' ? Number(x.props.watt) || 0 : x.type === 'socket' ? Number(x.props.plugW) || 0 : Number(x.props.W) || 0); }, 0);
      info.factor = dimFactor(c); info.loads = fed; info.totW = totW;
      if (ctx.bypassed.has(c.id)) warnings.push(`${c.label}: สาย L เข้าและ L ออกของดิมเมอร์ต่อถึงกันโดยตรง (ต่อลัดข้าม) — ดิมเมอร์จึงปรับระดับไม่ได้`);
      const isFan = c.props.kind === 'fan';
      for (const id of fed) {
        const x = comp(id);
        if (x.type === 'socket') warnings.push(`${c.label}: ไม่ควรต่อ${isFan ? 'ตัวปรับรอบ' : 'ดิมเมอร์'}กับเต้ารับ ${x.label} — เครื่องใช้ที่เสียบอาจเสียหาย`);
        else if (x.type === 'load' && x.props.kind !== 'general') warnings.push(`${c.label}: ไม่ควรใช้${isFan ? 'ตัวปรับรอบ' : 'ดิมเมอร์'}กับ${({ air: 'แอร์', pump: 'ปั๊มน้ำ', heater: 'เครื่องทำน้ำอุ่น' })[x.props.kind]} ${x.label} — มอเตอร์/ฮีตเตอร์และวงจรควบคุมของเครื่องอาจเสียหาย`);
        else if (x.type === 'fan' && !isFan) warnings.push(`${c.label}: ใช้ดิมเมอร์หลอดไฟกับพัดลม ${x.label} — ควรเปลี่ยนชนิดเป็น "ตัวปรับรอบพัดลม" (มอเตอร์อาจครางและร้อน)`);
        else if (x.type === 'lamp' && isFan) warnings.push(`${c.label}: ใช้ตัวปรับรอบพัดลมกับหลอดไฟ ${x.label} — ควรเปลี่ยนชนิดเป็น "ดิมเมอร์หลอดไฟ" (และหลอด LED ต้องเป็นรุ่นที่หรี่ได้)`);
      }
      if (totW > Number(c.props.maxW)) warnings.push(`${c.label}: โหลดปลายทางรวม ${totW} W เกินพิกัด ${c.props.maxW} W ของ${isFan ? 'ตัวปรับรอบ' : 'ดิมเมอร์'} — จะร้อนและเสียหาย`);
    }
    // แรงดันสัมผัสที่โครงเครื่อง (เทียบกับดินจริง)
    if (def.faults) {
      const vg = volt(key(c.id, 'G'));
      info.touchV = vg === null ? 0 : Math.abs(vg - Vte);
      if (info.touchV > 50) {
        const r = g.dsu.find(key(c.id, 'G'));
        const grounded = earthRoots.has(r) || (meter && r === rootN);
        warnings.push(grounded
          ? `อันตราย: โครงโลหะของ ${c.label} มีแรงดันสัมผัส ${info.touchV.toFixed(0)} V (เกิน 50 V) — ต้องมี RCD ตัด หรือลดความต้านทานหลักดิน`
          : `อันตราย: โครงโลหะของ ${c.label} มีไฟ ${info.touchV.toFixed(0)} V แต่ไม่ได้ต่อสายดิน — ถ้าคนแตะจะถูกไฟดูด`);
      }
    }
    comps[c.id] = info;
  }

  // ---- จุดต่อหลวมในกล่องพักสาย: ความร้อน I²R ที่จุดต่อ (เบรกเกอร์ไม่ตัด แต่จุดต่อร้อน) ----
  for (const c of circuit.comps.filter((x) => DEFS[x.type]?.resist)) {
    const e = (an?.elems || []).find((x) => x.kind === 'res' && x.comp === c.id);
    const id = c.props.loose && c.props.loose !== 'none' ? c.props.loose : null;
    const j = { term: id, level: id ? c.props.looseLevel : null, I: 0, P: 0, Vd: 0, R: e?.R || 0, heat: '' };
    if (e) { j.I = Math.abs(e.I); j.P = j.I * j.I * e.R; j.Vd = j.I * e.R; }
    j.heat = j.P >= JOINT_HOT_W ? 'hot' : j.P >= JOINT_WARM_W ? 'warm' : '';
    comps[c.id] = { ...(comps[c.id] || {}), joint: j };
    const where = circuit.lv9 ? `จุดต่อใน ${c.label}` : `จุดต่อขั้ว ${id} ใน ${c.label}`; // ด่านหาจุดเสีย: ไม่บอกเลขขั้ว
    if (j.heat === 'hot') warnings.push(`อันตราย: ${where} หลวม ร้อน ${j.P.toFixed(0)} W (กระแส ${j.I.toFixed(1)} A) — เบรกเกอร์ไม่ตัดเพราะกระแสไม่เกินพิกัด แต่จุดต่ออาจไหม้ ต้องขันให้แน่น`);
    else if (j.heat === 'warm') warnings.push(`${where} เริ่มร้อน ${j.P.toFixed(1)} W (กระแส ${j.I.toFixed(1)} A แรงดันตกที่จุดต่อ ${j.Vd.toFixed(1)} V) — ตรวจและขันจุดต่อ`);
  }

  // ---- ใช้งานเกินพิกัด (ยังไม่ถึงจุดทริป หรือรอสะสมความร้อน) ----
  const overloads = [];
  for (const c of circuit.comps) {
    if (!prot(c, states[c.id]).oc || !states[c.id].on) continue;
    const I = an?.devI[c.id] || 0, In = Number(c.props.rating);
    if (I > 1.13 * In) overloads.push({ id: c.id, I, In, ratio: I / In });
    if (I >= 1.45 * In) warnings.push(`${c.label}: กระแส ${I.toFixed(1)} A = ${(I / In).toFixed(2)} เท่าของพิกัด ${In} A — กำลังสะสมความร้อน จะทริป (Thermal Trip)`);
    else if (I > 1.13 * In) warnings.push(`${c.label}: กระแส ${I.toFixed(1)} A = ${(I / In).toFixed(2)} เท่าของพิกัด ${In} A — จะทริปจากความร้อนภายในประมาณ 1 ชั่วโมง`);
    else if (I > In) warnings.push(`${c.label}: กระแส ${I.toFixed(1)} A เกินพิกัด ${In} A เล็กน้อย`);
  }
  const totalI = an ? Math.abs(an.totalI) : 0;
  if (live && totalI > meterMaxA(meter)) warnings.push(`กระแสรวม ${totalI.toFixed(1)} A เกินขนาดมิเตอร์ ${meter.props.rating} — ควรขอเพิ่มขนาดมิเตอร์`);

  // ---- บัสบาร์ L ในตู้ ----
  const bls = busLinks(circuit);
  for (const cu of circuit.comps.filter((c) => c.type === 'consumer_unit')) {
    const mine = bls.filter((b) => b.cu === cu.id);
    const mainLink = mine.find((b) => b.role === 'main');
    const feeds = mine.filter((b) => b.role === 'feed');
    let I = 0;
    for (const e of an?.elems || []) if (e.kind === 'bus' && e.cu === cu.id && e.role === 'feed') I += Math.abs(e.I);
    if (I < 1e-6) I = 0;
    const rating = busRating(cu);
    const v = volt(busKey(cu.id));
    const info = { live: v !== null && v > V_NOMINAL / 2, I, rating, fed: !!mainLink, main: mainLink?.comp || null, feeds: feeds.map((b) => b.comp) };
    comps[cu.id] = { ...(comps[cu.id] || {}), bus: info };
    if (I > rating) warnings.push(`บัสบาร์ L ใน ${cu.label} มีกระแส ${I.toFixed(1)} A เกินพิกัดบัสบาร์ ${rating} A`);
    if (mainLink) {
      const m = circuit.comps.find((c) => c.id === mainLink.comp);
      if (Number(m.props.rating) > rating) warnings.push(`${m.label}: พิกัดเมน ${m.props.rating} A มากกว่าพิกัดบัสบาร์ ${rating} A ของ ${cu.label} — บัสบาร์อาจร้อนเกินก่อนเมนตัด ควรใช้บัสบาร์พิกัดสูงกว่าเมน`);
    } else if (hasRcdSlot(cu.props)) {
      warnings.push(`${cu.label} เปิดช่องเมนกันดูดไว้ แต่ช่องนี้ยังว่าง — บัสบาร์ L จะไม่มีไฟ ติดตั้งเมนกันดูด (RCD/RCBO 2P) ในช่องเมนกันดูด`);
    } else if (feeds.length) {
      warnings.push(`บัสบาร์ L ใน ${cu.label} ยังไม่มีไฟเข้า — ต้องติดตั้งเมนเบรกเกอร์หรือเมนกันดูดในช่องเมน ลูกย่อยแบบเสียบบัสบาร์จึงจะมีไฟ`);
    }
  }
  for (const c of circuit.comps) {
    if (!isPlugOn(c)) continue;
    if (!bls.some((b) => b.comp === c.id)) {
      warnings.push(c.parent
        ? `${c.label} เป็นลูกย่อยแบบเสียบบัสบาร์ แต่อยู่ในช่องเมน จึงไม่ได้รับไฟจากบัสบาร์ — ย้ายไปช่องลูกย่อย`
        : `${c.label} เป็นลูกย่อยแบบเสียบบัสบาร์ แต่ยังไม่ได้ติดตั้งในตู้ จึงไม่มีไฟเข้า — ลากไปวางในช่องลูกย่อย หรือเปลี่ยนเป็นแบบ 2 ขั้ว`);
    }
  }

  // ---- Ib ≤ In ≤ Iz และระบบสายดิน ----
  if (meter) {
    const checks = designChecks(circuit, states, meter, an, kinds, warnings, notes);
    for (const [id, ch] of Object.entries(checks)) if (comps[id]) comps[id].check = ch;
  }

  if (!meter) warnings.push('ยังไม่มีมิเตอร์ไฟ (แหล่งจ่าย) บนกระดาน');
  else if (!live && states[meter.id].blown) warnings.push('ไฟดับทั้งบ้าน: ฟิวส์/สายเมนการไฟฟ้าขาดจากการลัดวงจรที่ไม่มีเบรกเกอร์ป้องกัน — กดรีเซ็ตที่มิเตอร์');

  const voltages = {};
  for (const k of g.dsu.p.keys()) voltages[k] = volt(k);
  voltages[TE] = an ? Vte : null;

  const res = { hasSource: live, dead, states, events, warnings, notes, terminals, voltages, wires, comps, totalI, totalP, overloads };
  // ---- โหมดโซล่าเซลล์: สถานะอินเวอร์เตอร์ และซื้อ/ขายไฟที่มิเตอร์ (เพิ่มเฉพาะเมื่อมีอินเวอร์เตอร์และได้ opts.solar) ----
  if (pvOn) {
    for (const [id, info] of Object.entries(an?.pv || {})) comps[id] = { ...(comps[id] || {}), on: info.P > 0, pv: info };
    if (gridDown && meter && (volt(Lk) ?? 0) > V_NOMINAL / 2) warnings.push(`อันตราย: ไฟจากอินเวอร์เตอร์ย้อนออกไปถึงมิเตอร์และสายของการไฟฟ้า ขณะที่ไฟการไฟฟ้าดับ — ช่างที่ซ่อมสายนอกบ้านอาจถูกไฟดูด`);
    res.pv = pvSummary(circuit, res, mx.pv, an ? an.totalI : 0);
  }
  // ---- โหมดโซล่าเซลล์: สายแผง (ฝั่ง DC) ตรวจจากการต่อสายอย่างเดียว ทำทั้งตอนจ่ายไฟและหยุดจ่ายไฟ ----
  if (opts.solar && hasSolar(circuit)) {
    const links = pvDcLinks(circuit, g, key);
    pvDcWarnings(circuit, links, warnings, notes);
    const sun = Math.max(0, Math.min(100, Number(opts.solar.sun) || 0)) / 100;
    for (const [id, x] of Object.entries(links.panel)) {
      const inv = x.inv ? circuit.comps.find((c) => c.id === x.inv) : null, ok = x.dc === 'ok';
      comps[id] = { ...(comps[id] || {}), pvPanel: { inv: x.inv, invLabel: inv?.label || '', dc: x.dc, avail: ok ? invKW(inv) * 1000 * sun : 0, P: ok ? comps[x.inv]?.pv?.P || 0 : 0 } };
    }
    for (const [id, x] of Object.entries(links.inv)) comps[id] = { ...(comps[id] || {}), pvDcLink: x.dc };
    res.pvDc = links;
  }
  return res;
}

// ---------- ตรวจการออกแบบ: Ib ≤ In ≤ Iz และ TN-C-S ----------
function designChecks(circuit, states, meter, an, kinds, warnings, notes) {
  const Lk = key(meter.id, 'L_out'), Nk = key(meter.id, 'N_out');
  const label = (id) => circuit.comps.find((c) => c.id === id)?.label || id;
  // สถานะ "ปกติ": อุปกรณ์ป้องกันสับขึ้นทุกตัว และไม่มีความผิดปกติจำลอง
  const base = {};
  for (const c of circuit.comps) {
    const s = { ...(states[c.id] || {}) };
    if (DEFS[c.type]?.protect) s.on = true;
    if (DEFS[c.type]?.faults) s.fault = null;
    if (c.type === 'meter') s.blown = false;
    base[c.id] = s;
  }
  const ctxB = makeCtx(circuit, base, { asBuilt: true });
  const gb = buildGraph(circuit, base, null, ctxB);
  const checks = {};
  const compById = new Map(circuit.comps.map((c) => [c.id, c]));
  const inCab = (id) => { const c = compById.get(id); return !!c && (c.type === 'consumer_unit' || !!c.parent); };

  if (gb.dsu.find(Lk) !== gb.dsu.find(Nk)) {
    // สายเฟสที่แต่ละตัวป้องกันดูแลเอง (มีไฟเมื่อสับขึ้น ไม่มีไฟเมื่อสับลง ไม่นับวงจรของลูกย่อยถัดไป)
    const liveSet = (gr) => new Set(circuit.wires.filter((w) => gr.dsu.find(key(w.from.c, w.from.t)) === gr.dsu.find(Lk)).map((w) => w.id));
    const all = liveSet(gb);
    const ocs = circuit.comps.filter((c) => prot(c, base[c.id]).oc);
    const W = new Map(), G = new Map();
    for (const c of ocs) {
      const gOff = buildGraph(circuit, { ...base, [c.id]: { ...base[c.id], on: false } }, null, ctxB);
      G.set(c.id, gOff);
      const off = liveSet(gOff);
      W.set(c.id, new Set([...all].filter((id) => !off.has(id))));
    }
    for (const c of ocs) {
      const wc = W.get(c.id), mine = new Set(wc);
      for (const d of ocs) {
        const wd = W.get(d.id);
        if (d !== c && wd.size && [...wd].every((id) => wc.has(id)) && (wd.size < wc.size || isDownstream(G.get(c.id), d, Lk))) wd.forEach((id) => mine.delete(id));
      }
      // สายพ่วงภายในตู้ (ปลายทั้งสองอยู่ในตู้) ถือเป็นบัสบาร์ ไม่นับในการตรวจ Ib ≤ In ≤ Iz (ยังคิดความร้อนตามปกติ)
      const ws = circuit.wires.filter((w) => mine.has(w.id) && !(inCab(w.from.c) && inCab(w.to.c)));
      if (!ws.length) continue;
      const Iz = Math.min(...ws.map(wireIz));
      const In = Number(c.props.rating);
      const Ib = an?.devI[c.id] || 0;
      checks[c.id] = { Ib, In, Iz, ok: Ib <= In && In <= Iz, wires: ws.map((w) => w.id) };
      if (In > Iz) warnings.push(`${label(c.id)}: พิกัด In ${In} A มากกว่า Iz ของสาย ≈ ${Iz} A (ไม่ผ่าน Ib ≤ In ≤ Iz) — สายจะร้อนเกินก่อนเบรกเกอร์ตัด ควรลดขนาดเบรกเกอร์หรือเพิ่มขนาดสาย`);
    }
  }

  // ---- สาย N ของเมน → บาร์ N และ N เข้าของ RCBO แบบเสียบ (เดินสายเอง) ----
  // ตรวจจากการเดินสายล้วน ๆ: ปลดอุปกรณ์ป้องกันและสวิตช์ทุกตัว เหลือแค่สาย บาร์ในตู้ และตัวแยกสาย
  const open = {};
  for (const c of circuit.comps) {
    const s = { ...(base[c.id] || {}) };
    if ('on' in s || DEFS[c.type]?.toggle === 'onoff') s.on = false;
    open[c.id] = s;
  }
  const gw = buildGraph(circuit, open, null, { open: new Set(circuit.comps.filter((c) => DEFS[c.type]?.dimmer).map((c) => c.id)) });
  const wiresAt = (k) => circuit.wires.filter((w) => key(w.from.c, w.from.t) === k || key(w.to.c, w.to.t) === k);
  for (const cu of circuit.comps.filter((c) => c.type === 'consumer_unit')) {
    const nBar = gw.dsu.find(key(cu.id, 'N1')), gBar = gw.dsu.find(key(cu.id, 'G1'));
    const feedZone = cuFeedZone(cu.props);
    const m = circuit.comps.find((c) => c.parent === cu.id && cuZone(c.slot, cu.props) === feedZone && BUS_MAINS.includes(c.type));
    // ตู้ที่มีช่องเมนกันดูด: ตรวจสายจากเมน (ช่องเมน) ไปเมนกันดูด (L ออก → L เข้า, N ออก → N เข้า) ที่ผู้ใช้เดินเอง
    const up = feedZone === 'rcd' ? circuit.comps.find((c) => c.parent === cu.id && cuZone(c.slot, cu.props) === 'main' && BUS_MAINS.includes(c.type)) : null;
    if (up && m) {
      const R = (c, t) => gw.dsu.find(key(c.id, t));
      const bad = [];
      for (const [t1, t2, name] of [['L_out', 'L_in', 'L'], ['N_out', 'N_in', 'N']]) {
        if (R(up, t1) === R(m, t2)) continue;
        const other = t1 === 'L_out' ? 'N_in' : 'L_in';
        if (R(up, t1) === R(m, other)) bad.push(`สาย ${name} ออกของ ${label(up.id)} ไปเข้าขั้ว ${other[0]} ของ ${label(m.id)} — สลับ L/N`);
        else if (!wiresAt(key(up.id, t1)).length) bad.push(`ยังไม่ได้เดินสาย ${name} ออกของ ${label(up.id)} ไปขั้ว ${name} เข้าของ ${label(m.id)}`);
        else bad.push(`สาย ${name} ออกของ ${label(up.id)} ไม่ได้ไปถึงขั้ว ${name} เข้าของ ${label(m.id)} — ตรวจปลายสายอีกครั้ง`);
      }
      if (bad.length) warnings.push(...bad.map((t) => t + ' (ตู้นี้มีช่องเมนกันดูด: ไฟต้องผ่าน เมน → เมนกันดูด → บัสบาร์)'));
      else notes.push(`${label(up.id)} → ${label(m.id)} เดินสาย L และ N ถูกต้อง · ${label(m.id)} จ่าย L ลงบัสบาร์ให้ลูกย่อย`);
      if (Number(m.props.rating) < Number(up.props.rating)) warnings.push(`${label(m.id)}: พิกัดเมนกันดูด ${m.props.rating} A ต่ำกว่าเมน ${up.props.rating} A ของ ${label(up.id)} — เมนกันดูดอาจรับกระแสเกินพิกัดโดยเมนไม่ตัด ควรใช้พิกัดเท่ากับหรือมากกว่าเมน`);
    }
    if (m) {
      const nk = key(m.id, 'N_out'), r = gw.dsu.find(nk);
      const otherEnd = (w) => (key(w.from.c, w.from.t) === nk ? w.to : w.from);
      const toG = wiresAt(nk).some((w) => { const e = otherEnd(w); return e.c === cu.id && e.t.startsWith('G'); });
      if (toG) warnings.push(`${label(m.id)}: ต่อ N ออกเข้าบาร์ G ผิด — ต้องเดินสาย N ออกของเมนไปบาร์ N (จุดต่อ N-G ทำแยกด้วยสายเส้นเดียว)`);
      else if (r === nBar) {
        if (wiresAt(nk).some((w) => w.props?.type && w.props.type !== 'N')) warnings.push(`${label(m.id)}: สายจาก N ออกไปบาร์ N ควรใช้สายสีฟ้า (N) ตามมาตรฐาน`);
        else notes.push(`${label(m.id)} ต่อ N ออกเข้าบาร์ N ถูกต้อง` + (circuit.comps.some((k) => k.parent === cu.id && isPlugOn(k)) ? ' · L ออกจ่ายลงบัสบาร์ให้ลูกย่อยแบบเสียบแล้ว' : ''));
      } else if (r === gBar) warnings.push(`${label(m.id)}: ต่อ N ออกเข้าบาร์ G ผิด — ต้องเดินสาย N ออกของเมนไปบาร์ N`);
      else if (!wiresAt(nk).length) warnings.push(`${label(m.id)}: ยังไม่ได้เดินสาย N ออกของเมนไปบาร์ N ของ ${label(cu.id)} — วงจรย่อยจะไม่มีทางไฟกลับ`);
      else warnings.push(`${label(m.id)}: สาย N ออกของเมนไม่ได้ไปถึงบาร์ N ของ ${label(cu.id)} — ตรวจปลายสายอีกครั้ง`);
      if (nBar === gw.dsu.find(Nk) && r !== nBar) warnings.push(`บาร์ N ของ ${label(cu.id)} ต่อตรงจากมิเตอร์ ไม่ผ่านเมน — สาย N ต้องผ่าน N เข้า/ออกของเมนก่อนเข้าบาร์ N`);
    }
    for (const c of circuit.comps) {
      if (c.parent !== cu.id || c.type !== 'rcbo' || !isPlugOn(c) || cuZone(c.slot, cu.props) !== 'sub') continue;
      const nk = key(c.id, 'N_in'), r = gw.dsu.find(nk);
      if (r === nBar) continue;
      if (r === gBar) warnings.push(`${label(c.id)}: ต่อ N เข้าจากบาร์ G ผิด — ต้องเดินสายจากบาร์ N`);
      else if (!wiresAt(nk).length) warnings.push(`${label(c.id)}: ยังไม่ได้เดินสาย N จากบาร์ N เข้าขั้ว N เข้า — RCBO แบบเสียบรับเฉพาะ L จากบัสบาร์`);
      else warnings.push(`${label(c.id)}: สาย N เข้าไม่ได้มาจากบาร์ N ของ ${label(cu.id)}`);
    }
  }

  // ---- จุดต่อ N-G (Main Bonding) ระบบ TN-C-S ----
  const kindOf = (end) => kinds.get(key(end.c, end.t));
  const bonds = [];
  for (const w of circuit.wires) {
    const ka = kindOf(w.from), kb = kindOf(w.to);
    if (ka === 'N' && kb === 'G') bonds.push({ w, n: key(w.from.c, w.from.t) });
    else if (ka === 'G' && kb === 'N') bonds.push({ w, n: key(w.to.c, w.to.t) });
  }
  const rods = circuit.comps.filter((c) => DEFS[c.type]?.earth);
  const cus = circuit.comps.filter((c) => c.type === 'consumer_unit');
  const earthUsed = circuit.wires.some((w) => kindOf(w.from) === 'G' || kindOf(w.to) === 'G');
  const rodRoots = new Set(rods.map((r) => gb.dsu.find(key(r.id, 'E'))));
  if (earthUsed && !rods.length) warnings.push('ยังไม่มีหลักดิน (Earth Rod) — ระบบสายดินต้องต่อลงหลักดิน');
  if (rods.length && cus.length && !cus.some((cu) => rodRoots.has(gb.dsu.find(key(cu.id, 'G1'))))) {
    warnings.push('บาร์ G ในตู้ยังไม่ได้ต่อลงหลักดิน');
  }
  if (earthUsed || rods.length) {
    if (!bonds.length) warnings.push('ยังไม่มีจุดต่อ N-G (Main Bonding) — ระบบ TN-C-S ต้องต่อ N กับ G 1 จุดที่ตู้เมน ก่อนเข้า RCD');
    else {
      if (bonds.length > 1) warnings.push(`มีจุดต่อ N-G ${bonds.length} จุด — ระบบ TN-C-S ต้องมีเพียง 1 จุดที่ตู้เมน (จุดที่เกินทำให้กระแสนิวทรัลไหลในสายดิน)`);
      const rcdOpen = {};
      for (const c of circuit.comps) rcdOpen[c.id] = prot(c, base[c.id]).rcd ? { ...base[c.id], on: false } : base[c.id];
      const gx = buildGraph(circuit, rcdOpen, new Set(bonds.map((b) => b.w.id)), ctxB);
      const after = bonds.filter((b) => gx.dsu.find(b.n) !== gx.dsu.find(Nk));
      if (after.length) warnings.push('จุดต่อ N-G อยู่หลัง RCD — กระแสนิวทรัลบางส่วนไหลกลับทางสายดินโดยไม่ผ่าน RCD ทำให้ RCD ตัดเอง ต้องย้ายไปต่อก่อน RCD');
      else if (bonds.length === 1) notes.push('จุดต่อ N-G มี 1 จุด อยู่ก่อน RCD ถูกต้องตามระบบ TN-C-S');
    }
  }
  // ---- เต้ารับ/เครื่องใช้ที่ยังไม่ได้ต่อสายดิน ----
  const cuGRoots = new Set(cus.map((cu) => gb.dsu.find(key(cu.id, 'G1'))));
  for (const c of circuit.comps) {
    if (!DEFS[c.type]?.faults) continue;
    const Lc = key(c.id, 'L');
    const fed = circuit.wires.some((w) => key(w.from.c, w.from.t) === Lc || key(w.to.c, w.to.t) === Lc);
    if (!fed) continue;
    const r = gb.dsu.find(key(c.id, 'G'));
    if (!rodRoots.has(r) && !cuGRoots.has(r)) warnings.push(`${label(c.id)} ยังไม่ได้ต่อสายดิน (ขา G) — ถ้าไฟรั่วลงโครงเครื่อง คนแตะจะถูกไฟดูด`);
  }
  return checks;
}

// ---------- วงจรย่อย: โหลดที่อุปกรณ์ป้องกันแต่ละตัวจ่ายไฟให้โดยตรง (ใช้ทำ Load Schedule) ----------
// คิดในสภาพ "ปกติ": เบรกเกอร์สับขึ้นทุกตัว สวิตช์ปิดวงจรทุกตัว ไม่มีความผิดปกติจำลอง
export function circuitsOf(circuit) {
  const meter = circuit.comps.find((c) => DEFS[c.type]?.source);
  const out = {};
  if (!meter) return out;
  const Lk = key(meter.id, 'L_out'), Nk = key(meter.id, 'N_out');
  const base = {};
  for (const c of circuit.comps) {
    const s = { ...(c.state || {}) };
    if (DEFS[c.type]?.protect) s.on = true;
    if (DEFS[c.type]?.faults) s.fault = null;
    if (c.type === 'switch1') s.on = true;
    if (c.type === 'switch2' || c.type === 'switch4') s.pos = 'both';
    if (c.type === 'meter') s.blown = false;
    base[c.id] = s;
  }
  // ดิมเมอร์และสวิตช์ตั้งเวลา/แสงแดด: ถือว่าปิดวงจร (เหมือนสวิตช์เปิดอยู่)
  const ctx = { clock: docClock(circuit), allOn: true, asBuilt: true };
  const gb = buildGraph(circuit, base, null, ctx);
  if (gb.dsu.find(Lk) === gb.dsu.find(Nk)) return out;
  const loadsLive = (g) => new Set(circuit.comps.filter((c) => {
    const ld = DEFS[c.type]?.loads({ ...c, state: base[c.id] }) || [];
    return ld.length && ld.some((l) => g.dsu.find(key(c.id, l.a)) === g.dsu.find(Lk) || g.dsu.find(key(c.id, l.b)) === g.dsu.find(Lk));
  }).map((c) => c.id));
  const all = loadsLive(gb);
  const devs = circuit.comps.filter((c) => { const p = prot(c, base[c.id]); return p.oc || p.rcd; });
  const S = new Map(), G = new Map();
  for (const d of devs) {
    const gOff = buildGraph(circuit, { ...base, [d.id]: { ...base[d.id], on: false } }, null, ctx);
    G.set(d.id, gOff);
    const off = loadsLive(gOff);
    S.set(d.id, new Set([...all].filter((id) => !off.has(id))));
  }
  for (const d of devs) {
    const sd = S.get(d.id), mine = new Set(sd);
    for (const e of devs) {
      const se = S.get(e.id);
      if (e !== d && se.size && [...se].every((id) => sd.has(id)) && (se.size < sd.size || isDownstream(G.get(d.id), e, Lk))) se.forEach((id) => mine.delete(id));
    }
    out[d.id] = { all: [...sd], loads: [...mine] };
  }
  return out;
}

// ขั้ว 2 ขั้วต่อถึงกันโดยตรงไหม (ผ่านสายไฟ/หน้าสัมผัสที่ปิดอยู่ ไม่ผ่านโหลด)
export function isConnected(circuit, a, b) {
  const st = cloneStates(circuit);
  const g = buildGraph(circuit, st, null, makeCtx(circuit, st));
  const ra = g.dsu.find(a);
  return ra !== null && ra === g.dsu.find(b);
}

// สถานะของอุปกรณ์ที่ solver เปลี่ยน (เช่นเบรกเกอร์ทริป) เทียบกับเดิม
export function changedStates(circuit, result) {
  const out = [];
  for (const c of circuit.comps) {
    if (JSON.stringify(c.state || {}) !== JSON.stringify(result.states[c.id] || {})) out.push(c.id);
  }
  return out;
}

// เครื่องวัดแรงดัน: แรงดันระหว่าง 2 จุด (null = จุดลอย ไม่ต่อกับอะไร วัดค่าไม่ได้)
export function probeVoltage(result, k1, k2) {
  const a = result?.voltages?.[k1], b = result?.voltages?.[k2];
  if (a === null || a === undefined || b === null || b === undefined) return null;
  return Math.abs(a - b);
}

// ---------- เครื่องวัดฉนวน (Megger 500 V) ----------
// วัดความต้านทานระหว่างจุด a กับ b (key ของขั้ว หรือ TRUE_EARTH) ในสภาพปัจจุบัน (states หลังจำลองแล้ว)
// คิดเฉพาะทางที่มีความต้านทานสูง: โหลด (หลอด/เครื่องใช้คร่อมสาย), ไฟรั่วจำลอง, ฉนวนสายเสื่อม, หลักดิน
// สาย หน้าสัมผัสที่ปิด บัสบาร์ จุดต่อ และขดลวดหม้อแปลง (L–N ฝั่งการไฟฟ้า) ถือว่าต่อถึงกัน
// คืนค่า { R: Ω (Infinity = ไม่มีทางต่อ), viaLoad: ค่าต่ำเพราะมีโหลดคร่อมอยู่ }
export function insulationTest(circuit, states, a, b) {
  const ctx = makeCtx(circuit, states);
  const { elems, add } = buildElems(circuit, states, ctx);
  const meter = circuit.comps.find((c) => DEFS[c.type]?.source);
  if (meter) {
    add(key(meter.id, 'L_out'), key(meter.id, 'N_out'), 0.05, { kind: 'tx' }); // ขดลวดหม้อแปลง
    add(TE, key(meter.id, 'N_out'), R_SUPPLY_EARTH, { kind: 'tx' });
  }
  const dsu = new DSU();
  dsu.add(a); dsu.add(b); dsu.add(TE);
  for (const e of elems) { dsu.add(e.a); dsu.add(e.b); if (e.R <= 2) dsu.union(e.a, e.b); }
  const A = dsu.find(a), B = dsu.find(b);
  if (A === B) return { R: 0, viaLoad: false };
  const big = elems.filter((e) => e.R > 2).map((e) => ({ ...e, a: dsu.find(e.a), b: dsu.find(e.b) })).filter((e) => e.a !== e.b);
  // จุดที่ไปถึงได้จาก a
  const nbr = new Map();
  for (const e of big) { (nbr.get(e.a) || nbr.set(e.a, []).get(e.a)).push(e.b); (nbr.get(e.b) || nbr.set(e.b, []).get(e.b)).push(e.a); }
  const reach = new Set([A]); const q = [A];
  while (q.length) { const u = q.shift(); for (const v of nbr.get(u) || []) if (!reach.has(v)) { reach.add(v); q.push(v); } }
  if (!reach.has(B)) return { R: Infinity, viaLoad: false };
  // จ่ายกระแส 1 A เข้าที่ a ออกที่ b (ต่อลงศูนย์) → R = V(a)
  const nodes = [...reach].filter((k) => k !== B), idx = new Map(nodes.map((k, i) => [k, i]));
  const n = nodes.length, M = Array.from({ length: n }, () => new Array(n).fill(0)), rhs = new Array(n).fill(0);
  for (const e of big) {
    if (!reach.has(e.a)) continue;
    const ia = idx.get(e.a), ib = idx.get(e.b);
    if (ia !== undefined) { M[ia][ia] += e.g; if (ib !== undefined) M[ia][ib] -= e.g; }
    if (ib !== undefined) { M[ib][ib] += e.g; if (ia !== undefined) M[ib][ia] -= e.g; }
  }
  rhs[idx.get(A)] = 1;
  const x = solveLinear(M, rhs);
  const V = (k) => (k === B ? 0 : x[idx.get(k)] ?? 0);
  const R = V(A);
  const viaLoad = big.some((e) => (e.kind === 'load') && reach.has(e.a) && Math.abs(V(e.a) - V(e.b)) * e.g > 0.1);
  return { R, viaLoad };
}

// ---------- มัลติมิเตอร์โหมดโอห์ม / เสียงต่อเนื่อง ----------
// วัดความต้านทานจริงระหว่างจุด a กับ b (key ของขั้ว หรือ TRUE_EARTH) ในสภาพปัจจุบัน (states หลังจำลองแล้ว)
// คิดทุกทาง: สาย (ตามความยาว/ขนาด) หน้าสัมผัสที่ปิด จุดต่อหลวม โหลด (จากกำลังไฟตอนทำงาน) ฉนวนเสื่อม หลักดิน
// และขดลวดหม้อแปลงฝั่งการไฟฟ้า (L–N) เหมือนเครื่องวัดฉนวน · ไม่แตะการคำนวณไฟเดิม
// คืนค่า { R: Ω (Infinity = ไม่มีทางต่อ = OL), viaSupply: ค่าต่ำลงมากเพราะวัดผ่านหม้อแปลงฝั่งการไฟฟ้า (เบรกเกอร์ยังสับขึ้น) }
export function ohmTest(circuit, states, a, b) {
  const R = ohmCalc(circuit, states, a, b, true);
  const viaSupply = Number.isFinite(R) && !(ohmCalc(circuit, states, a, b, false) <= R * 2 + 0.01);
  return { R, viaSupply };
}
function ohmCalc(circuit, states, a, b, supply) {
  if (a === b) return 0;
  const ctx = makeCtx(circuit, states);
  const { elems, add } = buildElems(circuit, states, ctx);
  const meter = supply && circuit.comps.find((c) => DEFS[c.type]?.source);
  if (meter) {
    add(key(meter.id, 'L_out'), key(meter.id, 'N_out'), 0.05, { kind: 'tx' }); // ขดลวดหม้อแปลง
    add(TE, key(meter.id, 'N_out'), R_SUPPLY_EARTH, { kind: 'tx' });
  }
  const nbr = new Map();
  for (const e of elems) {
    (nbr.get(e.a) || nbr.set(e.a, []).get(e.a)).push(e.b);
    (nbr.get(e.b) || nbr.set(e.b, []).get(e.b)).push(e.a);
  }
  const reach = new Set([a]); const q = [a];
  while (q.length) { const u = q.shift(); for (const v of nbr.get(u) || []) if (!reach.has(v)) { reach.add(v); q.push(v); } }
  if (!reach.has(b)) return Infinity;
  // จ่ายกระแส 1 A เข้าที่ a ออกที่ b (ต่อลงศูนย์) → R = V(a)
  const nodes = [...reach].filter((k) => k !== b), idx = new Map(nodes.map((k, i) => [k, i]));
  const n = nodes.length, M = Array.from({ length: n }, () => new Array(n).fill(0)), rhs = new Array(n).fill(0);
  for (const e of elems) {
    if (!reach.has(e.a) || e.a === e.b) continue;
    const ia = idx.get(e.a), ib = idx.get(e.b);
    if (ia !== undefined) { M[ia][ia] += e.g; if (ib !== undefined) M[ia][ib] -= e.g; }
    if (ib !== undefined) { M[ib][ib] += e.g; if (ia !== undefined) M[ib][ia] -= e.g; }
  }
  rhs[idx.get(a)] = 1;
  const x = solveLinear(M, rhs);
  const R = x[idx.get(a)];
  return Number.isFinite(R) ? Math.max(0, R) : Infinity;
}
