// Unit Test: ช่องเมนกันดูดในตู้ (มิเตอร์ → เมน → เมนกันดูด → บัสบาร์ → ลูกย่อย) — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve } from '../js/solver.js';
import { DEFS, CU, MOD, cuWidth, cuSlotX, cuZone } from '../js/catalog.js';
import { Store, emptyDoc } from '../js/model.js';

const vis = (c) => DEFS[c.type].terms(c.props).filter((t) => !t.internal).map((t) => t.id);

// ตู้มีช่องเมนกันดูด: เมน (ช่อง 0) → เดินสาย L/N → เมนกันดูด (ช่อง 2) → บัสบาร์ → ลูกย่อยแบบเสียบ (ช่อง 4) → โหลด
// จุดต่อ N-G ที่ขั้ว N เข้าของเมน (ก่อน RCD) · N ออกของเมนกันดูด → บาร์ N
function board({ wireL = true, wireN = true, cross = false, rcdRating = 63, mainRating = 50, withRcd = true } = {}) {
  const st = new Store(emptyDoc());
  const m = st.addComp('meter', 0, 0);
  const cu = st.addComp('consumer_unit', 400, 200, 0, { rcdSlot: 'yes', slots: 8 });
  const rod = st.addComp('earth_rod', 1200, 400);
  const mb = st.addComp('main_breaker', 0, 900, 0, { rating: mainRating });
  st.placeInSlot(mb, cu, 0);
  const rcd = withRcd ? st.addComp('rcd_main', 0, 900, 0, { kind: 'RCD', rating: rcdRating, sens: 30 }) : null;
  if (rcd) st.placeInSlot(rcd, cu, 2);
  const cb = st.addComp('mcb', 0, 900, 0, { mount: 'bus', rating: 16 });
  st.placeInSlot(cb, cu, 4);
  const ld = st.addComp('load', 0, 1300, 0, { W: 1000, PF: 1 });
  const W = (a, ta, b, tb, type = 'L', size = 16) => st.addWire({ c: a.id, t: ta }, { c: b.id, t: tb }, [], { type, size, length: 1 });
  W(m, 'L_out', mb, 'L_in'); W(m, 'N_out', mb, 'N_in', 'N');
  if (rcd) {
    if (wireL) W(mb, 'L_out', rcd, cross ? 'N_in' : 'L_in');
    if (wireN) W(mb, 'N_out', rcd, cross ? 'L_in' : 'N_in', 'N');
    W(rcd, 'N_out', cu, 'N1', 'N');
  } else W(mb, 'N_out', cu, 'N1', 'N');
  W(mb, 'N_in', cu, 'G1', 'G'); // จุดต่อ N-G ก่อน RCD
  W(cu, 'G10', rod, 'E', 'G', 10);
  W(cb, 'L_out', ld, 'L', 'L', 2.5); W(cu, 'N3', ld, 'N', 'N', 2.5); W(cu, 'G3', ld, 'G', 'G', 2.5);
  return { st, cu, mb, rcd, cb, ld };
}

test('ตู้แบบเดิม (ไม่มีช่องเมนกันดูด) ผังช่องเหมือนเดิมทุกอย่าง', () => {
  assert.equal(cuWidth(8), CU.subX0 + 8 * MOD + 60);
  assert.equal(cuWidth(8, { rcdSlot: 'no' }), cuWidth(8));
  assert.equal(cuSlotX(2), CU.subX0);
  assert.equal(cuZone(1), 'main');
  assert.equal(cuZone(2), 'sub');
});

test('เปิดช่องเมนกันดูด: ช่อง 2–3 เป็นช่องเมนกันดูด แถวลูกย่อยเลื่อนขวา ตู้กว้างขึ้น', () => {
  const p = { rcdSlot: 'yes', slots: 8 };
  assert.equal(cuZone(2, p), 'rcd');
  assert.equal(cuZone(3, p), 'rcd');
  assert.equal(cuZone(4, p), 'sub');
  assert.equal(cuSlotX(2, p), CU.subX0);
  assert.equal(cuSlotX(4, p), CU.subX0 + CU.rcdShift);
  assert.equal(cuWidth(8, p), cuWidth(8) + CU.rcdShift);
});

test('เมนในช่องเมนแสดงขั้ว L ออก (ต้องเดินไปเมนกันดูด) · เมนกันดูดในช่องเมนกันดูดซ่อนขั้ว L ออก (ลงบัสบาร์)', () => {
  const { mb, rcd } = board();
  assert.ok(vis(mb).includes('L_out') && vis(mb).includes('N_out'));
  assert.ok(!vis(rcd).includes('L_out') && vis(rcd).includes('N_out'));
});

test('เดินสายถูก: ไฟผ่าน เมน → เมนกันดูด → บัสบาร์ → ลูกย่อย โหลดทำงาน ไม่มีคำเตือนเรื่องช่องเมนกันดูด', () => {
  const { st, cu, mb, rcd, cb, ld } = board();
  const r = solve(st.doc);
  assert.equal(r.comps[ld.id].on, true);
  assert.equal(r.events.length, 0);
  assert.equal(r.comps[cu.id].bus.live, true);
  assert.equal(r.comps[cu.id].bus.main, rcd.id);
  assert.ok(r.notes.some((n) => n.includes(`${mb.label} → ${rcd.label}`) && n.includes('ถูกต้อง')), r.notes.join('\n'));
  assert.ok(!r.warnings.some((w) => w.includes('เมนกันดูด') || w.includes('บัสบาร์') || w.includes('บาร์ N')), r.warnings.join('\n'));
  assert.ok(r.comps[cb.id].check?.ok);
});

test('ไฟรั่วที่โหลดของลูกย่อยใดก็ได้ → เมนกันดูดในช่องเมนกันดูดตัด', () => {
  const { st, rcd, ld } = board();
  st.comp(ld.id).state = { ...ld.state, fault: 'leak' };
  const r = solve(st.doc);
  assert.equal(r.states[rcd.id].tripped, 'leak');
  assert.equal(r.comps[ld.id].on, false);
});

test('ยังไม่ได้เดินสาย L จากเมนไปเมนกันดูด: โหลดไม่มีไฟ และมีคำเตือน', () => {
  const { st, ld } = board({ wireL: false });
  const r = solve(st.doc);
  assert.equal(r.comps[ld.id].on, false);
  assert.ok(r.warnings.some((w) => w.includes('ยังไม่ได้เดินสาย L ออก')), r.warnings.join('\n'));
});

test('ยังไม่ได้เดินสาย N จากเมนไปเมนกันดูด: มีคำเตือน', () => {
  const { st } = board({ wireN: false });
  assert.ok(solve(st.doc).warnings.some((w) => w.includes('ยังไม่ได้เดินสาย N ออก')));
});

test('เดินสาย L/N จากเมนไปเมนกันดูดสลับขั้ว: เตือนว่าสลับ L/N', () => {
  const { st } = board({ cross: true });
  assert.ok(solve(st.doc).warnings.some((w) => w.includes('สลับ L/N')));
});

test('พิกัดเมนกันดูดต่ำกว่าเมน: มีคำเตือน', () => {
  const { st } = board({ rcdRating: 40, mainRating: 50 });
  assert.ok(solve(st.doc).warnings.some((w) => w.includes('ต่ำกว่าเมน')));
  const ok = board({ rcdRating: 63, mainRating: 50 });
  assert.ok(!solve(ok.st.doc).warnings.some((w) => w.includes('ต่ำกว่าเมน')));
});

test('เปิดช่องเมนกันดูดแต่ยังว่าง: บัสบาร์ไม่มีไฟ และเตือน', () => {
  const { st, ld } = board({ withRcd: false });
  const r = solve(st.doc);
  assert.equal(r.comps[ld.id].on, false);
  assert.ok(r.warnings.some((w) => w.includes('ช่องนี้ยังว่าง')));
});

test('วางผิดช่อง: ลูกย่อยหรือเมนเบรกเกอร์ในช่องเมนกันดูด และเมนกันดูดในแถวลูกย่อย มีคำเตือน', () => {
  const st = new Store(emptyDoc());
  const cu = st.addComp('consumer_unit', 400, 200, 0, { rcdSlot: 'yes' });
  const k = st.addComp('mcb', 0, 900); st.placeInSlot(k, cu, 2);
  const r2 = st.addComp('rcd_main', 0, 900); st.placeInSlot(r2, cu, 6);
  const w = st.layoutWarnings();
  assert.ok(w.some((t) => t.includes(k.label) && t.includes('ช่องเมนกันดูด')));
  assert.ok(w.some((t) => t.includes(r2.label) && t.includes('ควรย้ายไปช่องนั้น')));
  const st2 = new Store(emptyDoc());
  const cu2 = st2.addComp('consumer_unit', 400, 200, 0, { rcdSlot: 'yes' });
  const mb = st2.addComp('main_breaker', 0, 900); st2.placeInSlot(mb, cu2, 2);
  assert.ok(st2.layoutWarnings().some((t) => t.includes(mb.label) && t.includes('ช่องเมนกันดูด')));
});

test('ลากเมนกันดูดไปวางบนช่องเมนกันดูด → ติดตั้งในโซน rcd และจ่ายบัสบาร์', () => {
  const st = new Store(emptyDoc());
  const cu = st.addComp('consumer_unit', 400, 200, 0, { rcdSlot: 'yes' });
  const rcd = st.addComp('rcd_main', 0, 900);
  rcd.x = cu.x + cuSlotX(2, cu.props) + MOD; rcd.y = cu.y + CU.yCenter;
  const r = st.seatDin(rcd);
  assert.equal(r.zone, 'rcd');
  assert.equal(rcd.slot, 2);
  assert.equal(rcd.props._bus, true);
});

test('เปิด/ปิดช่องเมนกันดูด: ลูกย่อยอยู่ช่องเดิม · ปิดแล้วเมนกันดูดย้ายไปแถวลูกย่อย และเมนกลับมาจ่ายบัสบาร์', () => {
  const st = new Store(emptyDoc());
  const cu = st.addComp('consumer_unit', 400, 200, 0, { slots: 8 });
  const mb = st.addComp('main_breaker', 0, 900); st.placeInSlot(mb, cu, 0);
  const a = st.addComp('mcb', 0, 900, 0, { mount: 'bus' }); st.placeInSlot(a, cu, 2);
  const b = st.addComp('mcb', 0, 900, 0, { mount: 'bus' }); st.placeInSlot(b, cu, 5);
  const rcd = st.addComp('rcd_main', 0, 900);
  // เปิด
  cu.props.rcdSlot = 'yes'; st.remapRcdSlot(cu, true); st.reflowCabinet(cu);
  assert.equal(a.slot, 4); assert.equal(b.slot, 7);
  assert.equal(cuZone(a.slot, cu.props), 'sub');
  assert.equal(a.x, cu.x + cuSlotX(4, cu.props) + MOD / 2);
  assert.ok(!mb.props._bus, 'เมนไม่จ่ายบัสบาร์เองแล้ว');
  st.placeInSlot(rcd, cu, 2);
  assert.equal(rcd.props._bus, true);
  // ปิด
  cu.props.rcdSlot = 'no'; st.remapRcdSlot(cu, false); st.reflowCabinet(cu);
  assert.equal(a.slot, 2); assert.equal(b.slot, 5);
  assert.equal(mb.props._bus, true);
  assert.equal(cuZone(rcd.slot, cu.props), 'sub');
  assert.ok(!rcd.props._bus);
});

test('เต้ารับบอกว่ามีไฟที่ช่องเสียบ (ใช้วาดรูเรืองแสง) แม้ยังไม่ได้เสียบเครื่อง', () => {
  const { st, cb, cu } = board();
  const so = st.addComp('socket', 0, 1500);
  const W = (a, ta, b, tb, type) => st.addWire({ c: a.id, t: ta }, { c: b.id, t: tb }, [], { type, size: 2.5, length: 5 });
  W(cb, 'L_out', so, 'L', 'L'); W(cu, 'N4', so, 'N', 'N'); W(cu, 'G4', so, 'G', 'G');
  const r = solve(st.doc);
  assert.equal(r.comps[so.id].live, true);
  assert.equal(r.comps[so.id].on, false, 'ยังไม่มีเครื่องเสียบ จึงไม่มีโหลดทำงาน');
  st.comp(cb.id).state.on = false;
  assert.equal(solve(st.doc).comps[so.id].live, false);
});
