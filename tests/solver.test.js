// Unit Test ของแกนจำลองไฟฟ้า — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../js/solver.js';
import { defaultProps, defaultState } from '../js/catalog.js';

// ตัวช่วยสร้างวงจรสั้น ๆ
function circuit() {
  const c = { comps: [], wires: [] };
  let n = 0;
  c.add = (type, props = {}, state = {}) => {
    const id = type + (++n);
    c.comps.push({ id, type, x: 0, y: 0, rot: 0, props: { ...defaultProps(type), ...props }, state: { ...defaultState(type), ...state } });
    return id;
  };
  c.wire = (a, ta, b, tb) => { c.wires.push({ id: 'w' + (++n), from: { c: a, t: ta }, to: { c: b, t: tb }, pts: [], props: {} }); return 'w' + n; };
  return c;
}

// มิเตอร์ → เมน 2P → ลูกย่อย MCB → หลอดไฟ (N กลับผ่านบาร์ N ของตู้)
function basicLamp({ mcbOn = true } = {}) {
  const c = circuit();
  const m = c.add('meter'), cu = c.add('consumer_unit'), mb = c.add('main_breaker');
  const cb = c.add('mcb', {}, { on: mcbOn }), lamp = c.add('lamp', { watt: 100 });
  c.wire(m, 'L_out', mb, 'L_in');
  c.wire(m, 'N_out', mb, 'N_in');
  c.wire(mb, 'L_out', cb, 'L_in');
  c.wire(mb, 'N_out', cu, 'N1');
  const wl = c.wire(cb, 'L_out', lamp, 'L');
  c.wire(cu, 'N2', lamp, 'N');
  return { c, m, mb, cb, lamp, wl };
}

test('ไม่มีมิเตอร์ = ไม่มีไฟ และมีคำเตือน', () => {
  const c = circuit(); c.add('lamp');
  const r = solve(c);
  assert.equal(r.hasSource, false);
  assert.ok(r.warnings.some((w) => w.includes('มิเตอร์')));
});

test('วงจรหลอดไฟพื้นฐาน: หลอดติด สายเฟสมีไฟ กระแส = P/V', () => {
  const { c, lamp, wl } = basicLamp();
  const r = solve(c);
  assert.equal(r.hasSource, true);
  assert.equal(r.comps[lamp].on, true);
  assert.equal(r.wires[wl].live, true);
  assert.ok(Math.abs(r.comps[lamp].I - 100 / 220) < 0.03 * 100 / 220); // ต่างได้เล็กน้อยจากแรงดันตกในสาย
  assert.ok(Math.abs(r.wires[wl].I - r.comps[lamp].I) < 1e-6);
  assert.equal(r.events.length, 0);
});

test('ปิดลูกย่อย MCB: หลอดดับ สายหลังเบรกเกอร์ไม่มีไฟ', () => {
  const { c, lamp, wl } = basicLamp({ mcbOn: false });
  const r = solve(c);
  assert.equal(r.comps[lamp].on, false);
  assert.equal(r.wires[wl].live, false);
});

test('ลัดวงจร L-N ที่โหลด: ลูกย่อยใกล้จุดเกิดเหตุทริป เมนไม่ทริป', () => {
  const { c, mb, cb } = basicLamp();
  const ld = c.add('load', {}, { fault: 'shortLN' });
  c.wire(cb, 'L_out', ld, 'L');
  c.wire(c.comps.find((x) => x.type === 'consumer_unit').id, 'N3', ld, 'N');
  const r = solve(c);
  assert.equal(r.states[cb].on, false);
  assert.equal(r.states[cb].tripped, 'short');
  assert.equal(r.states[mb].on, true);
  assert.equal(r.events.length, 1);
  assert.equal(r.events[0].id, cb);
  assert.ok(r.events[0].wires.length > 0, 'ต้องไฮไลต์สายจุดเกิดเหตุ');
});

test('สายเฟสแตะสายนิวทรัลตรง ๆ หลังเมน (ไม่มีลูกย่อย): เมนเบรกเกอร์ทริป', () => {
  const c = circuit();
  const m = c.add('meter'), mb = c.add('main_breaker'), j = c.add('junction');
  c.wire(m, 'L_out', mb, 'L_in'); c.wire(m, 'N_out', mb, 'N_in');
  c.wire(mb, 'L_out', j, 'P1'); c.wire(mb, 'N_out', j, 'P2');
  const r = solve(c);
  assert.equal(r.states[mb].on, false);
  assert.equal(r.events[0].type, 'trip');
});

test('ลัดวงจรก่อนเมน (ไม่มีเบรกเกอร์ป้องกัน): ฟิวส์การไฟฟ้าขาด ไฟดับทั้งบ้าน', () => {
  const c = circuit();
  const m = c.add('meter'), j = c.add('junction');
  c.wire(m, 'L_out', j, 'P1'); c.wire(m, 'N_out', j, 'P2');
  const r = solve(c);
  assert.equal(r.states[m].blown, true);
  assert.equal(r.hasSource, false);
  assert.equal(r.events[0].type, 'blown');
});

test('เปิดเบรกเกอร์กลับขณะยังช็อตอยู่: ทริปซ้ำทันที / แก้จุดช็อตแล้วเปิดได้', () => {
  const { c, cb, lamp } = basicLamp();
  const ld = c.add('load', {}, { fault: 'shortLN' });
  const cu = c.comps.find((x) => x.type === 'consumer_unit').id;
  c.wire(cb, 'L_out', ld, 'L'); c.wire(cu, 'N3', ld, 'N');
  let r = solve(c);
  assert.equal(r.states[cb].on, false);
  // ผู้ใช้ยกเบรกเกอร์ขึ้นโดยยังไม่แก้ → ทริปอีก
  c.comps.find((x) => x.id === cb).state = { on: true, tripped: null };
  r = solve(c);
  assert.equal(r.states[cb].on, false);
  // แก้จุดช็อตแล้วยกขึ้น → ใช้งานได้
  c.comps.find((x) => x.id === ld).state = { fault: null };
  c.comps.find((x) => x.id === cb).state = { on: true, tripped: null };
  r = solve(c);
  assert.equal(r.states[cb].on, true);
  assert.equal(r.comps[lamp].on, true);
  assert.equal(r.comps[ld].on, true);
});

test('ลัดวงจร L-G ที่โครงโลหะ เมื่อบาร์ G ต่อกับ N (TN-C-S): ทริป', () => {
  const { c, cb } = basicLamp();
  const cu = c.comps.find((x) => x.type === 'consumer_unit').id;
  const m = c.comps.find((x) => x.type === 'meter').id;
  c.wire(m, 'N_out', cu, 'G1'); // จุดต่อ N-G ที่ตู้เมน
  const ld = c.add('load', {}, { fault: 'shortLG' });
  c.wire(cb, 'L_out', ld, 'L'); c.wire(cu, 'N3', ld, 'N'); c.wire(cu, 'G2', ld, 'G');
  const r = solve(c);
  assert.equal(r.states[cb].on, false);
});

test('ลัดวงจร L-G แต่ไม่มีสายดินต่อเครื่อง: ไม่ทริปแบบ Magnetic (ช่วง 2 จะเตือนอันตราย)', () => {
  const { c, cb } = basicLamp();
  const cu = c.comps.find((x) => x.type === 'consumer_unit').id;
  const ld = c.add('load', {}, { fault: 'shortLG' });
  c.wire(cb, 'L_out', ld, 'L'); c.wire(cu, 'N3', ld, 'N');
  const r = solve(c);
  assert.equal(r.states[cb].on, true);
  assert.equal(r.comps[ld].on, true);
});

test('สวิตช์ 2 ทาง (วงจรบันได): หลอดติดเมื่อสวิตช์สองตัวอยู่ตำแหน่งเดียวกัน', () => {
  for (const [p1, p2, expect] of [[1, 1, true], [1, 2, false], [2, 1, false], [2, 2, true]]) {
    const c = circuit();
    const m = c.add('meter'), s1 = c.add('switch2', {}, { pos: p1 }), s2 = c.add('switch2', {}, { pos: p2 }), h = c.add('lamp');
    c.wire(m, 'L_out', s1, 'COM');
    c.wire(s1, 'T1', s2, 'T1'); c.wire(s1, 'T2', s2, 'T2');
    c.wire(s2, 'COM', h, 'L'); c.wire(h, 'N', m, 'N_out');
    assert.equal(solve(c).comps[h].on, expect, `S1=${p1} S2=${p2}`);
  }
});

test('สวิตช์ 1 ทาง: ปิด = หลอดดับ / เปิด = หลอดติด', () => {
  for (const on of [false, true]) {
    const c = circuit();
    const m = c.add('meter'), s = c.add('switch1', {}, { on }), h = c.add('lamp');
    c.wire(m, 'L_out', s, 'L_in'); c.wire(s, 'L_out', h, 'L'); c.wire(h, 'N', m, 'N_out');
    assert.equal(solve(c).comps[h].on, on);
  }
});

test('กระแสรวมผ่านเมนเบรกเกอร์ = ผลรวมโหลดทุกวงจร และแอมป์มิเตอร์อ่านค่าได้', () => {
  const c = circuit();
  const m = c.add('meter'), cu = c.add('consumer_unit'), am = c.add('ammeter'), mb = c.add('main_breaker');
  const cb1 = c.add('mcb'), cb2 = c.add('mcb');
  const h1 = c.add('lamp', { watt: 220 }), ld = c.add('load', { W: 1100, PF: 1 });
  c.wire(m, 'L_out', am, 'L_in'); c.wire(am, 'L_out', mb, 'L_in'); c.wire(m, 'N_out', mb, 'N_in');
  c.wire(mb, 'L_out', cb1, 'L_in'); c.wire(cb1, 'L_in', cb2, 'L_in'); // พ่วงไฟ L ระหว่างลูกย่อย
  c.wire(mb, 'N_out', cu, 'N1');
  c.wire(cb1, 'L_out', h1, 'L'); c.wire(cu, 'N2', h1, 'N');
  c.wire(cb2, 'L_out', ld, 'L'); c.wire(cu, 'N3', ld, 'N');
  const r = solve(c);
  assert.ok(Math.abs(r.totalI - 6) < 0.03 * 6);
  assert.ok(Math.abs(r.comps[mb].I - r.totalI) < 1e-6);
  assert.ok(Math.abs(r.comps[am].I - r.totalI) < 1e-6);
  assert.ok(Math.abs(r.comps[cb2].I - 5) < 0.03 * 5);
});

test('ต่อขั้ว L ของโหลดเข้ากับ N กลับข้าง ก็ยังทำงาน (ไฟ AC) และหลอดไม่ติดถ้าขาดสาย N', () => {
  const c = circuit();
  const m = c.add('meter'), h = c.add('lamp'), h2 = c.add('lamp');
  c.wire(m, 'N_out', h, 'L'); c.wire(h, 'N', m, 'L_out');
  c.wire(m, 'L_out', h2, 'L');
  const r = solve(c);
  assert.equal(r.comps[h].on, true);
  assert.equal(r.comps[h2].on, false);
});

test('solver ไม่แก้ไขข้อมูลวงจรต้นฉบับ', () => {
  const { c, cb } = basicLamp();
  const ld = c.add('load', {}, { fault: 'shortLN' });
  c.wire(cb, 'L_out', ld, 'L');
  c.wire(c.comps.find((x) => x.type === 'consumer_unit').id, 'N3', ld, 'N');
  const before = JSON.stringify(c.comps);
  solve(c);
  assert.equal(JSON.stringify(c.comps), before);
});
