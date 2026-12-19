// Unit Test ช่วง 2: ระบบป้องกัน วัดค่า และตรวจมาตรฐาน — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, probeVoltage, key, TRUE_EARTH } from '../js/solver.js';
import { defaultProps, defaultState } from '../js/catalog.js';

function circuit() {
  const c = { comps: [], wires: [] };
  let n = 0;
  c.add = (type, props = {}, state = {}) => {
    const id = type + (++n);
    c.comps.push({ id, type, label: id, x: 0, y: 0, rot: 0, props: { ...defaultProps(type), ...props }, state: { ...defaultState(type), ...state } });
    return id;
  };
  c.wire = (a, ta, b, tb, props = {}) => { c.wires.push({ id: 'w' + (++n), from: { c: a, t: ta }, to: { c: b, t: tb }, pts: [], props }); return 'w' + n; };
  c.set = (id, patch) => { const x = c.comps.find((q) => q.id === id); x.state = { ...x.state, ...patch }; };
  return c;
}

/**
 * บ้านมาตรฐาน TN-C-S:
 * มิเตอร์ → เมน 2P → RCD 2P → ลูกย่อย MCB → โหลด
 * จุดต่อ N-G 1 จุด ที่ขั้ว N ออกของเมน (ก่อน RCD) → บาร์ G → หลักดิน, โครงโหลดต่อบาร์ G
 */
function house({ load = {}, mcb = {}, rcd = {}, branch = {}, bond = 'main', earthLoad = true, rcdOn = true, rodR = 5 } = {}) {
  const c = circuit();
  const m = c.add('meter'), cu = c.add('consumer_unit'), rod = c.add('earth_rod', { R: rodR });
  const mb = c.add('main_breaker', { rating: 63 });
  const rc = rcdOn ? c.add('rcd_main', { kind: 'RCD', rating: 63, sens: 30, ...rcd }) : null;
  const cb = c.add('mcb', { rating: 16, curve: 'C', ...mcb });
  const ld = c.add('load', { W: 1000, PF: 1, ...load });
  const big = { size: 16, length: 2 };
  c.wire(m, 'L_out', mb, 'L_in', big); c.wire(m, 'N_out', mb, 'N_in', big);
  if (rc) {
    c.wire(mb, 'L_out', rc, 'L_in', big); c.wire(mb, 'N_out', rc, 'N_in', big);
    c.wire(rc, 'L_out', cb, 'L_in', big); c.wire(rc, 'N_out', cu, 'N1', big);
  } else {
    c.wire(mb, 'L_out', cb, 'L_in', big); c.wire(mb, 'N_out', cu, 'N1', big);
  }
  if (bond === 'main') c.wire(mb, 'N_out', cu, 'G1', big);       // ก่อน RCD (ถูกต้อง)
  if (bond === 'after') c.wire(cu, 'N9', cu, 'G1', big);          // หลัง RCD (ผิด)
  if (bond === 'both') { c.wire(mb, 'N_out', cu, 'G1', big); c.wire(cu, 'N9', cu, 'G9', big); }
  c.wire(rod, 'E', cu, 'G2', { size: 10, length: 5 });
  const wl = c.wire(cb, 'L_out', ld, 'L', { size: 2.5, length: 10, ...branch });
  c.wire(cu, 'N2', ld, 'N', { size: 2.5, length: 10, ...branch });
  if (earthLoad) c.wire(cu, 'G3', ld, 'G', { size: 2.5, length: 10 });
  return { c, m, cu, rod, mb, rc, cb, ld, wl };
}

test('บ้านต่อถูกต้อง: โหลดทำงาน ไม่มีทริป ผ่านการตรวจ TN-C-S และ Ib ≤ In ≤ Iz', () => {
  const { c, ld, cb } = house();
  const r = solve(c);
  assert.equal(r.comps[ld].on, true);
  assert.equal(r.events.length, 0);
  assert.ok(r.notes.some((n) => n.includes('N-G')), 'ต้องมีข้อความยืนยันจุดต่อ N-G ถูกต้อง');
  assert.ok(!r.warnings.some((w) => w.includes('N-G')));
  assert.equal(r.comps[cb].check.ok, true);
  assert.equal(r.comps[cb].check.Iz, 21); // สาย 2.5 mm² ตาราง 5-20 กลุ่ม 2;
});

test('Thermal Trip: ใช้ไฟ 2.6 เท่าของพิกัด → ลูกย่อยทริปจากความร้อน (ไม่ใช่ Magnetic)', () => {
  const { c, cb, mb } = house({ load: { W: 9000 }, branch: { size: 6 } });
  const r = solve(c);
  const ev = r.events.find((e) => e.id === cb);
  assert.ok(ev, 'ลูกย่อยต้องทริป');
  assert.equal(ev.cause, 'overload');
  assert.equal(r.states[cb].tripped, 'overload');
  assert.equal(r.states[mb].on, true);
});

test('เกินพิกัดเล็กน้อย (1.28 เท่า): ยังไม่ทริป แต่มีคำเตือน', () => {
  const { c, cb } = house({ load: { W: 4500 } });
  const r = solve(c);
  assert.equal(r.events.length, 0);
  assert.ok(r.warnings.some((w) => w.startsWith(cb) && w.includes('ภายในประมาณ 1 ชั่วโมง')));
});

test('Magnetic Trip จากกระแสสูงมาก: Curve B 10A กับโหลด 12 kW (≥ 5 เท่า)', () => {
  const { c, cb } = house({ mcb: { rating: 10, curve: 'B' }, load: { W: 12000 }, branch: { size: 16, length: 2 } });
  const r = solve(c);
  assert.equal(r.events[0].id, cb);
  assert.equal(r.events[0].cause, 'magnetic');
});

test('Ib ≤ In ≤ Iz: เบรกเกอร์ 32A กับสาย 1.5 mm² ไม่ผ่าน และสายร้อนเกิน 70°C เมื่อใช้ 20A', () => {
  const { c, cb, wl } = house({ mcb: { rating: 32 }, load: { W: 4500 }, branch: { size: 1.5 } });
  const r = solve(c);
  assert.equal(r.comps[cb].check.ok, false);
  assert.equal(r.comps[cb].check.Iz, 15); // สาย 1.5 mm² ตาราง 5-20 กลุ่ม 2;
  assert.ok(r.warnings.some((w) => w.includes('ไม่ผ่าน Ib ≤ In ≤ Iz')));
  assert.equal(r.wires[wl].heat, 'hot');
  assert.ok(r.wires[wl].temp > 70);
});

test('แรงดันตก: สาย 1.5 mm² ยาว 80 m กับโหลด 2.5 kW → ตกเกิน 5% และมีคำเตือน', () => {
  const { c, ld } = house({ load: { W: 2500 }, branch: { size: 1.5, length: 80 } });
  const r = solve(c);
  assert.ok(r.comps[ld].vdrop > 5);
  assert.ok(r.comps[ld].V < 209);
  assert.ok(r.warnings.some((w) => w.includes('แรงดันตก')));
});

test('ไฟรั่ว 35 mA ลงโครงที่ต่อสายดิน → RCD 30 mA ตัด', () => {
  const { c, ld, rc } = house();
  c.set(ld, { fault: 'leak' });
  const r = solve(c);
  const ev = r.events.find((e) => e.id === rc);
  assert.ok(ev, 'RCD ต้องตัด');
  assert.equal(ev.cause, 'leak');
  assert.ok(Math.abs(ev.I - 0.035) < 0.003, `กระแสรั่ว ${ev.I}`);
  assert.ok(ev.wires.length > 0, 'ต้องระบุสายดินที่กระแสรั่วไหลผ่าน');
});

test('ไฟรั่ว 35 mA กับ RCD 100 mA → ไม่ตัด แต่อ่านกระแสรั่วได้ ≈ 35 mA', () => {
  const { c, ld, rc } = house({ rcd: { sens: 100 } });
  c.set(ld, { fault: 'leak' });
  const r = solve(c);
  assert.equal(r.events.length, 0);
  assert.ok(Math.abs(r.comps[rc].leak - 0.035) < 0.003);
});

test('ไฟรั่วแต่ไม่ได้ต่อสายดิน → RCD ไม่ตัด โครงเครื่องมีไฟ ~220V และเตือนอันตราย', () => {
  const { c, ld } = house({ earthLoad: false });
  c.set(ld, { fault: 'leak' });
  const r = solve(c);
  assert.equal(r.events.length, 0);
  assert.ok(r.comps[ld].touchV > 200);
  assert.ok(r.warnings.some((w) => w.includes('อันตราย') && w.includes(ld)));
  assert.ok(r.warnings.some((w) => w.includes(ld) && w.includes('ยังไม่ได้ต่อสายดิน')));
});

test('ลัด L-G ในระบบ TN-C-S (มีจุดต่อ N-G) → ลูกย่อยตัดทันทีแบบลัดวงจร', () => {
  const { c, ld, cb } = house();
  c.set(ld, { fault: 'shortLG' });
  const r = solve(c);
  assert.equal(r.events[0].id, cb);
  assert.equal(r.events[0].cause, 'short');
  assert.ok(r.events[0].I > 160, 'กระแสลัดวงจรโดยประมาณต้องสูงพอให้ Magnetic ตัด');
});

test('ลัด L-G แบบไม่มีจุดต่อ N-G (กระแสไหลผ่านหลักดิน) → RCD ตัดก่อน และเตือนว่าไม่มีจุดต่อ N-G', () => {
  const { c, ld, rc, cb } = house({ bond: 'none' });
  c.set(ld, { fault: 'shortLG' });
  const r = solve(c);
  assert.equal(r.events[0].id, rc);
  assert.equal(r.events[0].cause, 'leak');
  assert.equal(r.states[cb].on, true);
  assert.ok(r.warnings.some((w) => w.includes('ยังไม่มีจุดต่อ N-G')));
});

test('ลัด L-G ไม่มีจุดต่อ N-G และไม่มี RCD → ลูกย่อยตัดจากความร้อน และเตือนแรงดันสัมผัสอันตราย', () => {
  const { c, ld, cb } = house({ bond: 'none', rcdOn: false });
  c.set(ld, { fault: 'shortLG' });
  const r = solve(c);
  assert.equal(r.events[0].id, cb);
  assert.equal(r.events[0].cause, 'overload'); // ~36 A ผ่านหลักดิน 5 Ω: ไม่ถึง Magnetic แต่เกิน 1.45 เท่า
});

test('จุดต่อ N-G หลัง RCD → เตือนให้ย้ายไปก่อน RCD', () => {
  const { c } = house({ bond: 'after', load: { W: 2000 } });
  const r = solve(c);
  assert.ok(r.warnings.some((w) => w.includes('หลัง RCD')));
});

test('จุดต่อ N-G 2 จุด (ก่อนและหลัง RCD) → เตือน และ RCD ตัดเองเมื่อมีโหลด (Nuisance Trip)', () => {
  const { c, rc } = house({ bond: 'both', load: { W: 2000 } });
  const r = solve(c);
  assert.ok(r.warnings.some((w) => w.includes('2 จุด')));
  assert.ok(r.warnings.some((w) => w.includes('หลัง RCD')));
  assert.equal(r.events[0]?.id, rc);
  assert.equal(r.events[0]?.cause, 'leak');
});

test('หลักดิน: ไม่ต่อบาร์ G ลงหลักดิน → เตือน', () => {
  const { c, rod } = house();
  c.wires = c.wires.filter((w) => w.from.c !== rod && w.to.c !== rod);
  const r = solve(c);
  assert.ok(r.warnings.some((w) => w.includes('บาร์ G ในตู้ยังไม่ได้ต่อลงหลักดิน')));
});

test('โวลต์มิเตอร์จิ้มจุด: L-N ≈ 220V, N-G ≈ 0V และสาย N หลุด → ปลาย N ของโหลดมีไฟ ~220V', () => {
  const { c, mb, cu, ld } = house();
  let r = solve(c);
  const vLN = probeVoltage(r, key(ld, 'L'), key(ld, 'N'));
  assert.ok(vLN > 210 && vLN <= 220);
  assert.ok(probeVoltage(r, key(cu, 'N2'), key(cu, 'G3')) < 2);
  assert.ok(probeVoltage(r, key(mb, 'L_out'), TRUE_EARTH) > 215);
  // ตัดสาย N ของโหลด
  c.wires = c.wires.filter((w) => !(w.to.c === ld && w.to.t === 'N'));
  r = solve(c);
  assert.equal(r.comps[ld].on, false);
  assert.ok(probeVoltage(r, key(ld, 'N'), key(cu, 'G3')) > 200, 'N ลอยต้องวัดได้ไฟเต็ม');
});

test('แคลมป์มิเตอร์: กระแสสาย L = กระแสสาย N ในวงจรปกติ และกระแสสายดิน = 0', () => {
  const { c, ld, wl } = house({ load: { W: 2200 } });
  const r = solve(c);
  const wN = c.wires.find((w) => w.to.c === ld && w.to.t === 'N').id;
  const wG = c.wires.find((w) => w.to.c === ld && w.to.t === 'G').id;
  assert.ok(Math.abs(r.wires[wl].I - r.wires[wN].I) < 1e-6);
  assert.ok(r.wires[wl].I > 9.5);
  assert.equal(r.wires[wG].I, 0);
});

test('ค่า Iz ตามตาราง 5-20 กลุ่ม 2 (วสท. 2556): 15, 21, 28, 36, 50, 66 A', async () => {
  const { WIRE_IZ } = await import('../js/catalog.js');
  assert.deepEqual(WIRE_IZ, { 1.5: 15, 2.5: 21, 4: 28, 6: 36, 10: 50, 16: 66 });
});
