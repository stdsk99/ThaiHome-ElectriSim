// Unit Test โหมดโซล่าเซลล์ (ฝั่ง AC) — รันด้วย:  npm test
// อินเวอร์เตอร์ทำงานเฉพาะเมื่อ solve() ได้ opts.solar · ไม่ส่ง opts.solar = คำนวณแบบเดิมทุกอย่าง
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, key } from '../js/solver.js';
import { Store, emptyDoc } from '../js/model.js';
import { setupMode, MODES } from '../js/levels.js';
import { SUN_DEFAULT, PV_RECONNECT_S } from '../js/solar.js';

function house(answer = true) { const s = new Store(emptyDoc()); setupMode(s, 'solar', { answer }); return s.doc; }
const byLabel = (doc, l) => doc.comps.find((c) => c.label === l);
const inv = (doc) => doc.comps.find((c) => c.type === 'inverter');

test('โหมดโซล่าอยู่ในรายการโหมด และกระดานเริ่มต้นวางอุปกรณ์ไว้ ยังไม่เดินสาย', () => {
  assert.ok(MODES.some((m) => m.id === 'solar' && m.free));
  const d = house(false);
  assert.equal(d.wires.length, 0);
  assert.equal(d.sun, SUN_DEFAULT);
  for (const l of ['MB1', 'C1', 'C2', 'C3', 'C4', 'S1', 'H1', 'P1', 'AC1', 'INV1']) assert.ok(byLabel(d, l), l);
  assert.equal(PV_RECONNECT_S, 10);
});

test('เฉลย: ไม่ส่ง opts.solar = อินเวอร์เตอร์ไม่ทำอะไร (แบบเดิม)', () => {
  const d = house();
  const r = solve(d);
  assert.equal(r.pv, undefined);
  assert.equal(r.comps[inv(d).id].pv, undefined);
  assert.ok(r.hasSource && r.comps[byLabel(d, 'H1').id].on);
});

test('มีแดดและเห็นไฟการไฟฟ้า: จ่ายไฟ ใช้ในบ้านก่อน ส่วนเกินขายคืน', () => {
  const d = house();
  const r70 = solve(d, { solar: { sun: 70 } });
  assert.equal(r70.comps[inv(d).id].pv.status, 'grid');
  assert.ok(Math.abs(r70.pv.gen - 2100) < 1);
  assert.ok(r70.pv.buy > 0 && r70.pv.buy < 300, 'แดด 70% ยังซื้อไฟเล็กน้อย');
  byLabel(d, 'C3').state.on = false; // ปิดแอร์
  const rOff = solve(d, { solar: { sun: 70 } });
  assert.ok(rOff.pv.sell > 900 && rOff.pv.buy === 0, 'ปิดแอร์แล้วขายคืน');
  const r0 = solve(d, { solar: { sun: 0 } });
  assert.equal(r0.comps[inv(d).id].pv.status, 'nosun');
  assert.equal(r0.pv.gen, 0);
});

test('รอต่อกลับ: ไม่จ่ายจนกว่าจะหมดเวลา', () => {
  const d = house();
  const r = solve(d, { solar: { sun: 80, wait: new Set([inv(d).id]) } });
  const pv = r.comps[inv(d).id].pv;
  assert.equal(pv.status, 'wait'); assert.ok(pv.sees); assert.equal(r.pv.gen, 0);
});

test('ไฟการไฟฟ้าดับ / ปิดเมน / ปิด C4: กันไฟย้อนปกติ = หยุดจ่ายทันที บ้านไม่มีไฟ', () => {
  const d = house();
  const p1L = key(byLabel(d, 'P1').id, 'L');
  const down = solve(d, { solar: { sun: 100, gridDown: true } });
  assert.equal(down.comps[inv(d).id].pv.status, 'stop');
  assert.ok(!down.hasSource && !(down.voltages[p1L] > 1));
  byLabel(d, 'MB1').state.on = false;
  const off = solve(d, { solar: { sun: 100 } });
  assert.equal(off.comps[inv(d).id].pv.status, 'stop');
  assert.ok(!(off.voltages[p1L] > 1));
});

test('ระบบกันไฟย้อนเสีย: ปิดเมนแล้วบ้านยังมีไฟ ต้องปิด C4 ด้วย · โหลดเกินกำลังผลิต = หยุด', () => {
  const d = house();
  const p1L = key(byLabel(d, 'P1').id, 'L');
  inv(d).props.anti = 'fail';
  byLabel(d, 'MB1').state.on = false;
  const r = solve(d, { solar: { sun: 100 } });
  assert.equal(r.comps[inv(d).id].pv.status, 'island');
  assert.ok(r.voltages[p1L] > 200);
  assert.ok(r.warnings.some((w) => w.includes('กันไฟย้อนเสีย')));
  const low = solve(d, { solar: { sun: 10 } });
  assert.equal(low.comps[inv(d).id].pv.status, 'overload');
  byLabel(d, 'C4').state.on = false;
  const c4 = solve(d, { solar: { sun: 100 } });
  assert.ok(!(c4.voltages[p1L] > 1));
  assert.ok(!c4.warnings.some((w) => w.includes('อันตราย: INV1')));
  // ไฟการไฟฟ้าดับ แต่เมนยังเปิด: ไฟย้อนออกไปสายการไฟฟ้า
  byLabel(d, 'MB1').state.on = true; byLabel(d, 'C4').state.on = true;
  const back = solve(d, { solar: { sun: 100, gridDown: true } });
  assert.ok(back.warnings.some((w) => w.includes('ย้อนออกไปถึงมิเตอร์')));
});

test('อินเวอร์เตอร์ 5 kW กับลูกย่อย 20 A สาย 2.5 mm²: เตือนกระแสเกิน', () => {
  const d = house();
  inv(d).props.kw = 5;
  const r = solve(d, { solar: { sun: 100 } });
  assert.ok(r.warnings.some((w) => w.includes('C4') && w.includes('เท่าของพิกัด')));
  assert.ok(r.overloads.some((o) => o.id === byLabel(d, 'C4').id));
});

test('หยุดจ่ายไฟ (dead): อินเวอร์เตอร์ไม่คำนวณ', () => {
  const d = house();
  const r = solve(d, { dead: true, solar: { sun: 100 } });
  assert.equal(r.pv, undefined);
});
