// Unit Test อุปกรณ์ชุดใหม่ (20 ธ.ค. 2569): สวิตช์ 4 ทาง, กล่องพักสาย, ดิมเมอร์/ตัวปรับรอบ, พัดลมเพดาน,
// สวิตช์แสงแดด/ตั้งเวลา, เครื่องวัดฉนวน และด่าน 6–8 — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, emptyDoc } from '../js/model.js';
import { setupMode, checkMode } from '../js/levels.js';
import { solve, insulationTest, key, TRUE_EARTH } from '../js/solver.js';
import { inWindow, parseHM, fmtHM, docClock, DEFS } from '../js/catalog.js';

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

// ฐานทดสอบ: ด่าน 2 (ระบบเมน + MCB 10A แบบเสียบ) แล้ววางอุปกรณ์เพิ่มเอง
function bench() {
  const L = level('lv2');
  const cb = L.ofType('mcb')[0], cu = L.ofType('consumer_unit')[0];
  return { ...L, cb, cu, add: (type, props = {}) => L.s.addComp(type, 2000, 2000, 0, props) };
}

test('เวลา: แปลง HH:MM และช่วงเปิดข้ามเที่ยงคืน', () => {
  assert.equal(parseHM('18:30'), 1110);
  assert.equal(fmtHM(1110), '18:30');
  assert.equal(inWindow(20 * 60, '18:30', '06:00'), true);
  assert.equal(inWindow(3 * 60, '18:30', '06:00'), true);
  assert.equal(inWindow(12 * 60, '18:30', '06:00'), false);
  assert.equal(inWindow(21 * 60, '18:00', '22:00'), true);
  assert.equal(inWindow(23 * 60, '18:00', '22:00'), false);
  assert.equal(docClock({}), 720, 'ไฟล์เก่าไม่มีนาฬิกา = 12:00');
});

test('สวิตช์ 4 ทาง: ท่าตรง A1–B1 A2–B2 · ท่าไขว้ A1–B2 A2–B1', () => {
  const def = DEFS.switch4;
  assert.deepEqual(def.links({ state: { pos: 'straight' } }), [['A1', 'B1'], ['A2', 'B2']]);
  assert.deepEqual(def.links({ state: { pos: 'cross' } }), [['A1', 'B2'], ['A2', 'B1']]);
});

test('กล่องพักสาย: ขันแน่น = ไม่ร้อน · หลวมมาก 1 Ω = ร้อนอันตราย เบรกเกอร์ไม่ตัด · หลุด = ปลายทางไม่มีไฟ', () => {
  const run = (loose, level) => {
    const { d, s, cb, cu, add, W } = bench();
    cb.props.rating = 16;
    const jb = add('jbox', { loose, looseLevel: level });
    const ld = add('load', { kind: 'general', W: 2200, PF: 1 });
    W(cb, 'L_out', jb, 'L1'); W(jb, 'L2', ld, 'L');
    W(cu, 'N3', jb, 'N1', { type: 'N' }); W(jb, 'N2', ld, 'N', { type: 'N' });
    W(cu, 'G3', jb, 'G1', { type: 'G' }); W(jb, 'G2', ld, 'G', { type: 'G' });
    return { r: solve(d), jb, ld, cb };
  };
  let { r, jb, ld } = run('none', 'heavy');
  assert.equal(r.comps[ld.id].on, true);
  assert.equal(r.comps[jb.id].joint.heat, '');
  ({ r, jb, ld } = run('L2', 'heavy'));
  const j = r.comps[jb.id].joint;
  assert.equal(j.heat, 'hot');
  assert.ok(j.P > 50 && j.I > 9, `P ${j.P} I ${j.I}`);
  assert.ok(!r.events.length, 'เบรกเกอร์ไม่ตัด');
  assert.ok(r.warnings.some((w) => w.includes('หลวม')));
  ({ r, jb, ld } = run('L2', 'slight'));
  assert.ok(['warm', 'hot'].includes(r.comps[jb.id].joint.heat), '0.2 Ω ที่ ~10 A ≈ 20 W');
  ({ r, jb, ld } = run('N2', 'open'));
  assert.equal(r.comps[ld.id].on, false, 'N หลุด เครื่องไม่ทำงาน');
});

test('ดิมเมอร์ 50% = โหลดใช้กำลังและกระแสครึ่งหนึ่ง · 0% = ตัดวงจร · ต่อกับเต้ารับ/ใช้ผิดชนิด = มีคำเตือน', () => {
  const mk = (props, loadType = 'lamp', lprops = { watt: 100 }) => {
    const { d, cb, cu, add, W } = bench();
    const dm = add('dimmer', props), h = add(loadType, lprops);
    W(cb, 'L_out', dm, 'L_in', { size: 1.5 }); W(dm, 'L_out', h, 'L', { type: 'SWG', size: 1.5 }); W(cu, 'N3', h, 'N', { type: 'N', size: 1.5 });
    if (DEFS[loadType].faults) W(cu, 'G3', h, 'G', { type: 'G', size: 1.5 });
    return { r: solve(d), dm, h };
  };
  const full = mk({ kind: 'lamp', pct: 100 }), half = mk({ kind: 'lamp', pct: 50 }), off = mk({ kind: 'lamp', pct: 0 });
  assert.ok(Math.abs(half.r.comps[half.h.id].P / full.r.comps[full.h.id].P - 0.5) < 0.01);
  assert.ok(Math.abs(half.r.comps[half.h.id].I / full.r.comps[full.h.id].I - 0.5) < 0.01);
  assert.equal(off.r.comps[off.h.id].on, false);
  assert.ok(!full.r.warnings.some((w) => w.startsWith(full.dm.label + ':')), 'ดิมเมอร์หลอดไฟกับหลอดไฟ ไม่มีคำเตือน');
  const fanWrong = mk({ kind: 'lamp', pct: 100 }, 'fan', { W: 70, PF: 0.9 });
  assert.ok(fanWrong.r.warnings.some((w) => w.includes('ตัวปรับรอบพัดลม')));
  const fan2 = mk({ kind: 'fan', speed: 2 }, 'fan', { W: 70, PF: 0.9 });
  assert.ok(Math.abs(fan2.r.comps[fan2.h.id].P - 70 * 0.4) < 1, 'ระดับ 2 = 40% ของ 70 W');
  assert.ok(!fan2.r.warnings.some((w) => w.startsWith(fan2.dm.label + ':')));
  const sock = mk({ kind: 'lamp', pct: 100 }, 'socket', { plugW: 500 });
  assert.ok(sock.r.warnings.some((w) => w.includes('เต้ารับ')));
  const heavy = mk({ kind: 'lamp', pct: 100, maxW: 300 }, 'lamp', { watt: 400 });
  assert.ok(heavy.r.warnings.some((w) => w.includes('เกินพิกัด 300 W')));
});

test('สวิตช์แสงแดด/ตั้งเวลา: ทำงานตามนาฬิกา และไม่ต่อ N = ไม่ทำงาน + คำเตือน', () => {
  for (const type of ['photo_sw', 'timer_sw']) {
    for (const withN of [true, false]) {
      const { d, cb, cu, add, W } = bench();
      const ps = add(type), h = add('lamp', { watt: 18 });
      W(cb, 'L_out', ps, 'L_in', { size: 1.5 }); W(ps, 'L_out', h, 'L', { type: 'SWG', size: 1.5 }); W(cu, 'N3', h, 'N', { type: 'N', size: 1.5 });
      if (withN) W(cu, 'N4', ps, 'N', { type: 'N', size: 1.5 });
      d.clock = 20 * 60;
      const night = solve(d);
      d.clock = 12 * 60;
      const day = solve(d);
      assert.equal(night.comps[h.id].on, withN, `${type} N=${withN} กลางคืน`);
      assert.equal(day.comps[h.id].on, false, `${type} กลางวัน`);
      assert.equal(night.warnings.some((w) => w.includes('ยังไม่ได้ต่อขั้ว N')), !withN);
    }
  }
});

test('เครื่องวัดฉนวน: สายดี >200 MΩ · ฉนวนเสื่อม 0.05 MΩ · มีหลอดคร่อมอยู่ ค่าต่ำและบอกว่าเพราะโหลด', () => {
  const { d, cb, cu, add, W } = bench();
  const h = add('lamp', { watt: 18 });
  const wL = W(cb, 'L_out', h, 'L', { size: 1.5 }); W(cu, 'N3', h, 'N', { type: 'N', size: 1.5 });
  cb.state = { on: false, tripped: null };
  const st = solve(d).states;
  const a = key(cb.id, 'L_out'), g = key(cu.id, 'G1');
  // หลอดคร่อม L–N และ N ต่อ G ที่จุด N-G → ค่าต่ำเพราะโหลด
  const withLamp = insulationTest(d, st, a, g);
  assert.ok(withLamp.R < 1e4 && withLamp.viaLoad, `R ${withLamp.R}`);
  h.props.watt = 0; // ปลดโหลด (หลอด 0 W = ไม่มีโหลด)
  assert.equal(insulationTest(d, st, a, g).R, Infinity);
  wL.props.insul = 0.05;
  const bad = insulationTest(d, st, a, g);
  assert.ok(Math.abs(bad.R / 1e6 - 0.05) < 0.001, `R ${bad.R}`);
  assert.equal(insulationTest(d, st, a, TRUE_EARTH).R > 4e4, true);
});

test('ด่าน 6 เฉลย: บันได 3 จุด (2 ทาง + 4 ทาง + 2 ทาง) → ผ่าน · ข้ามสวิตช์ 4 ทาง → ไม่ผ่าน', () => {
  for (const wrong of [false, true]) {
    const { d, byLabel, ofType, W } = level('lv6');
    const cb = ofType('mcb')[0], cu = ofType('consumer_unit')[0];
    const A = byLabel('S2A'), M = byLabel('S4'), B = byLabel('S2B'), H = byLabel('H1');
    const p = { size: 1.5 }, t = { size: 1.5, type: 'SWG' };
    W(cb, 'L_out', A, 'COM', p);
    if (!wrong) { W(A, 'T1', M, 'A1', t); W(A, 'T2', M, 'A2', t); W(M, 'B1', B, 'T1', t); W(M, 'B2', B, 'T2', t); }
    else { W(A, 'T1', B, 'T1', t); W(A, 'T2', B, 'T2', t); }
    W(B, 'COM', H, 'L', t); W(cu, 'N3', H, 'N', { ...p, type: 'N' });
    const res = checkMode(d, 'lv6');
    if (!wrong) assert.ok(allOK(res), failed(res).join(' | '));
    else assert.ok(failed(res).some((x) => x.includes('ทุกครั้ง')));
  }
});

test('ด่าน 7 เฉลย: เปลี่ยนสายที่ฉนวนเสื่อม + ขันจุดต่อหลวม → ผ่าน · เริ่มต้นไม่ผ่าน 2 ข้อนี้', () => {
  const { d, ofType } = level('lv7');
  const bad = failed(checkMode(d, 'lv7'));
  assert.ok(bad.some((x) => x.includes('วัดฉนวน')), bad.join(' | '));
  assert.ok(bad.some((x) => x.includes('ไม่ร้อน')), bad.join(' | '));
  for (const w of d.wires) delete w.props.insul;
  let half = failed(checkMode(d, 'lv7'));
  assert.ok(!half.some((x) => x.includes('วัดฉนวน')) && half.some((x) => x.includes('ไม่ร้อน')));
  ofType('jbox')[0].props.loose = 'none';
  const res = checkMode(d, 'lv7');
  assert.ok(allOK(res), failed(res).join(' | '));
});

test('ด่าน 8 เฉลย: พัดลม + ตัวปรับรอบ + สวิตช์แสงแดด → ผ่าน · ดิมเมอร์ผิดชนิด / ไม่ต่อ N ของ PS1 → ไม่ผ่าน', () => {
  for (const variant of ['ok', 'wrongKind', 'noN']) {
    const { d, ofType, byLabel, W } = level('lv8');
    const [c1, c2] = ofType('mcb'), cu = ofType('consumer_unit')[0];
    const dm = byLabel('DM1'), f = byLabel('F1'), ps = byLabel('PS1'), h = byLabel('H1');
    if (variant !== 'wrongKind') dm.props.kind = 'fan';
    const p = { size: 1.5 };
    W(c1, 'L_out', dm, 'L_in', p); W(dm, 'L_out', f, 'L', { ...p, type: 'SWG' }); W(cu, 'N3', f, 'N', { ...p, type: 'N' }); W(cu, 'G3', f, 'G', { ...p, type: 'G' });
    W(c2, 'L_out', ps, 'L_in', p); W(ps, 'L_out', h, 'L', { ...p, type: 'SWG' }); W(cu, 'N4', h, 'N', { ...p, type: 'N' });
    if (variant !== 'noN') W(cu, 'N5', ps, 'N', { ...p, type: 'N' });
    const res = checkMode(d, 'lv8');
    if (variant === 'ok') assert.ok(allOK(res), failed(res).join(' | '));
    if (variant === 'wrongKind') assert.ok(failed(res).some((x) => x.includes('ถูกชนิด')));
    if (variant === 'noN') assert.ok(failed(res).some((x) => x.includes('20:00')));
  }
});
