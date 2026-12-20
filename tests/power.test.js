// Unit Test ปุ่มเริ่ม/หยุดจ่ายไฟ: solve(doc, { dead: true }) = หยุดจ่ายไฟ — รันด้วย:  npm test
// หยุด: ไม่มีแรงดัน ไม่มีกระแส ไม่มีทริป ไม่แก้สถานะอุปกรณ์ แต่ยังตรวจการต่อสาย (ตรวจก่อนจ่ายไฟ)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, insulationTest, key, TRUE_EARTH, probeVoltage } from '../js/solver.js';
import { defaultProps, defaultState } from '../js/catalog.js';
import { Store, emptyDoc } from '../js/model.js';
import { setupMode, MODES } from '../js/levels.js';

function circuit() {
  const c = { comps: [], wires: [] };
  let n = 0;
  c.add = (type, props = {}, state = {}) => {
    const id = type + (++n);
    c.comps.push({ id, type, x: 0, y: 0, rot: 0, props: { ...defaultProps(type), ...props }, state: { ...defaultState(type), ...state } });
    return id;
  };
  c.wire = (a, ta, b, tb, props = {}) => { c.wires.push({ id: 'w' + (++n), from: { c: a, t: ta }, to: { c: b, t: tb }, pts: [], props }); return 'w' + n; };
  return c;
}
function basicLamp() {
  const c = circuit();
  const m = c.add('meter'), cu = c.add('consumer_unit'), mb = c.add('main_breaker');
  const cb = c.add('mcb'), lamp = c.add('lamp', { watt: 100 });
  c.wire(m, 'L_out', mb, 'L_in');
  c.wire(m, 'N_out', mb, 'N_in');
  c.wire(mb, 'L_out', cb, 'L_in');
  c.wire(mb, 'N_out', cu, 'N1');
  const wl = c.wire(cb, 'L_out', lamp, 'L');
  c.wire(cu, 'N2', lamp, 'N');
  return { c, m, cu, mb, cb, lamp, wl };
}
const snapshot = (c) => JSON.stringify(c.comps.map((x) => x.state));

test('หยุดจ่ายไฟ: หลอดดับ ไม่มีกระแส สายไม่มีไฟ มิเตอร์ไม่ขาด', () => {
  const { c, m, lamp, wl } = basicLamp();
  const on = solve(c), off = solve(c, { dead: true });
  assert.equal(on.comps[lamp].on, true);
  assert.equal(off.dead, true);
  assert.equal(off.hasSource, false);
  assert.equal(off.comps[lamp].on, false);
  assert.equal(off.wires[wl].live, false);
  assert.equal(off.wires[wl].I, 0);
  assert.equal(off.totalI, 0);
  assert.equal(off.totalP, 0);
  assert.ok(!off.states[m].blown);
  assert.ok(!off.warnings.some((w) => w.includes('ไฟดับทั้งบ้าน')), 'หยุดจ่ายไฟไม่ใช่ฟิวส์ขาด');
  assert.equal(on.dead, false);
});

test('หยุดจ่ายไฟ: ลัดวงจร L-N ไม่ทริป ไม่มีเหตุการณ์ สถานะอุปกรณ์ไม่เปลี่ยน · กดจ่ายไฟแล้วทริปทันที', () => {
  const { c, cb, cu } = basicLamp();
  const ld = c.add('load', { kind: 'heater', W: 4500, PF: 1 });
  c.wire(cb, 'L_out', ld, 'L'); c.wire(cu, 'N3', ld, 'N');
  c.comps.find((x) => x.id === ld).state.fault = 'shortLN';
  const before = snapshot(c);
  const off = solve(c, { dead: true, deferThermal: true });
  assert.equal(off.events.length, 0);
  assert.equal(snapshot({ comps: c.comps.map((x) => ({ state: off.states[x.id] })) }), before);
  const on = solve(c, { deferThermal: true });
  assert.ok(on.events.some((e) => e.id === cb && e.cause === 'short'));
});

test('หยุดจ่ายไฟ: ไฟรั่ว 35 mA และโหลดเกินพิกัดไม่ทำให้ตัด ไม่มีการสะสมความร้อน', () => {
  const c = circuit();
  const m = c.add('meter'), r = c.add('rcbo', { rating: 16 }), ld = c.add('load', { kind: 'heater', W: 6000, PF: 1 });
  c.wire(m, 'L_out', r, 'L_in'); c.wire(m, 'N_out', r, 'N_in');
  c.wire(r, 'L_out', ld, 'L'); c.wire(r, 'N_out', ld, 'N');
  const rod = c.add('earth_rod'); c.wire(ld, 'G', rod, 'E', { type: 'G' });
  c.comps.find((x) => x.id === ld).state.fault = 'leak';
  const off = solve(c, { dead: true, deferThermal: true });
  assert.equal(off.events.length, 0);
  assert.equal(off.overloads.length, 0);
  const on = solve(c, { deferThermal: true });
  assert.ok(on.events.length > 0, 'จ่ายไฟแล้ว RCBO ตัด');
});

test('หยุดจ่ายไฟ: ยังตรวจการต่อสาย (ไม่มีจุดต่อ N-G / ขาสายดิน / In > Iz) และไม่มีคำเตือนที่ต้องใช้กระแส', () => {
  const c = circuit();
  const m = c.add('meter'), cu = c.add('consumer_unit'), mb = c.add('main_breaker');
  const cb = c.add('mcb', { rating: 32 }), sk = c.add('socket'), rod = c.add('earth_rod');
  c.wire(m, 'L_out', mb, 'L_in'); c.wire(m, 'N_out', mb, 'N_in');
  c.wire(mb, 'L_out', cb, 'L_in'); c.wire(mb, 'N_out', cu, 'N1');
  c.wire(cb, 'L_out', sk, 'L', { size: 1.5 }); c.wire(cu, 'N2', sk, 'N');
  c.wire(cu, 'G1', rod, 'E', { type: 'G' });
  const off = solve(c, { dead: true });
  const has = (t) => off.warnings.some((w) => w.includes(t));
  assert.ok(has('จุดต่อ N-G'), 'ยังไม่มีจุดต่อ N-G');
  assert.ok(has('ยังไม่ได้ต่อสายดิน'), 'เต้ารับไม่มีสายดิน');
  assert.ok(has('ไม่ผ่าน Ib ≤ In ≤ Iz'), 'MCB 32 A กับสาย 1.5 mm²');
  assert.ok(!has('แรงดันตก') && !has('เกิน Iz') && !has('กำลังสะสมความร้อน'));
});

test('หยุดจ่ายไฟ: สวิตช์แสงแดดไม่ต่อ N ยังเตือนจากการเดินสาย', () => {
  const c = circuit();
  const m = c.add('meter'), ps = c.add('photo_sw'), lamp = c.add('lamp');
  c.wire(m, 'L_out', ps, 'L_in'); c.wire(ps, 'L_out', lamp, 'L'); c.wire(m, 'N_out', lamp, 'N');
  const off = solve(c, { dead: true });
  assert.ok(off.warnings.some((w) => w.includes('ต่อสาย L เข้าแล้วแต่ยังไม่ได้ต่อขั้ว N')));
  const on = solve(c);
  assert.ok(on.warnings.some((w) => w.includes('มีไฟเข้าแต่ยังไม่ได้ต่อขั้ว N')), 'จ่ายไฟแล้วข้อความเดิม');
});

test('หยุดจ่ายไฟ: เครื่องวัดฉนวนวัดได้ (ไม่มีไฟ) · โวลต์มิเตอร์ไม่มีแรงดัน', () => {
  const { c, cb, lamp } = basicLamp();
  const off = solve(c, { dead: true });
  const a = key(lamp, 'L');
  assert.ok(!(probeVoltage(off, a, TRUE_EARTH) > 50), 'ไม่มีแรงดันระหว่าง L กับดิน');
  const on = solve(c);
  assert.ok(probeVoltage(on, a, TRUE_EARTH) > 200, 'จ่ายไฟแล้วมีแรงดัน');
  const t = insulationTest(c, off.states, key(cb, 'L_out'), TRUE_EARTH);
  assert.ok(Number.isFinite(t.R) || t.R === Infinity);
});

test('ทุกด่าน: หยุดจ่ายไฟไม่มีเหตุการณ์ ไม่มีสายมีไฟ ไม่แก้สถานะในงาน', () => {
  for (const md of MODES) {
    const s = new Store(emptyDoc());
    setupMode(s, md.id);
    const before = snapshot(s.doc);
    const off = solve(s.doc, { dead: true, deferThermal: true });
    assert.equal(off.events.length, 0, md.id);
    assert.ok(Object.values(off.wires).every((w) => !w.live && w.I === 0), md.id);
    assert.equal(snapshot(s.doc), before, md.id);
  }
});
