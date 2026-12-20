// loadschedule.js — แท็บ Load Schedule 2 มุมมอง
// 1) Auto Load Schedule: ดึงข้อมูลสดจากกระดาน CAD (แบ่งตามอุปกรณ์ป้องกันแต่ละวงจร) ตรวจ Ib ≤ In ≤ Iz และ % แรงดันตก
// 2) ตารางออกแบบบ้าน 2 ชั้น 11 วงจร: คำนวณจากข้อมูลโหลดที่กำหนด (ไม่ขึ้นกับกระดาน)
import { DEFS, LOAD_KINDS, WIRE_IZ, RHO_CU, V_NOMINAL, CU } from './catalog.js';
import { circuitsOf } from './solver.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const f = (v, d = 2) => (Number.isFinite(v) ? v.toFixed(d) : '-');
let view = 'auto';

// กำลังติดตั้ง (W) ของโหลดหนึ่งตัว
function ratedW(c) {
  if (c.type === 'lamp') return Number(c.props.watt) || 0;
  if (c.type === 'socket') return Number(c.props.plugW) || 0;
  if (c.type === 'load' || c.type === 'fan') return Number(c.props.W) || 0;
  return 0;
}
function loadName(c) {
  if (c.type === 'load') return LOAD_KINDS[c.props.kind]?.label || 'โหลด';
  return c.type === 'lamp' ? 'หลอดไฟ' : c.type === 'socket' ? 'เต้ารับ' : c.type === 'fan' ? 'พัดลมเพดาน' : DEFS[c.type].name;
}

export function renderLoadSchedule(el, store, sim) {
  const tabs = `<div class="ls-tabs">
      <button class="tb ${view === 'auto' ? 'active' : ''}" data-v="auto">Auto Load Schedule (จากกระดาน)</button>
      <button class="tb ${view === 'design' ? 'active' : ''}" data-v="design">ตารางออกแบบบ้าน 2 ชั้น (11 วงจร)</button></div>`;
  el.innerHTML = `<div class="ls-wrap"><h2>Load Schedule</h2>${tabs}${view === 'auto' ? autoView(store, sim) : designView()}</div>`;
  el.querySelectorAll('.ls-tabs .tb').forEach((b) => b.addEventListener('click', () => { view = b.dataset.v; renderLoadSchedule(el, store, sim); }));
}

// ---------- 1) Auto Load Schedule ----------
function autoView(store, sim) {
  const doc = store.doc;
  const cm = circuitsOf(doc);
  const comp = (id) => doc.comps.find((c) => c.id === id);
  const devs = Object.keys(cm).map(comp).filter((d) => d && cm[d.id].loads.length)
    .sort((a, b) => (a.parent ? a.slot : 99) - (b.parent ? b.slot : 99) || String(a.label).localeCompare(String(b.label)));
  const assigned = new Set(devs.flatMap((d) => cm[d.id].loads));
  const loadComps = doc.comps.filter((c) => ['lamp', 'socket', 'load', 'fan'].includes(c.type));
  let totalW = 0;
  const rows = devs.map((d) => {
    const info = sim?.comps[d.id] || {};
    const ck = info.check;
    const ls = cm[d.id].loads.map(comp);
    const W = ls.reduce((s, c) => s + ratedW(c), 0); totalW += W;
    const vd = Math.max(0, ...ls.map((c) => (sim?.comps[c.id]?.on ? sim.comps[c.id].vdrop : 0)));
    const sizes = (ck?.wires || []).map((id) => Number(store.wire(id)?.props.size)).filter(Number.isFinite);
    const size = sizes.length ? Math.min(...sizes) : null;
    const p = DEFS[d.type].protect({ ...d, state: d.state });
    const prot = `${DEFS[d.type].name.replace(/ \(.*\)/, '')} ${d.props.rating ? d.props.rating + 'A' : ''}${d.props.curve ? ' ' + d.props.curve : ''}${p.rcd ? ' ' + d.props.sens + 'mA' : ''}`;
    const st = d.state.tripped ? '<span class="bad-txt">ทริป</span>' : d.state.on ? 'ON' : 'OFF';
    const ok = ck ? (ck.ok ? '<span class="ok-txt">ผ่าน</span>' : '<span class="bad-txt">ไม่ผ่าน</span>') : '-';
    return `<tr><td><b>${esc(d.label)}</b>${d.props.circuit ? '<br><span class="muted">' + esc(d.props.circuit) + '</span>' : ''}</td>
      <td>${esc(prot)}</td><td>${ls.map((c) => esc(c.label + ' ' + loadName(c))).join('<br>')}</td>
      <td class="num">${W}</td><td class="num">${f(info.I)}</td><td class="num">${d.props.rating ?? '-'}</td>
      <td class="num">${size ?? '-'}</td><td class="num">${ck ? ck.Iz : '-'}</td><td>${ok}</td>
      <td class="num ${vd > 5 ? 'bad-txt' : ''}">${vd ? f(vd) : '-'}</td><td>${st}</td></tr>`;
  });
  const orphans = loadComps.filter((c) => !assigned.has(c.id));
  const meter = doc.comps.find((c) => DEFS[c.type].source);
  const main = doc.comps.find((c) => c.parent && c.slot < CU.mainMods);
  return `${sim?.dead ? '<div class="warn-box">ตอนนี้หยุดจ่ายไฟอยู่ จึงยังไม่มีกระแส (Ib จริง = 0) — กด "▶ จ่ายไฟ" (P) เพื่อดูกระแสที่ใช้จริง · ช่องอื่นในตารางยังใช้ได้ตามปกติ</div>' : ''}<div class="phase-note">ข้อมูลสดจากกระดาน แบ่งวงจรตามอุปกรณ์ป้องกันที่จ่ายไฟให้โหลดโดยตรง · Ib คือกระแสที่ใช้อยู่จริงตอนนี้ · Iz ตามตาราง 5-20 กลุ่มที่ 2 ของ วสท. 2556 (ดูหมายเหตุในแผงสายไฟ)</div>
    <table class="ls"><thead><tr><th>วงจร</th><th>อุปกรณ์ป้องกัน</th><th>โหลดในวงจร</th><th>ติดตั้ง (W)</th><th>Ib จริง (A)</th><th>In (A)</th><th>สาย (mm²)</th><th>Iz (A)</th><th>Ib ≤ In ≤ Iz</th><th>% แรงดันตก</th><th>สถานะ</th></tr></thead>
    <tbody>${rows.join('') || '<tr><td colspan="11" class="muted">ยังไม่มีวงจรที่จ่ายไฟให้โหลด (ต้องมีมิเตอร์ เบรกเกอร์ และโหลดที่ต่อสายแล้ว)</td></tr>'}</tbody>
    <tfoot><tr><td colspan="3">รวม</td><td class="num">${totalW}</td><td class="num">${f(sim?.totalI)}</td><td colspan="6">กำลังที่ใช้อยู่ ${f(sim?.totalP, 0)} W${main ? ` · เมน ${esc(main.label)} ${main.props.rating}A` : ''}${meter ? ` · มิเตอร์ ${esc(meter.props.rating)}` : ''}</td></tr></tfoot></table>
    ${orphans.length ? `<div class="warn-box">โหลดที่ยังไม่มีเบรกเกอร์ป้องกัน หรือยังไม่ได้ต่อไฟ: ${orphans.map((c) => esc(c.label)).join(', ')}</div>` : ''}`;
}

// ---------- 2) ตารางออกแบบบ้าน 2 ชั้น 11 วงจร ----------
// สมมติฐาน: เต้ารับคิด 180 VA ต่อจุด, หลอด LED 18 W, แอร์ 12000 BTU ≈ 1200 W PF 0.9, ปั๊มน้ำ 750 W PF 0.8
export const DESIGN_CIRCUITS = [
  { no: 1, name: 'แสงสว่าง ชั้น 1', detail: 'ห้องโถง ห้องครัว โรงจอดรถ ห้องน้ำ 1 — LED 18 W × 8', W: 144, PF: 1, In: 10, curve: 'B', size: 1.5, len: 20 },
  { no: 2, name: 'แสงสว่าง ชั้น 2', detail: 'ห้องนอน 3 ห้อง ห้องน้ำ 2 — LED 18 W × 6', W: 108, PF: 1, In: 10, curve: 'B', size: 1.5, len: 25 },
  { no: 3, name: 'เต้ารับ ห้องโถง + โรงจอดรถ', detail: '6 จุด × 180 VA', W: 1080, PF: 1, In: 16, curve: 'C', size: 2.5, len: 20 },
  { no: 4, name: 'เต้ารับ ห้องครัว', detail: '4 จุด (กาต้มน้ำ ไมโครเวฟ หม้อหุงข้าว)', W: 2000, PF: 1, In: 20, curve: 'C', size: 2.5, len: 15 },
  { no: 5, name: 'เต้ารับ ห้องนอน 3 ห้อง', detail: '6 จุด × 180 VA', W: 1080, PF: 1, In: 16, curve: 'C', size: 2.5, len: 25 },
  { no: 6, name: 'แอร์ ห้องนอน 1', detail: '12000 BTU', W: 1200, PF: 0.9, In: 16, curve: 'C', size: 2.5, len: 15 },
  { no: 7, name: 'แอร์ ห้องนอน 2', detail: '12000 BTU', W: 1200, PF: 0.9, In: 16, curve: 'C', size: 2.5, len: 15 },
  { no: 8, name: 'แอร์ ห้องนอน 3', detail: '12000 BTU', W: 1200, PF: 0.9, In: 16, curve: 'C', size: 2.5, len: 20 },
  { no: 9, name: 'ปั๊มน้ำ', detail: '750 W', W: 750, PF: 0.8, In: 16, curve: 'C', size: 2.5, len: 10 },
  { no: 10, name: 'เครื่องทำน้ำอุ่น ห้องน้ำ 1', detail: '4500 W', W: 4500, PF: 1, In: 25, curve: 'C', size: 4, len: 15 },
  { no: 11, name: 'เครื่องทำน้ำอุ่น ห้องน้ำ 2', detail: '3500 W', W: 3500, PF: 1, In: 20, curve: 'C', size: 2.5, len: 15 },
];
const MAIN_SIZES = [32, 40, 50, 63, 80, 100];
const METERS = [['5(15)A', 15], ['15(45)A', 45], ['30(100)A', 100]];

export function designRows() {
  return DESIGN_CIRCUITS.map((c) => {
    const VA = c.W / c.PF, Ib = VA / V_NOMINAL, Iz = WIRE_IZ[c.size];
    const vd = (2 * Ib * RHO_CU * c.len / c.size) / V_NOMINAL * 100;
    return { ...c, VA, Ib, Iz, vd, ok: Ib <= c.In && c.In <= Iz };
  });
}

function designView() {
  const rows = designRows();
  const totVA = rows.reduce((s, r) => s + r.VA, 0), totI = rows.reduce((s, r) => s + r.Ib, 0);
  const main = MAIN_SIZES.find((m) => m >= totI) || MAIN_SIZES[MAIN_SIZES.length - 1];
  const meter = METERS.find(([, a]) => a >= totI) || METERS[METERS.length - 1];
  return `<div class="phase-note">ตารางออกแบบจากข้อมูลโหลดที่กำหนด (3 ห้องนอน 1 ห้องโถง 1 ห้องครัว 1 โรงจอดรถ 2 ห้องน้ำ 3 แอร์ 1 ปั๊มน้ำ 2 เครื่องทำน้ำอุ่น) แยกวงจรแสงสว่างและเต้ารับ
      · Ib = VA ÷ 220 · %แรงดันตก = 2 × Ib × 0.0225 × ความยาว ÷ ขนาดสาย ÷ 220 × 100 · Iz ตามตาราง 5-20 กลุ่มที่ 2 ของ วสท. 2556 (อ้างจากเอกสารสอน)</div>
    <table class="ls"><thead><tr><th>วงจร</th><th>รายละเอียดโหลด</th><th>W</th><th>PF</th><th>VA</th><th>Ib (A)</th><th>เบรกเกอร์</th><th>สาย (mm²)</th><th>Iz (A)</th><th>Ib ≤ In ≤ Iz</th><th>ยาว (m)</th><th>% แรงดันตก</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><td><b>${r.no}</b> ${esc(r.name)}</td><td>${esc(r.detail)}</td><td class="num">${r.W}</td><td class="num">${r.PF}</td>
      <td class="num">${f(r.VA, 0)}</td><td class="num">${f(r.Ib)}</td><td>MCB ${r.curve}${r.In}</td><td class="num">${r.size}</td><td class="num">${r.Iz}</td>
      <td>${r.ok ? '<span class="ok-txt">ผ่าน</span>' : '<span class="bad-txt">ไม่ผ่าน</span>'}</td><td class="num">${r.len}</td><td class="num ${r.vd > 5 ? 'bad-txt' : ''}">${f(r.vd)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><td colspan="4">รวมทั้งบ้าน (ทุกเครื่องทำงานพร้อมกัน)</td><td class="num">${f(totVA, 0)}</td><td class="num">${f(totI)}</td><td colspan="6"></td></tr></tfoot></table>
    <div class="kv-box">
      <div><b>เมนกันดูดที่ใช้ได้:</b> RCBO 2P ${main} A 30 mA (พิกัดมาตรฐานถัดไปที่ ≥ ${f(totI, 1)} A) ป้องกันไฟรั่วทั้งบ้าน รวมวงจรเต้ารับ ปั๊มน้ำ และเครื่องทำน้ำอุ่น</div>
      <div><b>มิเตอร์ที่ใช้ได้:</b> ${meter[0]}</div>
      <div><b>ตู้:</b> ช่องเมน 2 โมดูล + ลูกย่อย 12 ช่อง (ใช้ 11 วงจร เหลือสำรอง 1 ช่อง)</div>
    </div>
    <div class="note small-note">หมายเหตุ: ตารางนี้คิดว่าโหลดทุกตัวทำงานพร้อมกัน ยังไม่คิดค่าโหลดที่ใช้งานจริงพร้อมกัน (Demand Factor) ·
      สายเมนสำหรับเมน ${main} A ต้องใหญ่กว่า 16 mm² ซึ่งเกินขนาดสายในโปรแกรมนี้ · ตัวเลขทั้งหมดเป็นค่าประมาณเพื่อการเรียนรู้ ควรตรวจกับมาตรฐาน วสท. ก่อนใช้งานจริง</div>`;
}
