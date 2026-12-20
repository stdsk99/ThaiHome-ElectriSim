// storage.js — บันทึกอัตโนมัติใน localStorage และ Export/Import ไฟล์ .json
import { DEFS } from './catalog.js';
import { DOC_VERSION } from './model.js';

const KEY = 'thaihome-electrisim.v1';
let timer = null;

export function autosave(store) {
  clearTimeout(timer);
  timer = setTimeout(() => saveNow(store), 300);
}
export function saveNow(store) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ doc: store.doc, view: store.view, savedAt: new Date().toISOString() }));
    return true;
  } catch { return false; }
}
export function loadSaved() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    return { doc: validateDoc(o.doc), view: o.view };
  } catch { return null; }
}

export function exportJSON(store) {
  const data = JSON.stringify(store.doc, null, 2);
  const blob = new Blob([data], { type: 'application/json' });
  const a = document.createElement('a');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  a.href = URL.createObjectURL(blob);
  a.download = `electrisim-${stamp}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function importJSON(file) {
  return file.text().then((txt) => validateDoc(JSON.parse(txt)));
}

// ตรวจไฟล์ก่อนใช้: ต้องมีรายการอุปกรณ์/สายถูกรูปแบบ และรู้จักชนิดอุปกรณ์ทุกตัว
export function validateDoc(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.comps) || !Array.isArray(d.wires)) throw new Error('ไฟล์ไม่ใช่แบบงานของ ThaiHome ElectriSim');
  if (d.version > DOC_VERSION) throw new Error('ไฟล์นี้มาจากเวอร์ชันใหม่กว่าโปรแกรมนี้');
  const ids = new Set();
  for (const c of d.comps) {
    if (!c || !DEFS[c.type] || typeof c.id !== 'string') throw new Error('พบอุปกรณ์ที่ไม่รู้จักในไฟล์');
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) throw new Error('พิกัดอุปกรณ์ในไฟล์ไม่ถูกต้อง');
    c.props = c.props && typeof c.props === 'object' ? c.props : {};
    c.state = c.state && typeof c.state === 'object' ? c.state : {};
    c.label = String(c.label ?? c.id).slice(0, 16);
    ids.add(c.id);
  }
  d.wires = d.wires.filter((w) => w && w.from && w.to && ids.has(w.from.c) && ids.has(w.to.c));
  for (const w of d.wires) {
    w.pts = Array.isArray(w.pts) ? w.pts.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) : [];
    w.props = { type: 'L', size: 2.5, length: 10, ...(w.props || {}) };
  }
  d.app = 'ThaiHome ElectriSim';
  d.version = DOC_VERSION;
  d.seq = Number.isFinite(d.seq) ? d.seq : d.comps.length + d.wires.length + 1;
  d.name = String(d.name || 'แบบงานนำเข้า');
  d.mode = String(d.mode || 'sandbox');
  // นาฬิกาจำลอง (ไม่บังคับ): ไฟล์เก่าไม่มี = 12:00
  if ('clock' in d && !(Number.isFinite(d.clock) && d.clock >= 0 && d.clock < 1440)) delete d.clock;
  return d;
}
