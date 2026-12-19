// Unit Test: บัสบาร์ L แบบเสียบในตู้ — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, busKey, circuitsOf } from '../js/solver.js';
import { defaultProps, defaultState } from '../js/catalog.js';
import { Store, emptyDoc } from '../js/model.js';

function circuit() {
  const c = { comps: [], wires: [] };
  let n = 0;
  c.add = (type, props = {}, extra = {}) => {
    const id = type + (++n);
    c.comps.push({ id, type, label: id, x: 0, y: 0, rot: 0, props: { ...defaultProps(type), ...props }, state: defaultState(type), ...extra });
    return id;
  };
  c.wire = (a, ta, b, tb, props = {}) => { c.wires.push({ id: 'w' + (++n), from: { c: a, t: ta }, to: { c: b, t: tb }, pts: [], props: { type: 'L', size: 2.5, length: 10, ...props } }); return 'w' + n; };
  c.set = (id, patch) => { const x = c.comps.find((q) => q.id === id); x.state = { ...x.state, ...patch }; };
  c.comp = (id) => c.comps.find((q) => q.id === id);
  return c;
}

// ตู้แบบเสียบ: มิเตอร์ → เมน (ช่องเมน) → บัสบาร์ → ลูกย่อยแบบเสียบ → โหลด
// เมน N ออก → บาร์ N (เดินสายเอง), จุดต่อ N-G ที่บาร์ (เมนเป็นเบรกเกอร์ธรรมดา จึงอยู่ก่อน RCD), หลักดิน → บาร์ G
function board({ mainN = 'N1', subMount = 'bus', subSlot = 2, seated = true, mainType = 'main_breaker', busRating = 100, mainRating = 63, sub = 'mcb', subProps = {}, loadW = 1000, nWireType = 'N' } = {}) {
  const c = circuit();
  const m = c.add('meter', { rating: '30(100)A' });
  const cu = c.add('consumer_unit', { slots: 8, busRating });
  const rod = c.add('earth_rod');
  const mb = c.add(mainType, { rating: mainRating }, { parent: cu, slot: 0 });
  const cb = c.add(sub, { mount: subMount, rating: 16, ...subProps }, seated ? { parent: cu, slot: subSlot } : {});
  const ld = c.add('load', { W: loadW, PF: 1 });
  const big = { size: 16, length: 2 };
  c.wire(m, 'L_out', mb, 'L_in', big); c.wire(m, 'N_out', mb, 'N_in', { ...big, type: 'N' });
  if (mainN) c.wire(mb, 'N_out', cu, mainN, { size: 16, length: 0.5, type: nWireType });
  c.wire(cu, 'N9', cu, 'G9', { size: 10, length: 0.3, type: 'G' }); // จุดต่อ N-G ที่ตู้เมน
  c.wire(rod, 'E', cu, 'G2', { size: 10, length: 5, type: 'G' });
  c.wire(cb, 'L_out', ld, 'L');
  c.wire(cu, 'N3', ld, 'N', { type: 'N' });
  c.wire(cu, 'G3', ld, 'G', { type: 'G' });
  return { c, m, cu, mb, cb, ld };
}

test('ลูกย่อยแบบเสียบรับไฟ L จากบัสบาร์ได้ โดยไม่ต้องเดินสาย L', () => {
  const { c, cu, cb, ld } = board();
  const r = solve(c);
  assert.equal(r.comps[ld].on, true);
  assert.equal(r.events.length, 0);
  assert.equal(r.comps[cu].bus.live, true);
  assert.ok(Math.abs(r.comps[cu].bus.I - 1000 / 220) < 0.2, `กระแสบัสบาร์ ${r.comps[cu].bus.I}`);
  assert.ok(r.comps[cb].I > 4);
  assert.ok(r.notes.some((n) => n.includes('บัสบาร์') && n.includes('ถูกต้อง')));
  assert.ok(!r.warnings.some((w) => w.includes('บัสบาร์') || w.includes('บาร์ N')), r.warnings.join('\n'));
  assert.ok(r.voltages[busKey(cu)] > 200);
});

test('วงจรที่จ่ายผ่านบัสบาร์เป็นของลูกย่อย ไม่ใช่ของเมน (Ib ≤ In ≤ Iz และ Load Schedule)', () => {
  const { c, mb, cb, ld } = board();
  const r = solve(c);
  assert.equal(r.comps[cb].check?.ok, true);
  assert.equal(r.comps[mb].check, undefined, 'เมนไม่ต้องตรวจกับสายวงจรย่อย');
  const cs = circuitsOf(c);
  assert.deepEqual(cs[cb].loads, [ld]);
  assert.deepEqual(cs[mb].loads, []);
});

test('ลูกย่อยแบบ 2 ขั้ว (แบบเดิม) ไม่ต่อบัสบาร์อัตโนมัติ ต้องเดินสาย L เข้าเอง', () => {
  const { c, mb, cb, ld } = board({ subMount: 'wired' });
  assert.equal(solve(c).comps[ld].on, false);
  c.wire(mb, 'L_out', cb, 'L_in', { size: 4, length: 0.5 });
  assert.equal(solve(c).comps[ld].on, true);
});

test('ลูกย่อยแบบเสียบที่ยังไม่ได้ติดตั้งในตู้ ไม่มีไฟ และมีคำเตือน', () => {
  const { c, ld } = board({ seated: false });
  const r = solve(c);
  assert.equal(r.comps[ld].on, false);
  assert.ok(r.warnings.some((w) => w.includes('ยังไม่ได้ติดตั้งในตู้')));
});

test('ลูกย่อยแบบเสียบในช่องเมน ไม่ได้รับไฟจากบัสบาร์ และมีคำเตือน', () => {
  const c = circuit();
  const m = c.add('meter'), cu = c.add('consumer_unit');
  const cb = c.add('mcb', { mount: 'bus' }, { parent: cu, slot: 0 });
  const ld = c.add('load');
  c.wire(cb, 'L_out', ld, 'L'); c.wire(m, 'N_out', ld, 'N', { type: 'N' });
  const r = solve(c);
  assert.equal(r.comps[ld].on, false);
  assert.ok(r.warnings.some((w) => w.includes('อยู่ในช่องเมน')));
});

test('บัสบาร์ไม่มีเมนในช่องเมน → เตือนว่าบัสบาร์ยังไม่มีไฟเข้า', () => {
  const c = circuit();
  c.add('meter'); const cu = c.add('consumer_unit');
  c.add('mcb', { mount: 'bus' }, { parent: cu, slot: 3 });
  const r = solve(c);
  assert.ok(r.warnings.some((w) => w.includes('ยังไม่มีไฟเข้า')));
  assert.equal(r.comps[cu].bus.live, false);
});

test('ตรวจสาย N ของเมน: ยังไม่เดิน / ต่อเข้าบาร์ G / ใช้สายผิดสี', () => {
  let r = solve(board({ mainN: null }).c);
  assert.ok(r.warnings.some((w) => w.includes('ยังไม่ได้เดินสาย N ออกของเมน')));
  r = solve(board({ mainN: 'G5' }).c);
  assert.ok(r.warnings.some((w) => w.includes('ต่อ N ออกเข้าบาร์ G ผิด')));
  r = solve(board({ nWireType: 'L' }).c);
  assert.ok(r.warnings.some((w) => w.includes('สายสีฟ้า')));
});

test('บาร์ N ต่อตรงจากมิเตอร์ (ไม่ผ่านเมน) → เตือน', () => {
  const { c, m, cu } = board({ mainN: null });
  c.wire(m, 'N_out', cu, 'N1', { type: 'N' });
  const r = solve(c);
  assert.ok(r.warnings.some((w) => w.includes('ต่อตรงจากมิเตอร์')));
});

test('ลัดวงจรหลังลูกย่อยแบบเสียบ: ลูกย่อยตัด เมนไม่ตัด', () => {
  const { c, mb, cb, ld } = board();
  c.set(ld, { fault: 'shortLN' });
  const r = solve(c);
  assert.equal(r.states[cb].tripped, 'short');
  assert.equal(r.states[mb].on, true);
});

test('RCBO แบบเสียบ: ต้องเดินสาย N จากบาร์ N เอง และตัดไฟรั่วได้', () => {
  const { c, cu, cb, ld } = board({ sub: 'rcbo' });
  let r = solve(c);
  assert.ok(r.warnings.some((w) => w.includes('ยังไม่ได้เดินสาย N จากบาร์ N')));
  // ต่อสาย N: บาร์ N → N เข้า RCBO, N ออก RCBO → โหลด
  c.wires = c.wires.filter((w) => !(w.to.c === ld && w.to.t === 'N'));
  c.wire(cu, 'N4', cb, 'N_in', { type: 'N', length: 0.5 });
  c.wire(cb, 'N_out', ld, 'N', { type: 'N' });
  r = solve(c);
  assert.equal(r.comps[ld].on, true);
  assert.ok(!r.warnings.some((w) => w.includes(cb)), r.warnings.join('\n'));
  c.set(ld, { fault: 'leak' });
  r = solve(c);
  assert.equal(r.states[cb].tripped, 'leak');
});

test('กระแสบัสบาร์เกินพิกัด และพิกัดเมนมากกว่าบัสบาร์ → เตือน', () => {
  const { c, cu } = board({ busRating: 63, mainRating: 100, subProps: { rating: 32 }, loadW: 4500 });
  for (let i = 0; i < 3; i++) {
    const cb = c.add('mcb', { mount: 'bus', rating: 32 }, { parent: cu, slot: 3 + i });
    const ld = c.add('load', { W: 4500, PF: 1 });
    c.wire(cb, 'L_out', ld, 'L', { size: 6 }); c.wire(cu, 'N' + (4 + i), ld, 'N', { type: 'N', size: 6 });
  }
  const r = solve(c, { deferThermal: true });
  assert.ok(r.comps[cu].bus.I > 63, `bus I ${r.comps[cu].bus.I}`);
  assert.ok(r.warnings.some((w) => w.includes('เกินพิกัดบัสบาร์')));
  assert.ok(r.warnings.some((w) => w.includes('มากกว่าพิกัดบัสบาร์')));
});

test('เปลี่ยนลูกย่อยเป็นแบบเสียบ: สายที่ขั้ว L เข้าเดิมถูกตัดออก · ไฟล์เก่าได้ค่าเริ่มต้นแบบ 2 ขั้ว', () => {
  const st = new Store(emptyDoc());
  const mb = st.addComp('main_breaker', 0, 0), cb = st.addComp('mcb', 100, 0);
  st.addWire({ c: mb.id, t: 'L_out' }, { c: cb.id, t: 'L_in' }, [], { type: 'L', size: 4, length: 1 });
  cb.props.mount = 'bus';
  st.pruneWires();
  assert.equal(st.doc.wires.length, 0);
  // ไฟล์รุ่นก่อน: ไม่มี mount / busRating
  const old = new Store(emptyDoc());
  const cu = old.addComp('consumer_unit', 0, 0), k = old.addComp('mcb', 300, 300);
  delete cu.props.busRating; delete k.props.mount;
  old.fillDefaults();
  assert.equal(k.props.mount, 'wired');
  assert.equal(cu.props.busRating, 100);
});
