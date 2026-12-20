// wireedit.js — แก้แนวสายที่เดินไว้แล้ว โดยสายยังหักฉาก 90° และปลายสายติดขั้วเดิม
// ใช้ได้ทั้งในหน้าเว็บและในชุดทดสอบ Node (ไม่แตะ DOM)
//
// แนวสายบนจอ (poly) = ขั้วต้น → จุดหักมุม → ขั้วปลาย ที่เก็บใน wire.pts (เติมมุมให้เองด้วย orthoRoute)
// ตอนแก้ จะขยาย poly เป็น E = [ขั้วต้น, ตอต้น, ...จุดกลาง..., ตอปลาย, ขั้วปลาย] พร้อมทิศของแต่ละช่วง O ('h' แนวนอน / 'v' แนวตั้ง)
//   - ตอต้น/ตอปลาย = จุดที่ทับขั้วไว้ก่อน ถ้าช่วงที่ติดขั้วถูกลาก จะยืดเป็นเส้นสั้น ๆ ตั้งฉากออกจากขั้ว (ขั้วไม่ขยับ)
//   - จุดที่อยู่กลางเส้นตรง (เช่น จุดที่ดับเบิลคลิกเพิ่ม) แยกเป็น 2 จุดซ้อนกัน มีช่วงยาว 0 ตั้งฉากคั่น
//     จึงลากครึ่งซ้าย/ครึ่งขวาแยกกันได้ (เกิดเป็นขั้นบันได)
// ลากช่วง = เลื่อนทั้งช่วงขึ้นลง (แนวนอน) หรือซ้ายขวา (แนวตั้ง) ช่วงข้างเคียงยืดหดตาม
// ลากจุดหักมุม = เลื่อนสองช่วงที่ติดจุดนั้นพร้อมกัน

// เส้นหักฉาก 90°: ถ้าจุดถัดไปไม่อยู่แนวเดียวกัน จะเติมจุดหักมุมให้ (แนวนอนก่อน)
export function orthoRoute(points) {
  const out = [];
  for (const p of points) {
    const q = out[out.length - 1];
    if (q && q[0] !== p[0] && q[1] !== p[1]) out.push([p[0], q[1]]);
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push([p[0], p[1]]);
  }
  return out;
}

const same = (p, q) => p[0] === q[0] && p[1] === q[1];
const dirOf = (p, q) => (p[1] === q[1] ? 'h' : 'v');
const perp = (o) => (o === 'h' ? 'v' : 'h');
const key = (p) => p[0] + ',' + p[1];
// จุด q อยู่กลางเส้นตรงระหว่าง p กับ r (ทั้งสามจุดแนวนอนเดียวกันหรือแนวตั้งเดียวกัน)
const collinear = (p, q, r) => (p[1] === q[1] && q[1] === r[1]) || (p[0] === q[0] && q[0] === r[0]);

// ตัดจุดซ้ำที่อยู่ติดกัน
export function dedupe(pts) {
  const out = [];
  for (const p of pts) if (!out.length || !same(out[out.length - 1], p)) out.push([p[0], p[1]]);
  return out;
}

// จุดกลางสาย (ไม่นับขั้ว) ที่อยู่บนเส้นตรง — ใช้จำว่าเป็นจุดที่ผู้ใช้ตั้งใจใส่ไว้
export function collinearKeys(poly) {
  const s = new Set();
  for (let i = 1; i < poly.length - 1; i++) if (collinear(poly[i - 1], poly[i], poly[i + 1])) s.add(key(poly[i]));
  return s;
}

// ขยาย poly เพื่อแก้: คืน { E, O, segE, vertE } — segE[s] = ช่วงใน E ของช่วง s ใน poly, vertE[k] = จุดใน E ของจุด k ใน poly
export function expand(poly) {
  const n = poly.length;
  if (n < 2) return null;
  const E = [poly[0].slice(), poly[0].slice()], O = [perp(dirOf(poly[0], poly[1]))];
  const segE = [], vertE = [[0]];
  for (let k = 1; k < n - 1; k++) {
    segE.push(E.length - 1); O.push(dirOf(poly[k - 1], poly[k]));
    const o2 = dirOf(poly[k], poly[k + 1]);
    if (O[O.length - 1] === o2) { // จุดกลางเส้นตรง: แยกเป็นสองจุดซ้อน มีช่วงยาว 0 ตั้งฉากคั่น
      E.push(poly[k].slice()); O.push(perp(o2)); E.push(poly[k].slice());
      vertE.push([E.length - 2, E.length - 1]);
    } else { E.push(poly[k].slice()); vertE.push([E.length - 1]); }
  }
  segE.push(E.length - 1); O.push(dirOf(poly[n - 2], poly[n - 1]));
  E.push(poly[n - 1].slice()); O.push(perp(dirOf(poly[n - 2], poly[n - 1]))); E.push(poly[n - 1].slice());
  vertE.push([E.length - 1]);
  return { E, O, segE, vertE };
}

// เลื่อนช่วง j ของ E ไปที่พิกัด v (แนวนอน = ค่า y, แนวตั้ง = ค่า x) · ช่วงที่ติดขั้วโดยตรง (ตอ) ลากไม่ได้
export function moveSeg(E0, O, j, v) {
  const E = E0.map((p) => p.slice());
  if (j <= 0 || j >= E.length - 2) return E;
  const ax = O[j] === 'h' ? 1 : 0;
  E[j][ax] = v; E[j + 1][ax] = v;
  return E;
}

// เลื่อนจุด i ของ E (ไม่ใช่ขั้ว/ตอ) ไปที่ p โดยเลื่อนสองช่วงที่ติดจุดนั้น (ทิศของสองช่วงต้องตั้งฉากกัน)
export function moveVertex(E0, O, i, p) {
  const E = E0.map((q) => q.slice());
  if (i <= 1 || i >= E.length - 2) return E;
  for (const j of [i - 1, i]) {
    const ax = O[j] === 'h' ? 1 : 0;
    E[j][ax] = p[ax]; E[j + 1][ax] = p[ax];
  }
  return E;
}

// จุดของ E ที่จะลากเมื่อจับที่จุด k ของ poly — จุดกลางเส้นตรง (สองจุดซ้อน) เลือกฝั่งที่สั้นกว่า เพื่อให้สายขยับน้อยที่สุด
export function vertexIndex(ex, k) {
  const ids = ex.vertE[k];
  if (!ids || ids.length === 1) return ids?.[0];
  const [i, i2] = ids, E = ex.E;
  const len = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]);
  return len(E[i - 1], E[i]) <= len(E[i2], E[i2 + 1]) ? i : i2;
}

// เก็บผล: จุดกลางสาย (ไม่รวมขั้ว) ตัดจุดซ้ำ และตัดจุดที่ยุบลงบนเส้นตรงจากการลากครั้งนี้
// (จุดบนเส้นตรงที่มีอยู่แล้วก่อนลาก keep = collinearKeys(poly เดิม) ยังเก็บไว้)
export function finish(E, keep = new Set()) {
  const out = [], merged = [];
  for (const p of E) {
    if (out.length && same(out[out.length - 1], p)) { merged[out.length - 1] = true; continue; }
    out.push([p[0], p[1]]); merged.push(false);
  }
  for (let i = out.length - 2; i >= 1; i--) {
    if (i >= out.length - 1) continue;
    if (merged[i] && collinear(out[i - 1], out[i], out[i + 1]) && !keep.has(key(out[i]))) { out.splice(i, 1); merged.splice(i, 1); }
  }
  return out.slice(1, -1);
}

// ช่วงของ poly ที่ใกล้จุด p ที่สุด → { s, q (จุดบนช่วงที่ใกล้ที่สุด), d (ระยะ) }
export function nearestSeg(poly, p) {
  let best = null;
  for (let s = 0; s < poly.length - 1; s++) {
    const [a, b] = [poly[s], poly[s + 1]];
    const q = a[1] === b[1]
      ? [Math.min(Math.max(p[0], Math.min(a[0], b[0])), Math.max(a[0], b[0])), a[1]]
      : [a[0], Math.min(Math.max(p[1], Math.min(a[1], b[1])), Math.max(a[1], b[1]))];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!best || d < best.d) best = { s, q, d };
  }
  return best;
}

// ดับเบิลคลิกบนสาย: เพิ่มจุดบนช่วงที่ใกล้ที่สุด (ปัดตามกริด g ตามแนวช่วง) → คืน pts ใหม่ หรือ null ถ้าเพิ่มไม่ได้
export function addPoint(poly, p, snapFn = (v) => Math.round(v)) {
  const hit = nearestSeg(poly, p); if (!hit) return null;
  const [a, b] = [poly[hit.s], poly[hit.s + 1]];
  const h = a[1] === b[1], ax = h ? 0 : 1;
  const lo = Math.min(a[ax], b[ax]), hi = Math.max(a[ax], b[ax]);
  let v = snapFn(hit.q[ax]);
  if (v <= lo || v >= hi) v = Math.round(hit.q[ax]);
  if (v <= lo || v >= hi) return null; // ช่วงสั้นเกินไป
  const q = h ? [v, a[1]] : [a[0], v];
  const out = poly.map((x) => x.slice());
  out.splice(hit.s + 1, 0, q);
  return out.slice(1, -1);
}

// คลิกขวาที่จุด k ของ poly: ลบจุดนั้น
//   จุดบนเส้นตรง → ลบทิ้ง · จุดหักมุม → สายไปเลี้ยวที่มุมอีกด้านแทน แล้วตัดจุดที่กลายเป็นเส้นตรงข้าง ๆ (สายหักน้อยลง)
export function deletePoint(poly, k) {
  if (k <= 0 || k >= poly.length - 1) return null;
  const L = poly[k - 1], X = poly[k], R = poly[k + 1];
  let out = poly.map((p) => p.slice());
  if (L[0] === R[0] || L[1] === R[1]) out.splice(k, 1);
  else {
    const c1 = [R[0], L[1]], c2 = [L[0], R[1]];
    out[k] = same(c1, X) ? c2 : c1;
  }
  out = dedupe(out);
  // ตัดจุดที่กลายเป็นเส้นตรงรอบจุดที่ลบ
  for (let pass = 0; pass < 2; pass++) {
    for (let i = Math.min(out.length - 2, k + 1); i >= Math.max(1, k - 1); i--) {
      if (i < out.length - 1 && collinear(out[i - 1], out[i], out[i + 1])) out.splice(i, 1);
    }
  }
  return out.slice(1, -1);
}
