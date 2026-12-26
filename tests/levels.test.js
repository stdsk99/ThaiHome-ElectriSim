// Unit Test ช่วง 3: ด่าน 1–5 — กระดานเริ่มต้นต้องยังไม่ผ่าน และเฉลยต้องผ่านทุกข้อ — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, emptyDoc } from '../js/model.js';
import { setupMode, checkMode, MODES } from '../js/levels.js';
import { solve, circuitsOf } from '../js/solver.js';

function level(id) {
  const s = new Store(emptyDoc());
  setupMode(s, id);
  const d = s.doc;
  const byLabel = (l) => d.comps.find((c) => c.label === l);
  const ofType = (t) => d.comps.filter((c) => c.type === t);
  const W = (a, ta, b, tb, props = {}) => s.addWire({ c: a.id, t: ta }, { c: b.id, t: tb }, [], { type: 'L', size: 2.5, length: 10, ...props });
  return { s, d, byLabel, ofType, W };
}
const allOK = (res) => res.length > 0 && res.every((x) => x.ok);
const failed = (res) => res.filter((x) => !x.ok).map((x) => x.text);

test('ทุกด่านตั้งกระดานได้ และกระดานเริ่มต้นยังไม่ผ่าน', () => {
  for (const m of MODES.slice(1)) {
    const { d } = level(m.id);
    assert.ok(d.comps.length > 3, m.id);
    assert.equal(allOK(checkMode(d, m.id)), false, m.id + ' ต้องยังไม่ผ่านตอนเริ่ม');
  }
});

test('ด่าน 1 เฉลย: สายเมน 10 mm², N เข้าบาร์, N-G 1 จุดก่อน RCD, บาร์ G ลงหลักดิน → ผ่านทุกข้อ', () => {
  const { d, ofType, W } = level('lv1');
  const m = ofType('meter')[0], mb = ofType('main_breaker')[0], cu = ofType('consumer_unit')[0], rod = ofType('earth_rod')[0];
  W(m, 'L_out', mb, 'L_in', { size: 10 }); W(m, 'N_out', mb, 'N_in', { type: 'N', size: 10 });
  W(mb, 'N_out', cu, 'N1', { type: 'N', size: 10 });
  W(mb, 'N_in', cu, 'G1', { type: 'G', size: 10 });
  W(cu, 'G6', rod, 'E', { type: 'G', size: 10 });
  const res = checkMode(d, 'lv1');
  assert.ok(allOK(res), failed(res).join(' | '));
});

test('ด่าน 1: สายเมน 2.5 mm² ไม่ผ่านข้อ Iz ≥ In และ N-G หลายจุดไม่ผ่าน', () => {
  const { d, ofType, W } = level('lv1');
  const m = ofType('meter')[0], mb = ofType('main_breaker')[0], cu = ofType('consumer_unit')[0], rod = ofType('earth_rod')[0];
  W(m, 'L_out', mb, 'L_in'); W(m, 'N_out', mb, 'N_in', { type: 'N' });
  W(mb, 'N_out', cu, 'N1', { type: 'N' }); W(mb, 'N_in', cu, 'G1', { type: 'G' }); W(cu, 'N3', cu, 'G3', { type: 'G' });
  W(cu, 'G6', rod, 'E', { type: 'G' });
  const bad = failed(checkMode(d, 'lv1'));
  assert.ok(bad.some((t) => t.includes('Iz')));
  assert.ok(bad.some((t) => t.includes('N-G')));
});

test('ด่าน 2 เฉลย: สวิตช์ 1 ทาง + วงจรบันได → ผ่าน · สวิตช์ฝั่ง N → ไม่ผ่าน', () => {
  for (const wrong of [false, true]) {
    const { d, byLabel, ofType, W } = level('lv2');
    const cb = ofType('mcb')[0], cu = ofType('consumer_unit')[0];
    const S1 = byLabel('S1'), H1 = byLabel('H1'), A = byLabel('S2A'), B = byLabel('S2B'), H2 = byLabel('H2');
    const p = { size: 1.5 };
    if (!wrong) {
      W(cb, 'L_out', S1, 'L_in', p); W(S1, 'L_out', H1, 'L', { ...p, type: 'SWG' }); W(cu, 'N3', H1, 'N', { ...p, type: 'N' });
    } else {
      W(cb, 'L_out', H1, 'L', p); W(H1, 'N', S1, 'L_in', { ...p, type: 'SWG' }); W(S1, 'L_out', cu, 'N3', { ...p, type: 'N' });
    }
    W(cb, 'L_out', A, 'COM', p); W(A, 'T1', B, 'T1', { ...p, type: 'SWG' }); W(A, 'T2', B, 'T2', { ...p, type: 'SWB' });
    W(B, 'COM', H2, 'L', { ...p, type: 'SWG' }); W(cu, 'N4', H2, 'N', { ...p, type: 'N' });
    const res = checkMode(d, 'lv2');
    if (!wrong) assert.ok(allOK(res), failed(res).join(' | '));
    else assert.deepEqual(failed(res), ['สวิตช์ตัดสาย L: ปิดสวิตช์แล้วขั้วหลอดไม่มีไฟค้าง']);
  }
});

test('ด่าน 3 เฉลย: เต้ารับผ่าน RCBO + สายดิน → ผ่าน · N ข้าม RCBO → ไม่ผ่าน', () => {
  for (const wrong of [false, true]) {
    const { d, ofType, W } = level('lv3');
    const rb = ofType('rcbo')[0], cu = ofType('consumer_unit')[0];
    const [P1, P2] = ofType('socket');
    W(cu, 'N2', rb, 'N_in', { type: 'N' });
    W(rb, 'L_out', P1, 'L'); W(P1, 'L', P2, 'L');
    if (!wrong) { W(rb, 'N_out', P1, 'N', { type: 'N' }); W(P1, 'N', P2, 'N', { type: 'N' }); }
    else { W(cu, 'N3', P1, 'N', { type: 'N' }); W(cu, 'N4', P2, 'N', { type: 'N' }); }
    W(cu, 'G2', P1, 'G', { type: 'G' }); W(cu, 'G3', P2, 'G', { type: 'G' });
    const res = checkMode(d, 'lv3');
    if (!wrong) assert.ok(allOK(res), failed(res).join(' | '));
    else assert.ok(failed(res).some((t) => t.includes('N กลับผ่าน RCBO')), failed(res).join(' | '));
  }
});

test('ด่าน 4 เฉลย: น้ำอุ่น RCBO 25A + สาย 4 mm² 25 m, แอร์ MCB 16A + 2.5 mm² → ผ่าน', () => {
  const { s, d, ofType, W } = level('lv4');
  const cu = ofType('consumer_unit')[0], [c1] = ofType('mcb'), rb = ofType('rcbo')[0];
  const wh = ofType('load').find((c) => c.props.kind === 'heater'), ac = ofType('load').find((c) => c.props.kind === 'air');
  rb.props.rating = 25;
  W(cu, 'N3', rb, 'N_in', { type: 'N', size: 4, length: 0.5 });
  W(rb, 'L_out', wh, 'L', { size: 4, length: 25 }); W(rb, 'N_out', wh, 'N', { type: 'N', size: 4, length: 25 }); W(cu, 'G2', wh, 'G', { type: 'G', size: 4, length: 25 });
  W(c1, 'L_out', ac, 'L', { length: 15 }); W(cu, 'N4', ac, 'N', { type: 'N', length: 15 }); W(cu, 'G3', ac, 'G', { type: 'G', length: 15 });
  let res = checkMode(d, 'lv4');
  assert.ok(allOK(res), failed(res).join(' | '));
  // สายน้ำอุ่นเล็กไป → ไม่ผ่าน Ib ≤ In ≤ Iz
  for (const w of d.wires.filter((x) => x.to.c === wh.id && x.props.type !== 'G')) w.props.size = 2.5;
  res = checkMode(d, 'lv4');
  assert.ok(failed(res).some((t) => t.includes('วงจรน้ำอุ่น')));
  void s;
});

test('ด่าน 4: Ib คิดจากพิกัดเครื่อง — RCBO 20 A ไม่ผ่านไม่ว่าสายยาวหรือขนาดเท่าใด · 25 A + 4 mm² ผ่าน', () => {
  const build = (rating, size, len) => {
    const { s, d, ofType, W } = level('lv4');
    const cu = ofType('consumer_unit')[0], [c1] = ofType('mcb'), rb = ofType('rcbo')[0];
    const wh = ofType('load').find((c) => c.props.kind === 'heater'), ac = ofType('load').find((c) => c.props.kind === 'air');
    rb.props.rating = rating;
    W(cu, 'N3', rb, 'N_in', { type: 'N', size, length: 0.5 });
    W(rb, 'L_out', wh, 'L', { size, length: len }); W(rb, 'N_out', wh, 'N', { type: 'N', size, length: len }); W(cu, 'G2', wh, 'G', { type: 'G', size, length: len });
    W(c1, 'L_out', ac, 'L', { length: 15 }); W(cu, 'N4', ac, 'N', { type: 'N', length: 15 }); W(cu, 'G3', ac, 'G', { type: 'G', length: 15 });
    return checkMode(d, 'lv4');
  };
  for (const [size, len] of [[2.5, 25], [2.5, 10], [4, 25], [6, 25]]) {
    const res = build(20, size, len);
    const wh = res.find((x) => x.text.includes('วงจรน้ำอุ่น'));
    assert.equal(wh.ok, false, `20 A + ${size} mm² ${len} m ต้องไม่ผ่าน`);
    if (len === 25 && size === 2.5) assert.ok(wh.hint.includes('20.5'), wh.hint);
  }
  assert.ok(allOK(build(25, 4, 25)));
  assert.ok(allOK(build(32, 6, 25)));
  assert.ok(allOK(build(25, 6, 25)));
});

test('ด่าน 5: เริ่มต้น เมนกันดูดตัดเองทันที และมีจุดผิดครบ 5 จุด · ซ่อมครบแล้วผ่านทุกข้อ', () => {
  const { s, d, byLabel, ofType, W } = level('lv5');
  const r0 = solve(d);
  assert.equal(r0.events[0].cause, 'leak');
  assert.equal(ofType('mcb').length, 11);
  const cm = circuitsOf(d);
  assert.equal(Object.values(cm).filter((x) => x.loads.length).length, 11, 'ต้องมี 11 วงจรที่มีโหลด');
  const cu = ofType('consumer_unit')[0];
  // (1) เอาสาย N-G จุดที่ 2 ออก
  s.doc.wires = d.wires.filter((w) => !(w.from.c === cu.id && w.from.t === 'N2'));
  // (2) ย้ายสวิตช์ S2 ไปฝั่ง L
  const C2 = byLabel('C2'), S2 = byLabel('S2'), H2 = byLabel('H2');
  s.doc.wires = s.doc.wires.filter((w) => ![w.from.c, w.to.c].includes(S2.id) && !(w.to.c === H2.id));
  W(C2, 'L_out', S2, 'L_in', { size: 1.5 }); W(S2, 'L_out', H2, 'L', { type: 'SWG', size: 1.5 }); W(cu, 'N4', H2, 'N', { type: 'N', size: 1.5 });
  // (3) ต่อสายดินเต้ารับ P5
  W(cu, 'G6', byLabel('P5'), 'G', { type: 'G' });
  // (4) แอร์ 18000 BTU ใช้ MCB 16A
  byLabel('C7').props.rating = 16;
  // (5) น้ำอุ่น 1: สาย 6 mm² กับ MCB 32A
  const WH10 = byLabel('WH10');
  for (const w of s.doc.wires.filter((x) => x.to.c === WH10.id)) w.props.size = 6;
  const res = checkMode(s.doc, 'lv5');
  assert.ok(allOK(res), failed(res).join(' | '));
  assert.equal(solve(s.doc).events.length, 0);
});
