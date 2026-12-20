// ทดสอบการแก้แนวสายที่เดินไว้แล้ว (js/wireedit.js): ลากช่วงสาย / จุดหักมุม / เพิ่ม-ลบจุด
// ทุกผลต้องหักฉาก 90° และเริ่ม-จบที่ขั้วเดิม
import test from 'node:test';
import assert from 'node:assert/strict';
import { orthoRoute, dedupe, expand, moveSeg, moveVertex, vertexIndex, finish, collinearKeys, nearestSeg, addPoint, deletePoint } from '../js/wireedit.js';

const A = [0, 0], B = [200, 100];
const route = (a, pts, b) => dedupe(orthoRoute([a, ...pts, b]));
const ortho = (poly) => poly.every((p, i) => !i || p[0] === poly[i - 1][0] || p[1] === poly[i - 1][1]);
function check(a, pts, b) {
  const r = route(a, pts, b);
  assert.ok(ortho(r), 'หักฉาก 90°');
  assert.deepEqual(r[0], a); assert.deepEqual(r[r.length - 1], b);
  // จุดที่เก็บต่อกันหักฉากอยู่แล้ว (orthoRoute ไม่ต้องเติมมุมเอง)
  const raw = [a, ...pts, b];
  assert.ok(raw.every((p, i) => !i || p[0] === raw[i - 1][0] || p[1] === raw[i - 1][1]), 'จุดที่เก็บต่อกันตรงแนว');
  return r;
}
function dragSeg(a, pts, b, s, v) {
  const poly = route(a, pts, b), ex = expand(poly);
  return finish(moveSeg(ex.E, ex.O, ex.segE[s], v), collinearKeys(poly));
}
function dragVert(a, pts, b, k, p) {
  const poly = route(a, pts, b), ex = expand(poly);
  return finish(moveVertex(ex.E, ex.O, vertexIndex(ex, k), p), collinearKeys(poly));
}

test('orthoRoute เหมือนเดิม (ย้ายมาจาก render.js)', () => {
  assert.deepEqual(orthoRoute([[0, 0], [100, 50]]), [[0, 0], [100, 0], [100, 50]]);
  assert.deepEqual(orthoRoute([[0, 0], [0, 0], [0, 40]]), [[0, 0], [0, 40]]);
});

test('ลากช่วงกลางของสายรูปตัว L (แนวนอนก่อน): ช่วงแรกติดขั้วต้น → เกิดขาสั้นตั้งฉากออกจากขั้ว', () => {
  // สาย A(0,0) → (200,0) → B(200,100) ช่วง 0 แนวนอน · ลากลงไป y = 60
  const pts = dragSeg(A, [], B, 0, 60);
  assert.deepEqual(pts, [[0, 60], [200, 60]]);
  const r = check(A, pts, B);
  assert.deepEqual(r, [[0, 0], [0, 60], [200, 60], [200, 100]]);
});

test('ลากช่วงแนวตั้งที่ติดขั้วปลายไปซ้าย-ขวา: ขั้วปลายไม่ขยับ', () => {
  const pts = dragSeg(A, [], B, 1, 120);
  const r = check(A, pts, B);
  assert.deepEqual(r, [[0, 0], [120, 0], [120, 100], [200, 100]]);
});

test('ลากช่วงกลางของขั้นบันได: ช่วงข้างเคียงยืดหดตาม จุดหักมุมไม่เพิ่ม', () => {
  const pts0 = [[100, 0], [100, 100]]; // A → (100,0) → (100,100) → B
  const pts = dragSeg(A, pts0, B, 1, 40);
  assert.deepEqual(pts, [[40, 0], [40, 100]]);
  check(A, pts, B);
});

test('สายเส้นตรง (ไม่มีจุดหักมุม) ลากลงได้ เป็นรูปตัว U', () => {
  const b = [200, 0];
  const pts = dragSeg(A, [], b, 0, 80);
  const r = check(A, pts, b);
  assert.deepEqual(r, [[0, 0], [0, 80], [200, 80], [200, 0]]);
});

test('ลากช่วงกลับที่เดิม = แนวสายเหมือนเดิม ไม่มีจุดเกิน', () => {
  assert.deepEqual(route(A, dragSeg(A, [], B, 0, 0), B), route(A, [], B));
  const pts0 = [[100, 0], [100, 100]];
  assert.deepEqual(dragSeg(A, pts0, B, 1, 100), pts0);
});

test('ลากช่วงให้ทับแนวช่วงอื่น: ช่วงยาว 0 ถูกตัดทิ้ง สายสะอาด', () => {
  // ขั้นบันได A → (100,0) → (100,100) → B · ลากช่วงแรก (y=0 ติดขั้ว) ลงไป y=100 = ทับช่วงสุดท้าย
  const pts = dragSeg(A, [[100, 0], [100, 100]], B, 0, 100);
  const r = check(A, pts, B);
  assert.deepEqual(r, [[0, 0], [0, 100], [200, 100]]);
});

test('ลากจุดหักมุม: สองช่วงที่ติดจุดเลื่อนตาม ขั้วไม่ขยับ', () => {
  // สาย L: A → (200,0) → B ลากมุมไป (150, 40)
  const pts = dragVert(A, [], B, 1, [150, 40]);
  const r = check(A, pts, B);
  assert.deepEqual(r, [[0, 0], [0, 40], [150, 40], [150, 100], [200, 100]]);
});

test('ลากจุดหักมุมกลางขั้นบันได', () => {
  const pts = dragVert(A, [[100, 0], [100, 100]], B, 2, [60, 80]);
  const r = check(A, pts, B);
  assert.deepEqual(r, [[0, 0], [60, 0], [60, 80], [200, 80], [200, 100]]);
});

test('เพิ่มจุดบนช่วงสาย (ปัดตามกริด) แล้วลากจุดนั้น = หักเป็นขั้นที่ฝั่งสั้นกว่า', () => {
  const b = [200, 0];
  const g = (v) => Math.round(v / 20) * 20;
  const pts = addPoint(route(A, [], b), [47, 3], g);
  assert.deepEqual(pts, [[40, 0]]);
  // จุดบนเส้นตรงยังเป็นจุดจับ (ไม่หายตอนเก็บ)
  const poly = route(A, pts, b);
  assert.deepEqual(poly, [[0, 0], [40, 0], [200, 0]]);
  // ลากจุด (ฝั่งซ้ายสั้นกว่า) ลงไป (60, 40): ครึ่งซ้ายเลื่อนลง ครึ่งขวาอยู่ที่เดิม
  const moved = dragVert(A, pts, b, 1, [60, 40]);
  const r = check(A, moved, b);
  assert.deepEqual(r, [[0, 0], [0, 40], [60, 40], [60, 0], [200, 0]]);
});

test('จุดที่เพิ่มไว้ยังอยู่เมื่อลากช่วงอื่น และลากครึ่งใดครึ่งหนึ่งแยกกันได้', () => {
  const b = [200, 0];
  const pts = [[100, 0]];
  // ลากครึ่งขวา (ช่วง 1) ลง 50
  const moved = dragSeg(A, pts, b, 1, 50);
  const r = check(A, moved, b);
  assert.deepEqual(r, [[0, 0], [100, 0], [100, 50], [200, 50], [200, 0]]);
  // สายที่มีจุดบนเส้นตรงอีกจุด ลากช่วงอื่นแล้วจุดนั้นยังอยู่
  const two = [[50, 0], [150, 0]];
  const m2 = dragSeg(A, two, b, 1, 30);
  assert.deepEqual(route(A, m2, b), [[0, 0], [50, 0], [50, 30], [150, 30], [150, 0], [200, 0]]);
});

test('addPoint: ช่วงสั้นเกินไปหรือคลิกตรงมุม = ไม่เพิ่ม', () => {
  assert.equal(addPoint(route(A, [], [1, 0]), [0.5, 0]), null);
  const pts = addPoint(route(A, [], B), [200, 0], (v) => Math.round(v / 20) * 20);
  // ตรงมุมพอดี → ปัดแล้วยังเป็นมุม → ไม่เพิ่ม
  assert.equal(pts, null);
});

test('deletePoint: ลบจุดบนเส้นตรง = แนวเดิม · ลบมุมตัว L = เลี้ยวมุมอีกด้าน · ลบมุมขั้นบันได = หักน้อยลง', () => {
  const b = [200, 0];
  assert.deepEqual(deletePoint(route(A, [[100, 0]], b), 1), []);
  const L = deletePoint(route(A, [], B), 1);
  assert.deepEqual(route(A, L, B), [[0, 0], [0, 100], [200, 100]]);
  check(A, L, B);
  const st = deletePoint(route(A, [[100, 0], [100, 100]], B), 1);
  const r = check(A, st, B);
  assert.equal(r.length, 3); // เหลือ 1 มุม
  assert.equal(deletePoint(route(A, [], B), 0), null); // ขั้วลบไม่ได้
});

test('nearestSeg: หาช่วงที่ใกล้ที่สุด', () => {
  const poly = route(A, [], B);
  assert.equal(nearestSeg(poly, [80, 6]).s, 0);
  assert.equal(nearestSeg(poly, [195, 70]).s, 1);
});

test('สุ่มลากหลายแบบ: ผลหักฉากและติดขั้วเดิมเสมอ', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let n = 0; n < 300; n++) {
    const a = [Math.round(rnd() * 20) * 20, Math.round(rnd() * 20) * 20], b = [Math.round(rnd() * 20) * 20, Math.round(rnd() * 20) * 20];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    let pts = [];
    for (let m = 0; m < 4; m++) {
      const poly = route(a, pts, b), ex = expand(poly);
      if (rnd() < 0.5) {
        const s = Math.floor(rnd() * (poly.length - 1));
        pts = finish(moveSeg(ex.E, ex.O, ex.segE[s], Math.round(rnd() * 20) * 20), collinearKeys(poly));
      } else if (poly.length > 2) {
        const k = 1 + Math.floor(rnd() * (poly.length - 2));
        pts = finish(moveVertex(ex.E, ex.O, vertexIndex(ex, k), [Math.round(rnd() * 20) * 20, Math.round(rnd() * 20) * 20]), collinearKeys(poly));
      } else {
        pts = addPoint(poly, [rnd() * 400, rnd() * 400], (v) => Math.round(v / 20) * 20) || pts;
      }
      check(a, pts, b);
    }
  }
});
