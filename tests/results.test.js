// Unit Test: ส่งงาน (ชื่อผู้ส่งในไฟล์) และรวมผลคะแนนของอาจารย์ — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, emptyDoc } from '../js/model.js';
import { setupMode, checkMode, MODES } from '../js/levels.js';
import { validateDoc } from '../js/storage.js';
import { isGradedMode, setStudent, exportFileName, gradeDoc, toCSV, sortResults, duplicateKeys, cleanStudent } from '../js/results.js';

const fileOf = (doc) => JSON.parse(JSON.stringify(doc)); // เหมือนไฟล์ที่นักศึกษาดาวน์โหลด

function lv2Solved() {
  const s = new Store(emptyDoc()); setupMode(s, 'lv2'); const d = s.doc;
  const by = (l) => d.comps.find((c) => c.label === l), cu = d.comps.find((c) => c.type === 'consumer_unit'), cb = d.comps.find((c) => c.type === 'mcb');
  const W = (a, ta, b, tb, p = {}) => s.addWire({ c: a.id, t: ta }, { c: b.id, t: tb }, [], { type: 'L', size: 1.5, length: 10, ...p });
  W(cb, 'L_out', by('S1'), 'L_in'); W(by('S1'), 'L_out', by('H1'), 'L', { type: 'SWG' }); W(cu, 'N3', by('H1'), 'N', { type: 'N' });
  W(cb, 'L_out', by('S2A'), 'COM'); W(by('S2A'), 'T1', by('S2B'), 'T1', { type: 'SWG' }); W(by('S2A'), 'T2', by('S2B'), 'T2', { type: 'SWB' });
  W(by('S2B'), 'COM', by('H2'), 'L', { type: 'SWG' }); W(cu, 'N4', by('H2'), 'N', { type: 'N' });
  return s.doc;
}

test('ถามชื่อเฉพาะด่าน 1–9 · Sandbox และโหมดโซล่าเซลล์ส่งออกแบบเดิม', () => {
  for (const m of MODES) assert.equal(isGradedMode(m.id), m.id !== 'sandbox' && !m.free, m.id);
  assert.equal(isGradedMode('lv99'), false);
  const s = new Store(emptyDoc());
  assert.match(exportFileName(s.doc, new Date(2026, 11, 26, 9, 5)), /^electrisim-20261226-0905\.json$/);
});

test('ชื่อผู้ส่งถูกเก็บในไฟล์ · ชื่อไฟล์ = รหัส-ด่าน-เวลา · อักขระแปลก ๆ ถูกตัด', () => {
  const s = new Store(emptyDoc()); setupMode(s, 'lv4');
  setStudent(s.doc, { name: '  สมชาย   ใจดี ', id: '6601/23 45', group: 'sec 1\n' }, new Date(2026, 11, 26, 14, 30));
  assert.deepEqual(s.doc.student, { name: 'สมชาย ใจดี', id: '6601/23 45', group: 'sec 1' });
  assert.equal(exportFileName(s.doc, new Date(2026, 11, 26, 14, 30)), '6601_23_45-lv4-20261226-1430.json');
  const back = validateDoc(fileOf(s.doc));
  assert.equal(back.student.name, 'สมชาย ใจดี');
  assert.equal(typeof back.exportedAt, 'string');
  assert.equal(cleanStudent({ name: 'x'.repeat(200) }).name.length, 80);
});

test('รวมผล: ตรวจใหม่จากสายในไฟล์ ผลตรงกับปุ่มตรวจคำตอบ และไม่สนใจผลที่แก้ในไฟล์', () => {
  const d = lv2Solved();
  setStudent(d, { name: 'ก', id: '001' });
  const own = checkMode(d, 'lv2');
  const f = fileOf(d);
  f.fakeScore = 100; // ข้อมูลแปลกปลอมในไฟล์ไม่มีผล
  const r = gradeDoc(f, 'a.json');
  assert.equal(r.error, '');
  assert.equal(r.total, own.length);
  assert.equal(r.pass, own.filter((x) => x.ok).length);
  assert.equal(r.pass, r.total, 'เฉลยด่าน 2 ต้องผ่านครบ');
  // ลบสายเส้นหนึ่ง → ผลต้องลดลง
  const g = fileOf(d); g.wires = g.wires.slice(1);
  const r2 = gradeDoc(g, 'b.json');
  assert.ok(r2.pass < r2.total);
  // การตรวจไม่แก้ข้อมูลที่ส่งเข้ามา
  const before = JSON.stringify(f);
  gradeDoc(f, 'a.json');
  assert.equal(JSON.stringify(f), before);
});

test('รวมผล: ไฟล์เก่าไม่มีชื่อ ไฟล์ Sandbox/โซล่า ไฟล์เสีย และด่าน 9', () => {
  const old = fileOf(lv2Solved()); delete old.student;
  const r = gradeDoc(old, 'old.json');
  assert.equal(r.name, ''); assert.equal(r.error, ''); assert.ok(r.total > 0);
  const sb = new Store(emptyDoc()); setupMode(sb, 'sandbox');
  assert.match(gradeDoc(fileOf(sb.doc), 's.json').error, /ไม่ใช่งานด่าน/);
  const so = new Store(emptyDoc()); setupMode(so, 'solar');
  assert.match(gradeDoc(fileOf(so.doc), 'pv.json').error, /ไม่ใช่งานด่าน/);
  assert.ok(gradeDoc({ hello: 1 }, 'x.json').error.length > 0);
  const l9 = new Store(emptyDoc()); setupMode(l9, 'lv9', { seed: 2521, level: 2 });
  l9.doc.lv9.wrong = 3; l9.doc.lv9.hints = 1;
  const r9 = gradeDoc(fileOf(l9.doc), 'l9.json');
  assert.equal(r9.lv9.seed, 2521); assert.equal(r9.lv9.wrong, 3); assert.equal(r9.lv9.hints, 1);
  assert.equal(r9.lv9.faults, 2); assert.ok(r9.pass < r9.total);
});

test('CSV: มี BOM ภาษาไทย คอลัมน์ข้อตรวจ กันสูตร Excel และส่งซ้ำ', () => {
  const a = gradeDoc(fileOf(setS(lv2Solved(), { name: '=SUM(A1)', id: '002', group: 'ก' })), 'a.json');
  const b = gradeDoc(fileOf(setS(lv2Solved(), { name: 'ข, "ค"', id: '002', group: 'ก' })), 'b.json');
  const csv = toCSV(sortResults([a, b, gradeDoc({}, 'bad.json')]));
  assert.ok(csv.startsWith('\uFEFFชื่อ,รหัส'));
  assert.ok(csv.includes("'=SUM(A1)"));
  assert.ok(csv.includes('"ข, ""ค"""'));
  assert.ok(csv.includes('ข้อ 1'));
  assert.equal(csv.trim().split('\r\n').length, 4);
  assert.deepEqual([...duplicateKeys([a, b])], ['002|lv2']);
});

function setS(doc, s) { setStudent(doc, s); return doc; }
