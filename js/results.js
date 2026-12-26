// results.js — ส่งงานของนักศึกษา (ชื่อ รหัส กลุ่มเรียน ในไฟล์ .json) และรวมผลคะแนนของอาจารย์
// อาจารย์เลือกไฟล์ .json ของทั้งห้อง → ตรวจคำตอบใหม่จากสายในแต่ละไฟล์ (ไม่เชื่อผลที่นักศึกษาเห็น) → ตาราง + CSV
// ไม่มีเซิร์ฟเวอร์: ไฟล์ไม่ออกจากเครื่องของอาจารย์ · กันการลอกไฟล์เพื่อนแล้วเปลี่ยนชื่อไม่ได้
// ไฟล์นี้ไม่ใช้ window/document จึงรัน Unit Test ใน Node.js ได้
import { Store, emptyDoc } from './model.js';
import { validateDoc } from './storage.js';
import { checkMode, modeById, lv9Upgrade, LV9_LEVELS } from './levels.js';

export const STUDENT_MAX = { name: 80, id: 30, group: 30 };
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// โหมดที่มีปุ่มตรวจคำตอบ (ด่าน 1–9) เท่านั้นที่ถามชื่อตอนส่งออก · Sandbox และโหมดอิสระส่งออกแบบเดิม
export function isGradedMode(id) {
  const m = modeById(id);
  return m.id === id && m.id !== 'sandbox' && !m.free;
}

export function cleanStudent(s) {
  const o = s && typeof s === 'object' ? s : {};
  return { name: clean(o.name, STUDENT_MAX.name), id: clean(o.id, STUDENT_MAX.id), group: clean(o.group, STUDENT_MAX.group) };
}

// ใส่ชื่อผู้ส่งลงในแบบงาน (doc.student) และเวลาที่ส่งออก (doc.exportedAt ตามนาฬิกาเครื่องนักศึกษา)
export function setStudent(doc, s, now = new Date()) {
  doc.student = cleanStudent(s);
  doc.exportedAt = now.toISOString();
  return doc.student;
}

const stampOf = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
const safePart = (v) => String(v || '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

// ชื่อไฟล์: รหัส-ด่าน-เวลา.json (ไม่มีรหัส = electrisim-ด่าน-เวลา.json · Sandbox = electrisim-เวลา.json แบบเดิม)
export function exportFileName(doc, now = new Date()) {
  const st = stampOf(now);
  if (!isGradedMode(doc.mode)) return `electrisim-${st}.json`;
  const who = safePart(doc.student?.id) || 'electrisim';
  return `${who}-${doc.mode}-${st}.json`;
}

// ตรวจไฟล์ 1 ไฟล์ (ข้อมูลที่อ่านจาก JSON แล้ว) · ไม่แตะกระดานที่เปิดอยู่
export function gradeDoc(raw, fileName = '') {
  const base = { file: fileName, name: '', id: '', group: '', mode: '', modeName: '', items: [], pass: 0, total: 0, exportedAt: '', error: '', lv9: null };
  let doc;
  try { doc = validateDoc(JSON.parse(JSON.stringify(raw))); } catch (e) { return { ...base, error: e.message || 'อ่านไฟล์ไม่ได้' }; }
  const st = cleanStudent(doc.student);
  const m = modeById(doc.mode);
  const out = { ...base, ...st, mode: doc.mode, modeName: m.id === doc.mode ? m.name : doc.mode, exportedAt: typeof doc.exportedAt === 'string' ? doc.exportedAt.slice(0, 40) : '' };
  if (!isGradedMode(doc.mode)) return { ...out, error: m.id === 'sandbox' || m.free ? 'ไฟล์นี้ไม่ใช่งานด่าน (ไม่มีการตรวจคำตอบ)' : 'ไม่รู้จักด่านในไฟล์นี้' };
  try {
    // ทำแบบเดียวกับตอนนำเข้าไฟล์ในโปรแกรม: เติมค่าเริ่มต้น จัดตู้ ตัดสายที่ขั้วหาย
    const s = new Store(emptyDoc());
    s.replaceDoc(doc);
    s.fillDefaults();
    lv9Upgrade(s.doc, Store);
    for (const cu of s.doc.comps.filter((c) => c.type === 'consumer_unit')) s.reflowCabinet(cu);
    s.pruneWires();
    const items = checkMode(s.doc, s.doc.mode).map((x) => ({ text: x.text, ok: !!x.ok }));
    const L = s.doc.lv9;
    const lv9 = doc.mode === 'lv9' && L ? {
      seed: L.seed, level: LV9_LEVELS[L.level] || (L.tutorial ? 'โหมดสอน' : 'แบบเดิม'),
      found: (L.found || []).length, faults: (L.faults || []).length, wrong: Number(L.wrong) || 0, hints: Number(L.hints) || 0, tutorial: !!L.tutorial,
    } : null;
    return { ...out, items, pass: items.filter((x) => x.ok).length, total: items.length, lv9 };
  } catch (e) {
    return { ...out, error: 'ตรวจไม่ได้: ' + (e.message || e) };
  }
}

// เรียงตามกลุ่ม รหัส ด่าน
export function sortResults(rows) {
  const k = (r) => [r.error ? 1 : 0, r.group, r.id, r.mode, r.file];
  return [...rows].sort((a, b) => { const x = k(a), y = k(b); for (let i = 0; i < x.length; i++) { if (x[i] < y[i]) return -1; if (x[i] > y[i]) return 1; } return 0; });
}

// รหัสเดียวกัน ด่านเดียวกัน มีหลายไฟล์ (เช่น ส่งซ้ำ) → บอกอาจารย์
export function duplicateKeys(rows) {
  const seen = new Map();
  for (const r of rows) { if (r.error || !r.id) continue; const k = r.id + '|' + r.mode; seen.set(k, (seen.get(k) || 0) + 1); }
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
}

const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // กัน Excel อ่านเป็นสูตร
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// CSV 1 แถวต่อ 1 ไฟล์ · คอลัมน์ข้อตรวจ: ข้อ 1 … ข้อ n (✓/✗) · ใส่ BOM ให้ Excel อ่านภาษาไทยได้
export function toCSV(rows) {
  const n = Math.max(0, ...rows.map((r) => r.items.length));
  const head = ['ชื่อ', 'รหัส', 'กลุ่มเรียน', 'ด่าน', 'ผ่าน (ข้อ)', 'ทั้งหมด (ข้อ)', 'ผ่านครบ', 'ด่าน 9: เลขโจทย์', 'ด่าน 9: ระดับ', 'ด่าน 9: เจอจุดเสีย', 'ด่าน 9: ชี้ผิด (ครั้ง)', 'ด่าน 9: ขอคำใบ้ (ครั้ง)', 'เวลาส่งออก (นาฬิกาเครื่องนักศึกษา)', 'ไฟล์', 'หมายเหตุ'];
  for (let i = 1; i <= n; i++) head.push('ข้อ ' + i);
  const lines = [head.map(csvCell).join(',')];
  for (const r of rows) {
    const l9 = r.lv9;
    const row = [r.name, r.id, r.group, r.modeName, r.error ? '' : r.pass, r.error ? '' : r.total, r.error ? '' : (r.total && r.pass === r.total ? 'ใช่' : 'ไม่'),
      l9 ? l9.seed : '', l9 ? l9.level : '', l9 ? `${l9.found}/${l9.faults}` : '', l9 ? l9.wrong : '', l9 ? l9.hints : '', r.exportedAt, r.file, r.error];
    for (let i = 0; i < n; i++) row.push(r.items[i] ? (r.items[i].ok ? '✓' : '✗') : '');
    lines.push(row.map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}
