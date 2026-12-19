// levels.js — โหมดฝึกหัด 6 โหมด
// ช่วง 1: เปิดใช้ Sandbox อิสระ (กระดานเปล่า + ตู้ 8 ช่อง)
// ช่วง 3: ด่าน 1–5 พร้อมเงื่อนไขตรวจผ่านจากพฤติกรรมไฟฟ้าจริง (ไม่บังคับตำแหน่งวาง)
import { emptyDoc } from './model.js';

export const MODES = [
  { id: 'sandbox', name: 'Sandbox อิสระ', ready: true },
  { id: 'lv1', name: 'ด่าน 1: สายเมน & TN-C-S + หลักดิน', ready: false },
  { id: 'lv2', name: 'ด่าน 2: วงจรแสงสว่าง (1 ทาง / บันได 2 ทาง)', ready: false },
  { id: 'lv3', name: 'ด่าน 3: เต้ารับมีกราวด์ + RCBO', ready: false },
  { id: 'lv4', name: 'ด่าน 4: โหลดหนัก จับคู่สายกับเบรกเกอร์', ready: false },
  { id: 'lv5', name: 'ด่าน 5: บ้าน 2 ชั้น ตู้ 14 ช่อง (ไล่เช็ก/ซ่อม)', ready: false },
];

// เริ่มแบบงาน Sandbox ใหม่: ตู้ 8 ช่องวางไว้กลางกระดาน
export function newSandbox(store) {
  store.replaceDoc(emptyDoc('Sandbox อิสระ', 'sandbox'));
  store.addComp('consumer_unit', 400, 200, 0, { slots: 8 });
  store.view = { x: 40, y: 20, zoom: 1 };
}
