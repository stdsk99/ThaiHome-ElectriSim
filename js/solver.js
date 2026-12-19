// solver.js — แกนจำลองไฟฟ้า (แยกจากหน้าจอ รัน Unit Test ใน Node.js ได้)
//
// หลักการ: สร้าง "โครงข่ายการเชื่อมต่อ" (Netlist) จากสายไฟจริงที่ผู้ใช้เดิน
// + หน้าสัมผัสภายในอุปกรณ์ที่ปิดอยู่ แล้วรวมขั้วที่ต่อถึงกันเป็น "จุดต่อ (node)" เดียวกัน
// - ถ้าขั้ว L ของมิเตอร์กับขั้ว N ต่อถึงกันโดยตรง (ไม่ผ่านโหลด) = ลัดวงจร
//   → หาเบรกเกอร์ที่อยู่ใกล้จุดเกิดเหตุที่สุดที่ตัดแล้วหายช็อต แล้วสั่งทริปทันที (Magnetic Trip)
// - ขั้วที่ต่อถึง L ของมิเตอร์ = มีไฟ (Live), โหลดที่ขั้วหนึ่งได้ L อีกขั้วได้ N = ทำงาน
// ช่วง 1: ยังไม่คิด Thermal Trip, ไฟรั่ว/RCD, แรงดันตก, Ib ≤ In ≤ Iz (ทำในช่วง 2)

import { DEFS, V_NOMINAL } from './catalog.js';

export const key = (cid, tid) => cid + ':' + tid;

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

// สร้างกราฟจากวงจร โดยใช้สถานะอุปกรณ์ที่ส่งมา (states) — ใช้ทดลอง "ถ้าตัดตัวนี้" ได้
function buildGraph(circuit, states) {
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
    const a = key(w.from.c, w.from.t), b = key(w.to.c, w.to.t);
    if (!termsOf.get(w.from.c)?.has(w.from.t) || !termsOf.get(w.to.c)?.has(w.to.t)) continue;
    dsu.union(a, b); addAdj(a, b, { kind: 'wire', id: w.id });
  }
  for (const c of circuit.comps) {
    const def = DEFS[c.type]; if (!def) continue;
    const view = { ...c, state: states[c.id] || {} };
    for (const [ta, tb] of def.links(view)) {
      const a = key(c.id, ta), b = key(c.id, tb);
      dsu.union(a, b); addAdj(a, b, { kind: 'link', comp: c.id, pole: ta });
    }
  }
  return { dsu, adj };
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

const isOC = (c) => DEFS[c.type]?.protect?.(c)?.oc;

/**
 * จำลองวงจร
 * @param {{comps:Array, wires:Array}} circuit
 * @returns ผลการจำลอง (ไม่แก้ไข circuit เดิม) — states คือสถานะใหม่ของอุปกรณ์หลังเกิดทริป
 */
export function solve(circuit) {
  const states = cloneStates(circuit);
  const events = [];
  const warnings = [];
  const meters = circuit.comps.filter((c) => DEFS[c.type]?.source);
  if (meters.length > 1) warnings.push('มีมิเตอร์มากกว่า 1 ตัว — ระบบใช้ตัวแรกเป็นแหล่งจ่าย');
  const meter = meters[0] || null;
  const Lk = meter ? key(meter.id, 'L_out') : null;
  const Nk = meter ? key(meter.id, 'N_out') : null;
  const faultWires = new Set();

  // ---- วนตรวจลัดวงจรจนกว่าวงจรจะไม่ช็อต ----
  for (let iter = 0; meter && iter < 40; iter++) {
    if (states[meter.id].blown) break;
    const g = buildGraph(circuit, states);
    const rootL = g.dsu.find(Lk);
    if (rootL !== g.dsu.find(Nk)) break; // ไม่ลัดวงจร

    // หาอุปกรณ์ป้องกันที่ปิดอยู่ ซึ่ง "ตัดตัวเดียวแล้วหายช็อต"
    const clearing = [];
    for (const c of circuit.comps) {
      if (!isOC({ ...c, state: states[c.id] }) || !states[c.id].on) continue;
      const trial = { ...states, [c.id]: { ...states[c.id], on: false } };
      const g2 = buildGraph(circuit, trial);
      if (g2.dsu.find(Lk) !== g2.dsu.find(Nk)) clearing.push({ c, g2 });
    }
    // สายที่อยู่ในเส้นทางช็อต (เส้นทางที่ L วิ่งไปชน N โดยไม่ผ่านโหลด)
    const shortPath = bfsPath(g.adj, Lk, Nk) || [];
    const shortedWires = shortPath.filter((e) => e.kind === 'wire').map((e) => ({ id: e.id }));
    const shortComps = [...new Set(shortPath.filter((e) => e.kind === 'link').map((e) => e.comp))];

    if (!clearing.length) {
      // ไม่มีเบรกเกอร์ป้องกัน → ฟิวส์/สายเมนการไฟฟ้าขาด
      states[meter.id] = { ...states[meter.id], blown: true };
      shortedWires.forEach((w) => faultWires.add(w.id));
      events.push({ type: 'blown', id: meter.id, cause: 'short', wires: shortedWires.map((w) => w.id), comps: shortComps });
      break;
    }
    // เลือกตัวที่อยู่ "ปลายน้ำ" สุด (ใกล้จุดเกิดเหตุ): ไม่มีตัวอื่นในรายการที่อยู่ถัดลงไปจากมัน
    const downstreamOf = (x, y) => { // y อยู่ถัดจาก x ไหม (ตัด x แล้ว ขั้วเข้าของ y ไม่มีไฟ)
      const yIn = key(y.c.id, 'L_in');
      return x.g2.dsu.find(yIn) !== x.g2.dsu.find(Lk);
    };
    let pick = clearing.filter((x) => !clearing.some((y) => y !== x && downstreamOf(x, y)));
    if (!pick.length) pick = clearing;
    pick.sort((a, b) => Number(a.c.props.rating) - Number(b.c.props.rating));
    const chosen = pick[0];
    shortedWires.forEach((w) => faultWires.add(w.id));
    states[chosen.c.id] = { ...states[chosen.c.id], on: false, tripped: 'short' };
    events.push({ type: 'trip', id: chosen.c.id, cause: 'short', wires: shortedWires.map((w) => w.id), comps: shortComps.filter((id) => id !== chosen.c.id) });
  }

  // ---- สถานะสุดท้าย ----
  const g = buildGraph(circuit, states);
  const live = meter && !states[meter.id].blown;
  const rootL = live ? g.dsu.find(Lk) : '__none_L';
  const rootN = live ? g.dsu.find(Nk) : '__none_N';
  const earthRoots = new Set(circuit.comps.filter((c) => DEFS[c.type]?.earth).map((c) => g.dsu.find(key(c.id, 'E'))));

  const potential = (k) => {
    const r = g.dsu.find(k);
    if (r === null) return null;
    if (r === rootL) return 'L';
    if (r === rootN) return 'N';
    if (earthRoots.has(r)) return 'E';
    return null;
  };

  const terminals = {};
  for (const k of g.dsu.p.keys()) terminals[k] = potential(k);

  const wires = {};
  for (const w of circuit.wires) {
    const p = potential(key(w.from.c, w.from.t));
    wires[w.id] = { live: p === 'L', neutral: p === 'N', earth: p === 'E', I: 0, fault: faultWires.has(w.id) };
  }

  const comps = {};
  const linkI = new Map();
  let totalI = 0, totalP = 0;
  for (const c of circuit.comps) {
    const def = DEFS[c.type]; if (!def) continue;
    const info = { on: false, I: 0, V: 0 };
    for (const ld of def.loads({ ...c, state: states[c.id] })) {
      let a = key(c.id, ld.a), b = key(c.id, ld.b);
      let pa = potential(a), pb = potential(b);
      if (pa === 'N' && pb === 'L') { [a, b] = [b, a]; [pa, pb] = [pb, pa]; }
      if (pa === 'L' && pb === 'N' && ld.P > 0) {
        const I = ld.P / (V_NOMINAL * (ld.PF || 1));
        info.on = true; info.I += I; info.V = V_NOMINAL;
        totalI += I; totalP += ld.P;
        // กระแสเดินตามเส้นทางสั้นสุด (วงจรกิ่ง Radial ถูกต้อง; วงจร Loop เป็นค่าประมาณ — ปรับในช่วง 2)
        for (const e of [...(bfsPath(g.adj, Lk, a) || []), ...(bfsPath(g.adj, b, Nk) || [])]) {
          if (e.kind === 'wire') wires[e.id].I += I;
          else { const lk = e.comp + '|' + e.pole; linkI.set(lk, (linkI.get(lk) || 0) + I); }
        }
      } else if (pa === 'L' && pb === 'L') {
        info.V = 0;
      }
    }
    if (def.meterKind === 'V') {
      const pl = potential(key(c.id, 'L')), pn = potential(key(c.id, 'N'));
      info.V = (pl === 'L' && pn === 'N') || (pl === 'N' && pn === 'L') ? V_NOMINAL : 0;
      info.on = info.V > 0;
    }
    comps[c.id] = info;
  }
  // กระแสผ่านอุปกรณ์ = ค่ามากสุดของแต่ละขั้ว (เบรกเกอร์ 2P มีกระแสผ่านทั้งขั้ว L และ N)
  for (const [lk, I] of linkI) {
    const id = lk.slice(0, lk.lastIndexOf('|'));
    if (!comps[id]) continue;
    comps[id].I = Math.max(comps[id].I, I);
  }
  for (const c of circuit.comps) {
    if (DEFS[c.type]?.meterKind === 'A') comps[c.id].on = !!live && potential(key(c.id, 'L_in')) === 'L';
  }
  if (!meter) warnings.push('ยังไม่มีมิเตอร์ไฟ (แหล่งจ่าย) บนกระดาน');
  else if (!live) warnings.push('ไฟดับทั้งบ้าน: ฟิวส์/สายเมนการไฟฟ้าขาดจากการลัดวงจรที่ไม่มีเบรกเกอร์ป้องกัน — กดรีเซ็ตที่มิเตอร์');

  return { hasSource: !!live, states, events, warnings, terminals, wires, comps, totalI, totalP };
}

// สถานะของอุปกรณ์ที่ solver เปลี่ยน (เช่นเบรกเกอร์ทริป) เทียบกับเดิม
export function changedStates(circuit, result) {
  const out = [];
  for (const c of circuit.comps) {
    if (JSON.stringify(c.state || {}) !== JSON.stringify(result.states[c.id] || {})) out.push(c.id);
  }
  return out;
}
