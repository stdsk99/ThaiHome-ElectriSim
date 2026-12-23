// ด่าน 9: คำอธิบายผลวัด และลำดับขั้นของโหมดสอน
import test from 'node:test';
import assert from 'node:assert/strict';
import { explainTester, explainVolt, explainOhm, TUT_STEPS, tutAdvance, tutNeed, termRole } from '../js/lv9help.js';

test('แปลผลไขควง: ไม่มีไฟ / ขั้ว L ติด / ขั้ว N ติด (ผิดปกติ) / ขั้ว L ไม่ติด / ขั้ว G ไม่ติด', () => {
  assert.match(explainTester({ powered: false, lit: false, kind: 'L' }), /ยังไม่ได้จ่ายไฟ/);
  assert.match(explainTester({ powered: true, lit: true, kind: 'L' }), /^ติด = จุดนี้มีไฟ/);
  assert.match(explainTester({ powered: true, lit: true, kind: 'N' }), /ผิดปกติ/);
  assert.match(explainTester({ powered: true, lit: false, kind: 'SW' }), /ไฟมาไม่ถึงจุดนี้/);
  assert.match(explainTester({ powered: true, lit: false, kind: 'G' }), /ปกติ/);
  assert.equal(termRole('SW'), 'L'); assert.equal(termRole('N'), 'N'); assert.equal(termRole('G'), 'G');
});

test('แปลผลมัลติมิเตอร์ V และ Ω', () => {
  assert.match(explainVolt({ powered: true, v: 221, va: 221, vb: 0 }), /ไฟเต็ม/);
  assert.match(explainVolt({ powered: true, v: 120 }), /ต่ำกว่าปกติ/);
  assert.match(explainVolt({ powered: true, v: 0.2, va: 220, vb: 220 }), /สายไฟเส้นเดียวกัน/);
  assert.match(explainVolt({ powered: true, v: 0, va: 0, vb: 0 }), /ไฟมาไม่ถึงเครื่อง/);
  assert.match(explainVolt({ powered: true, v: null }), /^OL/);
  assert.match(explainOhm({ live: true }), /วัดโอห์มไม่ได้/);
  assert.match(explainOhm({ R: 0.1 }), /ต่อถึงกันดี/);
  assert.match(explainOhm({ R: Infinity }), /^OL/);
  assert.match(explainOhm({ R: 48 }), /อ้อมผ่าน/);
  assert.match(explainOhm({ R: 2 }), /จุดต่อหลวม/);
  assert.match(explainOhm({ R: 0.1, beepMode: true, beep: true }), /^มีเสียง/);
  assert.match(explainOhm({ R: Infinity, beepMode: true, beep: false }), /^เงียบ = ไม่ต่อถึงกัน/);
  assert.match(explainOhm({ R: 5, viaSupply: true }), /หม้อแปลง/);
});

test('โหมดสอน: เดินหน้าทีละขั้น ข้ามขั้นที่ทำแล้ว ไม่ถอยหลัง และบอกสิ่งที่ต้องทำก่อน', () => {
  const c = { started: false };
  assert.equal(tutAdvance(0, c), 0);
  assert.equal(tutAdvance(0, { started: true }), 1);
  assert.equal(tutAdvance(1, { started: true, hl: 'sock', powered: true, tool: 'tester' }), 4, 'ทำล่วงหน้าได้');
  assert.equal(tutAdvance(5, { started: true }), 5, 'ไม่ถอยกลับ');
  assert.equal(tutAdvance(99, {}), TUT_STEPS.length - 1);
  assert.equal(tutAdvance(7, { found: true }), TUT_STEPS.length - 1);
  assert.match(tutNeed(4, { powered: false, tool: 'tester' }).text, /จ่ายไฟ/);
  assert.match(tutNeed(5, { powered: true, tool: null }).text, /ไขควง/);
  assert.match(tutNeed(7, { pointing: false }).text, /ชี้จุดเสีย/);
  assert.equal(tutNeed(4, { powered: true, tool: 'tester' }), null);
  assert.ok(TUT_STEPS[TUT_STEPS.length - 1].final);
});
