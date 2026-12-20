// ทดสอบการปัดกริด (snapTo) และการวาง/ย้ายอุปกรณ์ตามขนาดกริดที่เลือก
// ค่าเริ่มต้น (กริด 20) ต้องให้ผลเหมือนเดิมทุกจุด · ตู้ Consumer Unit ใช้กริด 20 เสมอ
import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, emptyDoc, snap, snapTo } from '../js/model.js';
import { GRID } from '../js/catalog.js';

test('snapTo: ค่าเริ่มต้นเท่ากับ snap() เดิม (กริด 20)', () => {
  for (const v of [-37, -10, -9.9, 0, 9.9, 10, 11, 29.99, 30, 133.3, 1999]) {
    assert.equal(snapTo(v), Math.round(v / 20) * 20);
    assert.equal(snapTo(v), snap(v));
  }
  assert.equal(GRID, 20);
});

test('snapTo: กริด 5 / 10 / 40 และไม่ดูดติด (ปัดเป็นพิกเซลเต็ม)', () => {
  assert.equal(snapTo(103, 5), 105);
  assert.equal(snapTo(103, 10), 100);
  assert.equal(snapTo(106, 10), 110);
  assert.equal(snapTo(119, 40), 120);
  assert.equal(snapTo(99, 40), 80);
  assert.equal(snapTo(103.4, 1), 103);
  assert.equal(snapTo(103.6, 0), 104);
});

test('addComp/moveComp: ไม่ส่งขนาดกริด = กริด 20 เดิม', () => {
  const st = new Store(emptyDoc());
  const h = st.addComp('lamp', 1013, 1027);
  assert.deepEqual([h.x, h.y], [1020, 1020]);
  st.moveComp(h, 1049, 1071);
  assert.deepEqual([h.x, h.y], [1040, 1080]);
});

test('addComp/moveComp: อุปกรณ์นอกตู้ใช้กริดที่เลือก', () => {
  const st = new Store(emptyDoc());
  const h = st.addComp('lamp', 1013, 1027, 0, {}, 5);
  assert.deepEqual([h.x, h.y], [1015, 1025]);
  st.moveComp(h, 1049, 1071, 10);
  assert.deepEqual([h.x, h.y], [1050, 1070]);
  st.moveComp(h, 1049.4, 1071.6, 1);
  assert.deepEqual([h.x, h.y], [1049, 1072]);
});

test('ตู้ Consumer Unit ใช้กริด 20 เสมอ ไม่ว่าเลือกกริดใด', () => {
  const st = new Store(emptyDoc());
  const cu = st.addComp('consumer_unit', 413, 287, 0, {}, 5);
  assert.deepEqual([cu.x, cu.y], [420, 280]);
  st.moveComp(cu, 455, 333, 1);
  assert.deepEqual([cu.x, cu.y], [460, 340]);
});

test('เบรกเกอร์ลากเข้าช่องตู้: ตำแหน่งตามช่องเดิม ไม่ขึ้นกับกริดที่เลือก', () => {
  const a = new Store(emptyDoc()), b = new Store(emptyDoc());
  const cuA = a.addComp('consumer_unit', 400, 300), cuB = b.addComp('consumer_unit', 400, 300);
  const kA = a.addComp('mcb', cuA.x + 300, cuA.y + 200);
  const kB = b.addComp('mcb', cuB.x + 303, cuB.y + 197, 0, {}, 1);
  assert.ok(kA.parent && kB.parent, 'ทั้งสองตัวเข้าช่องตู้');
  assert.equal(kA.slot, kB.slot);
  assert.deepEqual([kA.x, kA.y], [kB.x, kB.y]);
});
