// solarws.js — ใบงานโซล่าเซลล์ (โหมด 'solarws' มีปุ่มตรวจคำตอบ)
// ไฟล์นี้เก็บเฉพาะเนื้อหาใบงาน (ตารางบันทึกค่า ข้อเลือกตอบ) และการอ่าน/ทำความสะอาดคำตอบที่บันทึกใน doc.solarWs
// การตรวจคำตอบอยู่ใน levels.js (CHECKS.solarws) · การคำนวณโซล่าอยู่ใน solar.js (ใช้ร่วมกับโหมดอิสระ ไม่แก้)
// ไม่ใช้ window/document จึงรัน Unit Test ใน Node.js ได้

// ส่วน ค: ตารางบันทึกค่า · ทุกแถวเปิดไฟ H1 (S1 เปิด) และเสียบเครื่อง 1000 W ที่ P1 · แอร์เปิด/ปิดด้วย C3
export const WS_ROWS = [
  { id: 'r1', sun: 30, ac: true },
  { id: 'r2', sun: 70, ac: true },
  { id: 'r3', sun: 70, ac: false },
  { id: 'r4', sun: 100, ac: false },
];
export const WS_TOL_KW = 0.05;       // ค่าที่พิมพ์คลาดจากค่าที่โปรแกรมคำนวณได้ไม่เกินนี้ (kW)
export const WS_DIRS = { buy: 'ซื้อไฟ', sell: 'ขายคืน', none: 'ไม่ซื้อไม่ขาย' };
// ขนาดอุปกรณ์ตามใบงาน (ค่าในเฉลยอาจารย์คิดจากขนาดนี้)
export const WS_SIZES = { H1: 18, AC1: 1200, INV1: 3 };

export const wsRowText = (r) => `แดด ${r.sun}% · ${r.ac ? 'เปิดแอร์ (C3 สับขึ้น)' : 'ปิดแอร์ (C3 สับลง)'}`;

// ส่วน ง: ข้อเลือกตอบ (answer = ตัวเลือกที่ถูก)
export const WS_MC = [
  {
    id: 'q1',
    text: 'เมื่อไฟการไฟฟ้าดับ ทำไมอินเวอร์เตอร์แบบต่อกับระบบการไฟฟ้า (On-grid) ต้องหยุดจ่ายไฟทันที แม้ยังมีแดด',
    choices: {
      a: 'แผงโซล่าเซลล์ผลิตไฟไม่ได้เมื่อไม่มีไฟการไฟฟ้า',
      b: 'กันไฟย้อนไปที่สายของการไฟฟ้า ช่างที่กำลังซ่อมสายจะได้ไม่ถูกไฟดูด',
      c: 'มิเตอร์ 2 ทิศทางจะเสียถ้ายังขายไฟคืน',
      d: 'เพื่อให้แบตเตอรี่ในอินเวอร์เตอร์เก็บไฟไว้ใช้ทีหลัง',
    },
    answer: 'b',
    hint: 'ลองกด "ทำให้ไฟการไฟฟ้าดับ" แล้วอ่านหมายเหตุและคำเตือนที่แผงด้านล่าง',
  },
  {
    id: 'q2',
    text: 'ถ้าระบบกันไฟย้อนของ INV1 เสีย และต้องซ่อมวงจรเต้ารับในบ้าน ก่อนลงมือต้องทำอะไร',
    choices: {
      a: 'สับเมน MB1 ลงอย่างเดียวก็พอ',
      b: 'ปิดสวิตช์ S1 แล้วซ่อมได้เลย',
      c: 'สับเมน MB1 และเบรกเกอร์ของอินเวอร์เตอร์ C4 ลง แล้วใช้ไขควงเช็คไฟว่าไม่มีไฟ',
      d: 'ถอดสายแผงโซล่าเซลล์ออกเส้นเดียวก็พอ ไม่ต้องสับเบรกเกอร์',
    },
    answer: 'c',
    hint: 'ตั้ง "ระบบกันไฟย้อน" ของ INV1 เป็นเสีย กดให้ไฟการไฟฟ้าดับ แล้วลองสับเบรกเกอร์ทีละตัวและใช้ไขควงแตะขั้ว L ของ P1 (ทดลองเสร็จตั้งกลับเป็นปกติ)',
  },
];

export function emptyWs() {
  return { rows: Object.fromEntries(WS_ROWS.map((r) => [r.id, { gen: '', use: '', dir: '', kw: '' }])), mc: Object.fromEntries(WS_MC.map((q) => [q.id, ''])) };
}

// ทำความสะอาดคำตอบที่อ่านจากไฟล์ (ข้อความสั้น ๆ ตัวเลือกที่รู้จักเท่านั้น)
export function cleanWs(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const t = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 12);
  const out = emptyWs();
  for (const r of WS_ROWS) {
    const x = o.rows && typeof o.rows === 'object' && o.rows[r.id] && typeof o.rows[r.id] === 'object' ? o.rows[r.id] : {};
    out.rows[r.id] = { gen: t(x.gen), use: t(x.use), dir: x.dir in WS_DIRS ? x.dir : '', kw: t(x.kw) };
  }
  for (const q of WS_MC) {
    const v = o.mc && typeof o.mc === 'object' ? o.mc[q.id] : '';
    out.mc[q.id] = typeof v === 'string' && v in q.choices ? v : '';
  }
  return out;
}

// ตัวเลขที่นักศึกษาพิมพ์ ("2.1" "2,10" " 0.9 kW") · อ่านไม่ได้ = null
export function wsNum(s) {
  const m = String(s ?? '').replace(',', '.').match(/^\s*(-?\d+(?:\.\d+)?)\s*(kw)?\s*$/i);
  return m ? Number(m[1]) : null;
}
