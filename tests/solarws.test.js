// Unit Test ใบงานโซล่าเซลล์ (โหมด solarws) — รันด้วย:  npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store, emptyDoc } from '../js/model.js';
import { setupMode, checkMode, MODES, isSolarMode } from '../js/levels.js';
import { WS_ROWS, WS_MC, cleanWs, wsNum, emptyWs } from '../js/solarws.js';
import { validateDoc } from '../js/storage.js';
import { isGradedMode, gradeDoc } from '../js/results.js';

const byLabel = (doc, l) => doc.comps.find((c) => c.label === l);
// คำตอบที่ถูก (ค่าจากบ้านเฉลย: ดูเฉลยอาจารย์)
const GOOD = {
  rows: { r1: { gen: '0.90', use: '2.19', dir: 'buy', kw: '1.29' }, r2: { gen: '2.10', use: '2.19', dir: 'buy', kw: '0.09' }, r3: { gen: '2.10', use: '1.01', dir: 'sell', kw: '1.09' }, r4: { gen: '3.00', use: '1.01', dir: 'sell', kw: '1.99' } },
  mc: { q1: 'b', q2: 'c' },
};
// บ้านที่เดินสายครบ (เฉลยของโหมดอิสระ) แต่อยู่ในโหมดใบงาน
function answered(ws = GOOD) {
  const s = new Store(emptyDoc()); setupMode(s, 'solar', { answer: true });
  s.doc.mode = 'solarws'; s.doc.solarWs = JSON.parse(JSON.stringify(ws));
  return s.doc;
}
const res = (doc) => checkMode(doc, 'solarws');
const okOf = (doc) => res(doc).map((x) => x.ok);

test('ใบงานเป็นโหมดใหม่ ตรวจคำตอบได้ ส่วนโหมดอิสระยังไม่มีปุ่มตรวจ', () => {
  const ws = MODES.find((m) => m.id === 'solarws'), free = MODES.find((m) => m.id === 'solar');
  assert.ok(ws && !ws.free && free.free);
  assert.ok(isGradedMode('solarws') && !isGradedMode('solar'));
  assert.ok(isSolarMode('solar') && isSolarMode('solarws') && !isSolarMode('lv9'));
});

test('เริ่มใบงาน: อุปกรณ์ชุดเดียวกับโหมดอิสระ ยังไม่เดินสาย และคำตอบว่าง ตรวจไม่ผ่านทุกข้อ', () => {
  const s = new Store(emptyDoc()); setupMode(s, 'solarws');
  assert.equal(s.doc.wires.length, 0);
  assert.deepEqual(s.doc.solarWs, emptyWs());
  const f = new Store(emptyDoc()); setupMode(f, 'solar');
  assert.deepEqual(s.doc.comps.map((c) => [c.label, c.type, c.x, c.y]), f.doc.comps.map((c) => [c.label, c.type, c.x, c.y]));
  const r = res(s.doc);
  assert.equal(r.length, 13);
  assert.ok(r.every((x) => !x.ok && x.hint));
});

test('เดินสายครบและตอบถูก: ผ่าน 13/13 (พิมพ์ทศนิยม 1 ตำแหน่งหรือใช้จุลภาคก็ได้)', () => {
  assert.ok(okOf(answered()).every(Boolean));
  const ws = JSON.parse(JSON.stringify(GOOD)); ws.rows.r3.gen = '2.1'; ws.rows.r3.use = '1,01'; ws.rows.r4.kw = '2.0 kW';
  assert.ok(okOf(answered(ws)).every(Boolean));
});

test('ตารางบันทึกค่า: คลาดเกิน 0.05 kW หรือทิศมิเตอร์ผิด = ไม่ผ่านแถวนั้น', () => {
  const ws = JSON.parse(JSON.stringify(GOOD));
  ws.rows.r1.gen = '0.96'; ws.rows.r3.dir = 'buy'; ws.rows.r4 = { gen: '', use: '', dir: '', kw: '' };
  const r = res(answered(ws));
  assert.deepEqual(r.slice(7, 11).map((x) => x.ok), [false, true, false, false]);
  assert.match(r[7].hint, /ผลิตจากโซล่า/);
  assert.match(r[9].hint, /ซื้อไฟหรือขายคืน/);
  assert.match(r[10].hint, /ยังไม่ได้กรอก/);
  assert.ok(!r.some((x) => /0\.9|2\.1|1\.0/.test(x.hint)), 'คำใบ้ไม่บอกค่าที่ถูก');
});

test('ข้อเลือกตอบ: ผิดหรือไม่เลือก = ไม่ผ่าน', () => {
  const r = res(answered({ ...GOOD, mc: { q1: 'a', q2: '' } }));
  assert.equal(r[11].ok, false); assert.equal(r[12].ok, false);
  assert.match(r[12].hint, /ยังไม่ได้เลือก/);
});

test('แผงสลับขั้ว: ไม่ผ่านข้อแผง และตารางตรวจไม่ได้', () => {
  const d = answered();
  for (const w of d.wires) { if (w.to.t === 'PVP') w.to.t = 'PVN'; else if (w.to.t === 'PVN') w.to.t = 'PVP'; }
  const r = res(d);
  assert.equal(r[4].ok, false); assert.match(r[4].hint, /สลับขั้ว/);
  assert.equal(r[5].ok, false);
  assert.ok(r.slice(7, 11).every((x) => !x.ok));
});

test('อินเวอร์เตอร์ไปต่อกับลูกย่อยแอร์ C3 แทน C4 = ไม่ผ่านข้ออินเวอร์เตอร์', () => {
  const d = answered(), c3 = byLabel(d, 'C3'), c4 = byLabel(d, 'C4'), inv = byLabel(d, 'INV1');
  const w = d.wires.find((x) => x.from.c === c4.id && x.to.c === inv.id);
  w.from.c = c3.id;
  const r = res(d);
  assert.equal(r[2].ok, false); assert.match(r[2].hint, /C4/);
});

test('สาย L/N ของอินเวอร์เตอร์สลับ = ไม่ผ่าน', () => {
  const d = answered(), inv = byLabel(d, 'INV1');
  for (const w of d.wires) for (const e of [w.from, w.to]) if (e.c === inv.id && (e.t === 'L' || e.t === 'N')) e.t = e.t === 'L' ? 'N' : 'L';
  assert.equal(res(d)[2].ok, false);
});

test('ระบบกันไฟย้อนตั้งเป็นเสีย = ไม่ผ่านข้อไฟการไฟฟ้าดับ (ข้ออื่นยังผ่าน)', () => {
  const d = answered(); byLabel(d, 'INV1').props.anti = 'fail';
  const r = res(d);
  assert.equal(r[6].ok, false); assert.match(r[6].hint, /ระบบกันไฟย้อน/);
  assert.ok(r[5].ok);
});

test('C4 เล็กกว่ากระแสอินเวอร์เตอร์ (10 A) หรือใหญ่กว่าสาย = ไม่ผ่านข้อขนาด C4', () => {
  const d = answered(); byLabel(d, 'C4').props.rating = 10;
  assert.equal(res(d)[3].ok, false);
  const d2 = answered(); byLabel(d2, 'C4').props.rating = 32;
  assert.equal(res(d2)[3].ok, false);
});

test('เปลี่ยนขนาดแอร์ = ไม่ผ่านข้อวงจรในบ้าน', () => {
  const d = answered(); byLabel(d, 'AC1').props.W = 2000;
  assert.equal(res(d)[1].ok, false);
});

test('ทำความสะอาดคำตอบจากไฟล์ และส่งงาน/รวมผลได้', () => {
  const bad = cleanWs({ rows: { r1: { gen: '1.234567890123456', dir: 'hack', kw: 5 } }, mc: { q1: 'z', q2: 'c' } });
  assert.equal(bad.rows.r1.gen.length, 12); assert.equal(bad.rows.r1.dir, ''); assert.equal(bad.rows.r1.kw, '5');
  assert.equal(bad.mc.q1, ''); assert.equal(bad.mc.q2, 'c');
  assert.equal(Object.keys(bad.rows).length, WS_ROWS.length); assert.equal(Object.keys(bad.mc).length, WS_MC.length);
  assert.equal(wsNum('2,10'), 2.1); assert.equal(wsNum('abc'), null); assert.equal(wsNum(''), null);
  const d = answered(); d.student = { name: 'ทดสอบ', id: '6600000009', group: '' };
  const v = validateDoc(JSON.parse(JSON.stringify(d)));
  assert.deepEqual(v.solarWs, GOOD);
  const g = gradeDoc(JSON.parse(JSON.stringify(d)), 'x.json');
  assert.equal(g.error, ''); assert.equal(g.total, 13); assert.equal(g.pass, 13);
});
