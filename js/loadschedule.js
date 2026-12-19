// loadschedule.js — แท็บ Load Schedule
// ช่วง 1: แสดงรายการโหลดที่ทำงานอยู่บนกระดาน (ข้อมูลสดจากแกนจำลอง)
// ช่วง 3: ตรวจ Ib ≤ In ≤ Iz, % แรงดันตก และตารางออกแบบบ้าน 2 ชั้น 11 วงจร
import { DEFS, LOAD_KINDS } from './catalog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

export function renderLoadSchedule(el, store, sim) {
  const rows = store.doc.comps.filter((c) => DEFS[c.type].loads({ ...c, state: c.state }).length).map((c) => {
    const info = sim?.comps[c.id] || {};
    const name = c.type === 'load' ? (LOAD_KINDS[c.props.kind]?.label || 'โหลด') : DEFS[c.type].name;
    const P = c.type === 'lamp' ? c.props.watt : c.type === 'socket' ? c.props.plugW : c.props.W;
    return `<tr><td>${esc(c.label)}</td><td>${esc(name)}</td><td class="num">${esc(P)}</td><td class="num">${info.on ? info.I.toFixed(2) : '-'}</td><td>${info.on ? 'ทำงาน' : 'ไม่ได้รับไฟ'}</td></tr>`;
  });
  el.innerHTML = `<div class="ls-wrap">
    <h2>Load Schedule</h2>
    <div class="phase-note">ตอนนี้แสดงรายการโหลดจากกระดานแบบสด ส่วนการตรวจ Ib ≤ In ≤ Iz, % แรงดันตก และตารางออกแบบบ้าน 2 ชั้น (11 วงจร) จะเปิดใช้ในช่วง 3</div>
    <table class="ls"><thead><tr><th>ชื่อ</th><th>อุปกรณ์</th><th>W</th><th>กระแส (A)</th><th>สถานะ</th></tr></thead>
    <tbody>${rows.join('') || '<tr><td colspan="5" class="muted">ยังไม่มีโหลดบนกระดาน</td></tr>'}</tbody>
    <tfoot><tr><td colspan="2">รวม (โหลดที่ทำงาน)</td><td class="num">${(sim?.totalP || 0).toFixed(0)}</td><td class="num">${(sim?.totalI || 0).toFixed(2)}</td><td></td></tr></tfoot></table>
  </div>`;
}
