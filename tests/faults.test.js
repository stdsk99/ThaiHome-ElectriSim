// Unit Test เครื่องมือใหม่และด่าน 9 (23 ธ.ค. 2569): มัลติมิเตอร์โหมดโอห์ม, สายขาดใน, เซนเซอร์จับความเคลื่อนไหว,
// ด่าน 9 สุ่มจุดเสียจากเลขโจทย์ — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, emptyDoc } from '../js/model.js';
import { setupMode, checkMode, lv9Point, lv9Fix, rng32 } from '../js/levels.js';
import { solve, ohmTest, insulationTest, probeVoltage, key, TRUE_EARTH } from '../js/solver.js';

const level = (id, opts) => { const s = new Store(emptyDoc()); setupMode(s, id, opts); return s; };
const by = (d, l) => d.comps.find((c) => c.label === l);
const allOK = (res) => res.length > 0 && res.every((x) => x.ok);

test('มัลติมิเตอร์ Ω: สายตามความยาว, จุดหลวม, โหลด, ฉนวนเสื่อม, ไม่ต่อ = OL', () => {
  const s = level('lv7'), d = s.doc;
  const cb = d.comps.find((c) => c.type === 'mcb'), cu = d.comps.find((c) => c.type === 'consumer_unit');
  const p1 = by(d, 'P1'), p2 = by(d, 'P2');
  const st = solve(d, { dead: true }).states;
  const r1 = ohmTest(d, st, key(cb.id, 'L_out'), key(p1.id, 'L')).R;
  assert.ok(r1 > 0.05 && r1 < 1, 'สาย L ไป P1: ' + r1);
  const r2 = ohmTest(d, st, key(cb.id, 'L_out'), key(p2.id, 'L')).R;
  assert.ok(Math.abs(r2 - r1 - 1) < 0.2, 'ผ่านจุดหลวมมาก 1 Ω: ' + r2);
  const ins = ohmTest(d, st, key(p1.id, 'L'), key(cu.id, 'G1')).R;
  assert.ok(Math.abs(ins - 50000) < 1000, 'ฉนวนเสื่อมมาก 0.05 MΩ: ' + ins);
  assert.equal(ohmTest(d, st, key(p1.id, 'G'), key(p1.id, 'L')).R > 1e4, true);
  p1.props.plugW = 1000;
  const ld = ohmTest(d, st, key(p1.id, 'L'), key(p1.id, 'N'));
  assert.ok(Math.abs(ld.R - 48.4) < 1 && !ld.viaSupply, 'เครื่อง 1000 W ≈ 48 Ω (MCB สับลง): ' + ld.R);
  cb.state.on = true;
  const sup = ohmTest(d, solve(d, { dead: true }).states, key(p1.id, 'L'), key(p1.id, 'N'));
  assert.ok(sup.R < 1 && sup.viaSupply, 'MCB สับขึ้น: ค่าต่ำผ่านหม้อแปลงของการไฟฟ้า');
  assert.equal(ohmTest(d, st, key(p1.id, 'L'), key(p1.id, 'L')).R, 0);
});

test('สายขาดใน: ไม่มีกระแส วัดโอห์มได้ OL แต่ตรวจแบบ/Load Schedule ยังนับว่าเดินสายไว้', () => {
  const s = level('lv7'), d = s.doc;
  const cb = d.comps.find((c) => c.type === 'mcb'); cb.state.on = true;
  const p1 = by(d, 'P1'); p1.props.plugW = 1000;
  const jb = by(d, 'JB1'); jb.props.loose = 'none';
  const wL = d.wires.find((w) => w.to.c === p1.id && w.to.t === 'L');
  delete wL.props.insul;
  assert.ok(solve(d).comps[p1.id].on, 'ก่อนขาด P1 ทำงาน');
  wL.props.cut = true;
  const r = solve(d);
  assert.equal(r.comps[p1.id].on, false, 'สายขาด: P1 ไม่ทำงาน');
  assert.equal(probeVoltage(r, key(p1.id, 'L'), TRUE_EARTH) > 50, false);
  p1.props.plugW = 0; cb.state.on = false; // ปลดโหลดและสับ MCB ลงก่อนวัด (ไม่งั้นจะวัดอ้อมผ่านโหลดและหม้อแปลง)
  assert.equal(ohmTest(d, solve(d, { dead: true }).states, key(wL.from.c, wL.from.t), key(p1.id, 'L')).R, Infinity);
  p1.props.plugW = 1000; cb.state.on = true;
  assert.ok(!solve(d).warnings.some((w) => w.includes('P1') && w.includes('สายดิน')), 'ไม่เตือนสายดินเพราะเดินสายไว้ครบ');
});

test('เซนเซอร์จับความเคลื่อนไหว: ต่อเมื่อมีคน + มีไฟเลี้ยง (+ ช่วงมืดถ้าตั้งไว้)', () => {
  const s = level('lv8'), d = s.doc;
  const c2 = d.comps.filter((c) => c.type === 'mcb')[1], cu = d.comps.find((c) => c.type === 'consumer_unit'), h1 = by(d, 'H1');
  const ms = s.addComp('motion_sw', 2000, 2000, 0, {});
  const W = (a, ta, b, tb, type) => s.addWire({ c: a.id, t: ta }, { c: b.id, t: tb }, [], { type, size: 1.5, length: 5 });
  W(c2, 'L_out', ms, 'L_in', 'L'); W(cu, 'N4', ms, 'N', 'N'); W(ms, 'L_out', h1, 'L', 'SWG'); W(cu, 'N5', h1, 'N', 'N');
  assert.equal(solve(d).comps[h1.id].on, false, 'ไม่มีคน: ดับ');
  const m = new Set([ms.id]);
  assert.equal(solve(d, { motion: m }).comps[h1.id].on, true, 'มีคน: ติด');
  assert.equal(solve(d, { motion: m, dead: true }).comps[h1.id].on, false, 'หยุดจ่ายไฟ: ดับ');
  ms.props.dark = 'yes';
  d.clock = 12 * 60; assert.equal(solve(d, { motion: m }).comps[h1.id].on, false, 'เฉพาะตอนมืด 12:00: ดับ');
  d.clock = 20 * 60; assert.equal(solve(d, { motion: m }).comps[h1.id].on, true, 'เฉพาะตอนมืด 20:00: ติด');
  d.wires = d.wires.filter((w) => !(w.to.c === ms.id && w.to.t === 'N'));
  const r = solve(d, { motion: m });
  assert.equal(r.comps[h1.id].on, false, 'ไม่ต่อ N: ไม่ทำงาน');
  assert.ok(r.warnings.some((w) => w.startsWith(ms.label + ':')));
});

// ระดับ: null = แบบเดิมสุ่ม 2–3 จุด (โจทย์ที่บันทึกไว้ก่อนมีระดับ) · 1 ง่าย · 2 ปานกลาง · 3 ยาก
const LEVELS = [null, 1, 2, 3];
const SEEN = ['loose', 'cut', 'swapLN', 'swOnN'];
test('ด่าน 9: เลขโจทย์เดียวกันได้โจทย์เดียวกัน · จำนวนจุดเสียตามระดับ ไม่ซ้ำวงจร · ชี้ถูกครบแล้วผ่านทุกข้อ (200 เลข × 4 แบบ)', () => {
  const a = rng32(5), b = rng32(5);
  assert.equal(a(), b());
  assert.equal(JSON.stringify(level('lv9', { seed: 123 }).doc), JSON.stringify(level('lv9', { seed: 123 }).doc));
  const types = new Set();
  for (const lv of LEVELS) for (let seed = 1; seed <= 200; seed++) {
    const s = level('lv9', { seed, level: lv }), L = s.doc.lv9;
    assert.equal(L.seed, seed);
    if (lv === null) { assert.ok(L.faults.length >= 2 && L.faults.length <= 3, 'จำนวนจุดเสีย ' + seed); assert.equal('level' in L, false); }
    else { assert.equal(L.faults.length, lv, `ระดับ ${lv} เลข ${seed}`); assert.equal(L.level, lv); assert.ok(L.faults.some((f) => SEEN.includes(f.type)), 'มีอาการให้เห็นอย่างน้อย 1 จุด'); }
    if (lv === 1) assert.ok(L.faults.every((f) => f.symptom && ['loose', 'cut', 'swOnN'].includes(f.type)), 'ระดับง่ายมีอาการชัด ' + seed);
    assert.equal(new Set(L.faults.map((f) => f.circuit)).size, L.faults.length, 'ไม่ซ้ำวงจร');
    L.faults.forEach((f) => types.add(f.type));
    assert.equal(allOK(checkMode(s.doc, 'lv9')), false, 'เริ่มต้นยังไม่ผ่าน ' + seed);
    // ชี้ผิด: สาย L ของเครื่องที่ไม่เกี่ยว
    for (const f of L.faults) {
      const t = f.accept.wires[0] ? { wire: f.accept.wires[0] } : { comp: f.accept.comps[0] };
      const hit = lv9Point(s.doc, t);
      assert.ok(hit && hit.id === f.id, 'ชี้ได้ ' + seed + ' ' + f.type);
      s.record(); lv9Fix(s, hit);
      assert.equal(lv9Point(s.doc, t), null, 'ชี้ซ้ำไม่นับ');
    }
    const res = checkMode(s.doc, 'lv9');
    assert.ok(allOK(res), seed + ': ' + res.filter((x) => !x.ok).map((x) => x.text).join(' | '));
  }
  assert.equal(types.size, 6, 'ครบ 6 ชนิดจุดเสีย');
});

test('ด่าน 9: จุดเสียแต่ละชนิดหาได้ด้วยเครื่องมือวัด', () => {
  const find = (type) => { for (let seed = 1; seed < 400; seed++) { const s = level('lv9', { seed, level: 3 }); const f = s.doc.lv9.faults.find((x) => x.type === type); if (f) return { s, f }; } };
  const on = (d) => { for (const c of d.comps) if (c.type === 'mcb') c.state.on = true; return solve(d); };
  { // สวิตช์ตัดสาย N: ปิด S1 แล้วขั้ว L ของหลอดยังมีไฟ (ไขควงติด)
    const { s } = find('swOnN'); const d = s.doc; by(d, 'S1').state.on = false;
    assert.ok(probeVoltage(on(d), key(by(d, 'H1').id, 'L'), TRUE_EARTH) > 200);
  }
  { // L-N สลับ: ขั้ว N ของเต้ารับมีไฟ
    const { s, f } = find('swapLN'); const d = s.doc; const p = d.comps.find((c) => c.id === f.accept.comps[0]);
    const r = on(d); assert.ok(probeVoltage(r, key(p.id, 'N'), TRUE_EARTH) > 200 && probeVoltage(r, key(p.id, 'L'), TRUE_EARTH) < 50);
  }
  { // สายดินขาด: วัดเสียงต่อเนื่องจากขา G ไปบาร์ G = OL
    const { s, f } = find('earthOff'); const d = s.doc; const dev = d.comps.find((c) => c.id === f.accept.comps[0]), cu = d.comps.find((c) => c.type === 'consumer_unit');
    assert.equal(ohmTest(d, solve(d, { dead: true }).states, key(dev.id, 'G'), key(cu.id, 'G1')).R, Infinity);
  }
  { // ฉนวนเสื่อม: เครื่องวัดฉนวนต่ำกว่า 1 MΩ
    const { s, f } = find('insul'); const d = s.doc; const w = d.wires.find((x) => x.id === f.accept.wires[0]), cu = d.comps.find((c) => c.type === 'consumer_unit');
    for (const c of d.comps) { if (c.type === 'socket') c.props.plugW = 0; if (c.type === 'load') c.props.W = 0; if (c.type === 'switch1') c.state.on = false; }
    assert.ok(insulationTest(d, solve(d, { dead: true }).states, key(w.from.c, w.from.t), key(cu.id, 'G1')).R < 1e6);
  }
});

test('ด่าน 9 ใบแจ้งซ่อม: อาการตรงกับที่โปรแกรมแสดงจริง และคำใบ้บอกวงจร (200 เลข × 4 แบบ)', async () => {
  const { lv9NextHint, LV9_CIRCUITS } = await import('../js/levels.js');
  for (const lv of LEVELS) for (let seed = 1; seed <= 200; seed++) {
    const d = level('lv9', { seed, level: lv }).doc;
    const by2 = (l) => by(d, l);
    const r = solve(d);
    const syms = d.lv9.faults.map((f) => f.symptom).filter(Boolean);
    assert.equal(r.events.length, 0, 'ไม่มีทริปตอนเริ่ม ' + seed);
    const broken = { H1: 'ไฟ H1 ไม่ติด', P1: 'เต้ารับ P1 ใช้ไม่ได้', P2: 'เต้ารับ P2 ใช้ไม่ได้', WH1: 'เครื่องทำน้ำอุ่น WH1 ไม่ทำงาน', AC1: 'แอร์ AC1 ไม่ทำงาน' };
    for (const [l, t] of Object.entries(broken)) assert.equal(!!r.comps[by2(l).id]?.on, !syms.some((x) => x.startsWith(t)), `${seed} ${l}`);
    assert.equal(!!r.comps[by2('JB1').id]?.joint?.heat, syms.some((x) => x.includes('กลิ่นไหม้')), seed + ' ร้อน');
    for (const f of d.lv9.faults) {
      assert.ok(LV9_CIRCUITS[f.circuit], seed + ' วงจรของ ' + f.type);
      if (f.symptom) assert.ok(!f.symptom.includes(f.text), 'อาการไม่บอกตำแหน่งตรง ๆ');
    }
    assert.equal(lv9NextHint(d)?.id, d.lv9.faults[0].id);
  }
});

test('ด่าน 9 ที่ทำค้างไว้ก่อนมีใบแจ้งซ่อม: เติมอาการและวงจรจากเลขโจทย์เดิม', async () => {
  const { lv9Upgrade } = await import('../js/levels.js');
  for (const [seed, lv] of [[8363, null], [42, null], [7, null], [42, 2], [9, 3]]) {
    const d = level('lv9', { seed, level: lv }).doc, want = JSON.parse(JSON.stringify(d.lv9));
    for (const f of d.lv9.faults) { delete f.symptom; delete f.circuit; }
    delete d.lv9.hints; delete d.lv9.hinted;
    assert.equal(lv9Upgrade(d, Store), true);
    assert.deepEqual(d.lv9, want, 'ได้ข้อมูลเหมือนโจทย์ใหม่ ' + seed);
    assert.equal(lv9Upgrade(d, Store), false, 'เติมแล้วไม่ทำซ้ำ');
  }
  const d = level('lv9', { seed: 5, level: null }).doc; d.lv9.faults[0].text = 'อื่น'; delete d.lv9.faults[0].circuit;
  assert.equal(lv9Upgrade(d, Store), false, 'ข้อมูลไม่ตรงโจทย์เดิม: ไม่เติม');
});

test('ด่าน 9 โหมดสอน: สาย L จาก JB1 ไป P1 ขาด 1 จุด · ไขควงที่ P1 ไม่ติด ที่ JB1 ติด · ชี้สายแล้วผ่าน', async () => {
  const { LV9_PARTS } = await import('../js/levels.js');
  const s = level('lv9', { tutorial: true }), d = s.doc, L = d.lv9;
  assert.equal(L.tutorial, true); assert.equal(L.tutStep, 0); assert.equal(L.level, 1);
  assert.equal(L.faults.length, 1);
  const f = L.faults[0], w = d.wires.find((x) => x.id === f.accept.wires[0]);
  const p1 = by(d, 'P1'), jb = by(d, 'JB1');
  assert.equal(f.type, 'cut'); assert.equal(f.circuit, 'sock'); assert.ok(f.symptom.startsWith('เต้ารับ P1 ใช้ไม่ได้'));
  assert.ok((w.from.c === jb.id && w.from.t === 'L2' && w.to.c === p1.id && w.to.t === 'L'));
  const r = solve(d);
  assert.ok(probeVoltage(r, key(p1.id, 'L'), TRUE_EARTH) < 70, 'ไขควงที่ P1 ไม่ติด');
  assert.ok(probeVoltage(r, key(jb.id, 'L2'), TRUE_EARTH) > 200, 'ไขควงที่ JB1 L2 ติด');
  assert.equal(JSON.stringify(level('lv9', { tutorial: true, seed: 77 }).doc), JSON.stringify(level('lv9', { tutorial: true }).doc), 'โหมดสอนได้โจทย์เดิมเสมอ');
  s.record(); lv9Fix(s, lv9Point(d, { wire: w.id }));
  assert.ok(allOK(checkMode(d, 'lv9')));
  for (const ls of Object.values(LV9_PARTS)) for (const l of ls) assert.ok(by(d, l), l);
});

test('ด่าน 9: ไม่ใส่ระดับ = ระดับง่าย', () => {
  const L = level('lv9', { seed: 31 }).doc.lv9;
  assert.equal(L.level, 1); assert.equal(L.faults.length, 1);
});
