// gridset.js — ตั้งค่ากริดของผู้ใช้ (ขนาดกริด / ดูดติดกริด / แสดงเส้นกริด)
// ใช้กับการเดินสาย และอุปกรณ์ที่วางนอกตู้ · ตู้ Consumer Unit และเบรกเกอร์ในช่องตู้ใช้กริด 20 px เดิมเสมอ
// เก็บในเบราว์เซอร์ (localStorage) แยกจากงานบนกระดาน — ไม่บันทึกลงไฟล์ .json
import { GRID } from './catalog.js';

export const GRID_SIZES = [5, 10, 20, 40];
const KEY = 'thaihome-electrisim.grid';

// ค่าเริ่มต้น = เหมือนโปรแกรมเดิม (กริด 20 ดูดติด แสดงเส้น)
export const gridSet = { size: GRID, snap: true, show: true };

export function loadGrid() {
  try {
    const o = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (o && typeof o === 'object') {
      if (GRID_SIZES.includes(Number(o.size))) gridSet.size = Number(o.size);
      if (typeof o.snap === 'boolean') gridSet.snap = o.snap;
      if (typeof o.show === 'boolean') gridSet.show = o.show;
    }
  } catch { /* ค่าเสีย/เบราว์เซอร์ไม่ให้เก็บ → ใช้ค่าเริ่มต้น */ }
  return gridSet;
}
export function saveGrid() {
  try { localStorage.setItem(KEY, JSON.stringify(gridSet)); } catch { /* เก็บไม่ได้ก็ใช้ต่อได้ */ }
}
