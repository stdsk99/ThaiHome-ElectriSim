// main.js — จุดเริ่มโปรแกรม: เชื่อมข้อมูล แกนจำลอง หน้าจอ และปุ่มต่าง ๆ เข้าด้วยกัน
import { Store, emptyDoc } from './model.js';
import { DEFS, LOAD_KINDS, termWorld, docClock, fmtHM, MEGGER_V, INSUL_PASS_MOHM, INSUL_GOOD_MOHM, EARTH_PASS_OHM } from './catalog.js';
import { solve, changedStates, probeVoltage, insulationTest, key, TRUE_EARTH } from './solver.js';
import { renderBoard, renderOverlay } from './render.js';
import { Editor } from './editor.js';
import { gridSet, loadGrid, saveGrid, GRID_SIZES } from './gridset.js';
import { buildPalette, renderProperties } from './panels.js';
import { autosave, loadSaved, exportJSON, importJSON } from './storage.js';
import { MODES, newSandbox, setupMode, checkMode, modeById } from './levels.js';
import { renderLoadSchedule } from './loadschedule.js';

const $ = (s) => document.querySelector(s);
const store = new Store(emptyDoc());
const saved = loadSaved();
loadGrid(); // ตั้งค่ากริดของผู้ใช้ (เก็บในเบราว์เซอร์)
if (saved) {
  store.replaceDoc(saved.doc);
  migrateDoc();
  if (saved.view && Number.isFinite(saved.view.zoom)) store.view = saved.view;
} else newSandbox(store);

// เปิดงานรุ่นเก่า (ช่วง 1–2): จัดอุปกรณ์ในตู้ตามผังใหม่ และตัดสายที่ขั้วหายไป
function migrateDoc() {
  store.fillDefaults();
  for (const cu of store.doc.comps.filter((c) => c.type === 'consumer_unit')) store.reflowCabinet(cu);
  store.pruneWires();
}

const svg = $('#board');
const viewport = $('#viewport');
const layers = { comps: $('#layer-comps'), wires: $('#layer-wires'), terms: $('#layer-terms') };
const overlayLayer = $('#layer-overlay');
// powered: ปุ่ม "จ่ายไฟ" / "หยุดจ่ายไฟ" (ไม่บันทึกในไฟล์ · เปิดโปรแกรม/กระดานใหม่/ด่าน/นำเข้า เริ่มที่ "ไม่มีไฟ")
const ui = { fault: null, usedModules: (c) => store.usedModules(c), heat: {}, mission: null, powered: false };
let sim = null;
let tab = 'board';
let faultTimer = null;
const log = [];

// ---------- จำลองไฟฟ้า ----------
function simulate() {
  sim = solve(store.doc, { deferThermal: true, dead: !ui.powered });
  sim.warnings.unshift(...store.layoutWarnings());
  for (const id of Object.keys(ui.heat)) if (!store.comp(id)) delete ui.heat[id];
  for (const id of changedStates(store.doc, sim)) store.comp(id).state = sim.states[id];
  if (sim.events.length) {
    const wires = new Set(), comps = new Set();
    for (const ev of sim.events) {
      ev.wires.forEach((w) => wires.add(w));
      (ev.comps || []).forEach((c) => comps.add(c));
      comps.add(ev.id);
      const c = store.comp(ev.id);
      const where = (ev.comps || []).map((id) => store.comp(id)?.label).filter(Boolean);
      const msg = eventText(ev, c, where);
      addLog(msg, 'danger');
      toast(msg, 'danger');
    }
    ui.fault = { wires, comps };
    clearTimeout(faultTimer);
    faultTimer = setTimeout(() => { ui.fault = null; refresh({ solve: false, save: false }); }, 6000);
  }
}

// ---------- ปุ่มเริ่ม/หยุดจ่ายไฟ ----------
// หยุด: ไม่คำนวณกระแส (หลอดดับ พัดลมหยุด ไม่มีทริป) แต่ยังสับเบรกเกอร์/สวิตช์ ปรับดิมเมอร์ วัดฉนวน/ดินได้
// หยุดแล้วเบรกเกอร์ที่ทริปยังค้างทริป (สถานะอยู่ในงาน) ส่วนแถบความร้อนรีเซ็ต
function setPower(on, opts = {}) {
  on = !!on;
  const was = ui.powered;
  ui.powered = on;
  if (!on) { ui.heat = {}; ui.fault = null; clearTimeout(faultTimer); }
  renderPowerUI();
  if (opts.quiet) return;
  if (was !== on) addLog(on ? 'เริ่มจ่ายไฟ' : 'หยุดจ่ายไฟ');
  refresh({ save: false });
  status(on ? 'จ่ายไฟอยู่ — กด "■ หยุดจ่ายไฟ" (P) ก่อนแก้สายหรือวัดฉนวน' : 'หยุดจ่ายไฟแล้ว — ต่อสาย ตรวจก่อนจ่ายไฟ แล้วกด "▶ จ่ายไฟ" (P)');
}
function renderPowerUI() {
  const on = ui.powered;
  const b = $('#btn-power');
  if (b) { b.textContent = on ? '■ หยุดจ่ายไฟ' : '▶ จ่ายไฟ'; b.classList.toggle('on', on); b.title = on ? 'หยุดจ่ายไฟ (P)' : 'เริ่มจ่ายไฟให้วงจร (P)'; }
  const g = $('#power-badge');
  if (g) { g.textContent = on ? 'จ่ายไฟอยู่' : 'ไม่มีไฟ'; g.className = 'power-badge ' + (on ? 'on' : 'off'); }
}

// ---------- Thermal Trip แบบเร่งเวลา: สะสมความร้อนแล้วตัดภายในไม่กี่วินาที ----------
// กระแส ≥ 1.45 เท่าของ In: ตัดใน 2–10 วินาที (ยิ่งเกินมากยิ่งเร็ว) · 1.13–1.45 เท่า: ราว 30 วินาที (แทนของจริงราว 1 ชั่วโมง)
const tripSeconds = (ratio) => (ratio >= 1.45 ? Math.min(10, Math.max(2, 4 / (ratio - 1))) : 30);
function tickThermal(dt) {
  const over = new Map((sim?.overloads || []).map((o) => [o.id, o]));
  let tripped = null, changed = false;
  for (const [id, o] of over) {
    ui.heat[id] = Math.min(1, (ui.heat[id] || 0) + dt / tripSeconds(o.ratio));
    changed = true;
    if (ui.heat[id] >= 1 && !tripped) tripped = o;
  }
  for (const id of Object.keys(ui.heat)) {
    if (over.has(id)) continue;
    ui.heat[id] = Math.max(0, ui.heat[id] - dt / 5); changed = true;
    if (ui.heat[id] <= 0) delete ui.heat[id];
  }
  if (tripped) {
    const c = store.comp(tripped.id);
    if (c) {
      c.state = { ...c.state, on: false, tripped: 'overload' };
      delete ui.heat[c.id];
      const msg = `${c.label} ทริปจากความร้อน (Thermal Trip) ใช้ไฟ ${tripped.I.toFixed(1)} A = ${tripped.ratio.toFixed(2)} เท่าของพิกัด ${tripped.In} A (เร่งเวลาให้เห็นภายในไม่กี่วินาที)`;
      addLog(msg, 'danger'); toast(msg, 'danger');
      refresh();
      return;
    }
  }
  if (changed) renderBoard(layers, store, sim, ui); // วาดเฉพาะกระดาน (ไม่รบกวนช่องที่กำลังพิมพ์ในแผง Properties)
}
setInterval(() => { if ((sim?.overloads || []).length || Object.keys(ui.heat).length) tickThermal(0.25); }, 250);

// ข้อความอธิบายเหตุการณ์ทริป
function eventText(ev, c, where) {
  const I = ev.I || 0;
  if (ev.type === 'blown') return `ลัดวงจรโดยไม่มีเบรกเกอร์ป้องกัน (กระแสประมาณ ${I.toFixed(0)} A) → ฟิวส์การไฟฟ้าขาด ไฟดับทั้งบ้าน`;
  switch (ev.cause) {
    case 'short': return `${c?.label} ทริปทันที (Magnetic Trip) เพราะลัดวงจร กระแสประมาณ ${I.toFixed(0)} A${where.length ? ' · เส้นทางผ่าน ' + where.join(', ') : ''}`;
    case 'magnetic': return `${c?.label} ทริปทันที (Magnetic Trip) กระแส ${I.toFixed(0)} A = ${(I / ev.In).toFixed(1)} เท่าของพิกัด ${ev.In} A`;
    case 'overload': return `${c?.label} ทริปจากความร้อน (Thermal Trip) ใช้ไฟ ${I.toFixed(1)} A = ${(I / ev.In).toFixed(2)} เท่าของพิกัด ${ev.In} A`;
    case 'leak': return `${c?.label} ตัดไฟรั่ว กระแสรั่ว ${(I * 1000).toFixed(0)} mA ≥ ความไว ${ev.sens} mA${where.length ? ' · จาก ' + where.join(', ') : ''}`;
    default: return `${c?.label} ทริป`;
  }
}

// ---------- เครื่องมือวัด (แคลมป์ / โวลต์มิเตอร์) ----------
function updateProbe() {
  const el = $('#probe');
  const pr = editor.mode === 'probe' ? editor.probe : null;
  ui.probeWire = pr?.kind === 'clamp' ? pr.wire : null;
  if (!pr) { el.hidden = true; return; }
  el.hidden = false;
  const name = (t) => { const c = store.comp(t.c); return c ? `${c.label} · ${termWorld(c, t.t)?.label}` : '?'; };
  let big = '—', sub = '';
  const ref = (t) => { const c = store.comp(t.c); return c && DEFS[c.type].earth ? TRUE_EARTH : key(t.c, t.t); };
  const TITLE = { clamp: 'แคลมป์มิเตอร์', volt: 'โวลต์มิเตอร์', insul: `เครื่องวัดฉนวน ${MEGGER_V} V`, earth: 'เครื่องวัดความต้านทานดิน' };
  if (pr.kind === 'insul') {
    if (!pr.a) sub = 'สับเบรกเกอร์ของวงจรลงก่อน แล้วคลิกขั้วที่ 1 (LINE)';
    else if (!pr.b) sub = `LINE: ${name(pr.a)} — คลิกขั้วที่ 2 (EARTH) เช่น บาร์ G หรือขา G`;
    else {
      const ka = ref(pr.a), kb = ref(pr.b);
      const vs = [probeVoltage(sim, ka, TRUE_EARTH), probeVoltage(sim, kb, TRUE_EARTH), probeVoltage(sim, ka, kb)];
      if (vs.some((v) => v !== null && v > 50)) {
        big = 'มีไฟ!';
        sub = `LINE: ${name(pr.a)} · EARTH: ${name(pr.b)} · วงจรยังมีไฟ ห้ามวัดฉนวน — สับเบรกเกอร์ของวงจรนี้ลงก่อน (เครื่องวัดฉนวนจ่าย ${MEGGER_V} V อาจเสียหายและเป็นอันตราย)`;
      } else {
        const { R, viaLoad } = insulationTest(store.doc, sim?.states || {}, ka, kb);
        const M = R / 1e6;
        big = M > INSUL_GOOD_MOHM ? `>${INSUL_GOOD_MOHM} MΩ` : M >= 1 ? `${M.toFixed(M >= 10 ? 0 : 1)} MΩ` : R >= 1000 ? `${(R / 1000).toFixed(R >= 1e4 ? 0 : 1)} kΩ` : `${R.toFixed(R >= 10 ? 0 : 2)} Ω`;
        const pass = M >= INSUL_PASS_MOHM;
        sub = `<b class="${pass ? 'probe-ok' : 'probe-bad'}">${pass ? 'ผ่าน' : 'ไม่ผ่าน'} (เกณฑ์ ≥ ${INSUL_PASS_MOHM} MΩ)</b> · LINE: ${name(pr.a)} · EARTH: ${name(pr.b)}`
          + (viaLoad && !pass ? ' · ค่าต่ำเพราะยังมีหลอดไฟหรือเครื่องใช้คร่อมอยู่ ให้ปิดสวิตช์ ถอดปลั๊ก หรือปลดโหลดก่อนวัด' : '')
          + (R === 0 ? ' · สองจุดนี้ต่อถึงกันโดยตรง' : '');
      }
    }
  } else if (pr.kind === 'earth') {
    const rod = pr.rod && store.comp(pr.rod);
    if (!rod || !DEFS[rod.type].earth) { sub = pr.rod ? 'จุดนี้ไม่ใช่หลักดิน — คลิกที่หลักดิน' : 'คลิกที่หลักดินเพื่ออ่านค่า'; pr.text = ''; }
    else {
      const R = Number(rod.props.R) || 0, pass = R <= EARTH_PASS_OHM;
      big = `${R.toFixed(R >= 10 ? 0 : 1)} Ω`; pr.text = big;
      sub = `<b class="${pass ? 'probe-ok' : 'probe-bad'}">${pass ? 'ผ่าน' : 'ไม่ผ่าน'} (เกณฑ์ ≤ ${EARTH_PASS_OHM} Ω)</b> · ${name({ c: rod.id, t: 'E' })}${pass ? '' : ' · ตอกหลักดินเพิ่มหรือใช้หลักดินที่ยาวขึ้น แล้วตั้งค่า R ใหม่ที่ Properties ของหลักดิน'}`;
    }
  } else if (pr.kind === 'clamp') {
    const w = pr.wire && store.wire(pr.wire);
    if (!w) { sub = 'คลิกที่สายไฟเพื่อหนีบแคลมป์'; pr.text = ''; }
    else {
      const st = sim?.wires[w.id] || {};
      big = `${(st.I || 0) >= 10 ? st.I.toFixed(1) : (st.I || 0).toFixed(2)} A`;
      sub = `สาย ${store.comp(w.from.c)?.label} → ${store.comp(w.to.c)?.label} · ${w.props.size} mm²` + (ui.powered ? '' : ' · หยุดจ่ายไฟอยู่ ไม่มีกระแส');
      if (st.I > 0 && st.I < 0.1) big = `${(st.I * 1000).toFixed(1)} mA`;
      pr.text = big;
    }
  } else {
    if (!pr.a) sub = 'คลิกขั้วแรก (สายวัดสีแดง)';
    else if (!pr.b) sub = `แดง: ${name(pr.a)} — คลิกขั้วที่สอง (สายวัดสีดำ)`;
    else {
      if (!ui.powered) {
        big = '0.0 V';
        sub = `แดง: ${name(pr.a)} · ดำ: ${name(pr.b)} · หยุดจ่ายไฟอยู่ ไม่มีแรงดัน — กด "▶ จ่ายไฟ" เพื่อวัดค่าจริง`;
      } else {
        const v = probeVoltage(sim, ref(pr.a), ref(pr.b));
        big = v === null ? 'OL' : `${v.toFixed(1)} V`;
        sub = `แดง: ${name(pr.a)} · ดำ: ${name(pr.b)}${v === null ? ' · จุดลอย ไม่ได้ต่อกับวงจร' : ''}`;
      }
    }
  }
  // ข้อความย่อยมาจากชื่ออุปกรณ์ที่ผู้ใช้ตั้งเอง: escape ก่อน แล้วคืนเฉพาะป้ายผ่าน/ไม่ผ่านที่โปรแกรมสร้าง
  const safe = sub.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/&lt;b class="(probe-ok|probe-bad)">/g, '<b class="$1">').replace(/&lt;\/b>/g, '</b>');
  el.innerHTML = `<div class="probe-title">${TITLE[pr.kind]}</div>
    <div class="probe-big">${big}</div><div class="probe-sub">${safe}</div>
    <button class="tb" id="probe-close">ปิด (Esc)</button>`;
  $('#probe-close').onclick = () => editor.cancel();
}

// ---------- วาดทุกส่วนใหม่ ----------
function refresh(opts = {}) {
  if (opts.solve !== false) simulate();
  applyView();
  updateProbe();
  renderBoard(layers, store, sim, ui);
  renderOverlay(overlayLayer, store, editor);
  renderTouchbar();
  renderProperties($('#props'), store, sim, actions);
  renderMission();
  if (tab === 'ls') renderLoadSchedule($('#ls-view'), store, sim);
  $('#btn-clamp').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'clamp');
  $('#btn-volt').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'volt');
  $('#btn-insul').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'insul');
  $('#btn-earth').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'earth');
  const t = docClock(store.doc);
  if (document.activeElement !== $('#clock')) $('#clock').value = String(t);
  $('#clock-txt').textContent = fmtHM(t);
  $('#btn-undo').disabled = !store.undoStack.length;
  $('#btn-redo').disabled = !store.redoStack.length;
  $('#power-state').textContent = sim?.hasSource ? `มีไฟเข้า · ${sim.totalI.toFixed(2)} A` : 'ไม่มีไฟ';
  $('#power-state').className = 'pill ' + (sim?.hasSource ? 'on' : 'off');
  if (opts.save !== false) autosave(store);
}
function applyView() {
  const v = store.view;
  viewport.setAttribute('transform', `translate(${v.x} ${v.y}) scale(${v.zoom})`);
  $('#zoom').textContent = Math.round(v.zoom * 100) + '%';
  applyGrid();
}

// ---------- กริด: ขนาด / ดูดติด / เส้นกริด (ตั้งค่าเก็บในเบราว์เซอร์ ไม่อยู่ในไฟล์งาน) ----------
// เส้นกริดย่อย = ขนาดกริดที่เลือก · เส้นหลัก = ทุก 5 ช่อง · เส้นย่อยถี่เกินไป (< 4 px บนจอ) ซ่อนเองให้อ่านง่าย
function applyGrid() {
  const s = gridSet.size, L = s * 5;
  const ps = $('#grid-s'), pl = $('#grid-l');
  if (ps && ps.getAttribute('width') !== String(s)) {
    ps.setAttribute('width', s); ps.setAttribute('height', s);
    ps.querySelector('path').setAttribute('d', `M${s} 0H0V${s}`);
    pl.setAttribute('width', L); pl.setAttribute('height', L);
    const [r, p] = pl.children;
    r.setAttribute('width', L); r.setAttribute('height', L);
    p.setAttribute('d', `M${L} 0H0V${L}`);
  }
  ps?.querySelector('path').classList.toggle('faint', s * store.view.zoom < 4);
  $('.grid-bg')?.classList.toggle('nogrid', !gridSet.show);
  const sel = $('#grid-size'); if (sel && sel.value !== String(s)) sel.value = String(s);
  const bs = $('#btn-snap');
  if (bs) { bs.classList.toggle('active', gridSet.snap); bs.textContent = gridSet.snap ? 'ดูดติด' : 'ไม่ดูดติด'; }
  $('#btn-gridlines')?.classList.toggle('active', gridSet.show);
}
function setGrid(patch, msg) {
  Object.assign(gridSet, patch); saveGrid(); applyGrid();
  editor.hooks.overlay();
  if (msg) status(typeof msg === 'function' ? msg() : msg);
}
const gridMsg = () => gridSet.snap
  ? `ดูดติดกริด ${gridSet.size} px (สายไฟและอุปกรณ์นอกตู้) · ในตู้ใช้กริด 20 เดิม · กด Alt ค้าง = ไม่ดูดติดชั่วคราว`
  : 'ปิดดูดติดกริด: จุดหักมุมและอุปกรณ์นอกตู้วางตรงไหนก็ได้ (สายยังหักฉาก 90°) · กด G เพื่อเปิด'

// ---------- แถบปุ่มบนจอสัมผัส (แสดงเฉพาะเมื่อใช้นิ้ว แทนคีย์ลัด) ----------
let touchbarHtml = null;
function renderTouchbar() {
  const el = $('#touchbar'); if (!el) return;
  let html = '';
  if (editor?.touchUI) {
    const b = (act, label, cls = '') => `<button class="tbar-btn ${cls}" data-tbar="${act}">${label}</button>`;
    const canRot = (type) => { const d = DEFS[type]; return d && !d.noRotate && !d.din; };
    if (editor.mode === 'wire') html = b('back', editor.draft?.pts.length ? '↶ ถอยจุด' : '↶ ถอยจุด (ยกเลิกสาย)') + b('cancel', '✕ ยกเลิก');
    else if (editor.mode === 'place' && editor.place) html = (canRot(editor.place.type) ? b('rotate', '⟳ หมุน') : '') + b('keep', editor.place.keep ? '✓ วางต่อ' : 'วางต่อ', editor.place.keep ? 'on' : '') + b('cancel', '✕ ยกเลิก');
    else if (editor.mode === 'probe') html = b('cancel', '✕ เลิกวัด');
    else if (store.selection?.kind === 'comp' && store.comp(store.selection.id)) {
      const c = store.comp(store.selection.id);
      html = (canRot(c.type) ? b('rotate', '⟳ หมุน') : '') + b('delete', '🗑 ลบ', 'danger');
    } else if (store.selection?.kind === 'wire') html = b('delete', '🗑 ลบสาย', 'danger');
  }
  if (html === touchbarHtml) return;
  touchbarHtml = html;
  el.innerHTML = html;
  el.hidden = !html;
}
$('#touchbar')?.addEventListener('click', (e) => {
  const act = e.target.closest('[data-tbar]')?.dataset.tbar; if (!act) return;
  if (act === 'back') editor.stepBack();
  else if (act === 'cancel') { editor.cancel(); status('ยกเลิกแล้ว'); }
  else if (act === 'keep' && editor.place) { editor.place.keep = !editor.place.keep; status(editor.place.keep ? 'วางต่อ: แตะกระดานวางได้หลายตัว กด ยกเลิก เมื่อเสร็จ' : 'วางทีละตัว'); }
  else if (act === 'rotate') {
    if (editor.mode === 'place' && editor.place) { editor.place.rot = (editor.place.rot + 90) % 360; renderOverlay(overlayLayer, store, editor); }
    else if (store.selection?.kind === 'comp') actions.rotate(store.comp(store.selection.id));
  } else if (act === 'delete') actions.deleteSelection();
  renderTouchbar();
});

// ---------- คำสั่งที่แผง Properties และคีย์ลัดเรียกใช้ ----------
const actions = {
  setLabel(c, v) { store.record(); c.label = v.slice(0, 16); refresh({ solve: false }); },
  setProp(c, k, v) {
    store.record();
    const old = c.props[k];
    c.props[k] = v;
    if (c.type === 'consumer_unit' && k === 'rcdSlot' && old !== v) { store.remapRcdSlot(c, v === 'yes'); store.reflowCabinet(c); store.pruneWires(); }
    if (c.type === 'load' && k === 'kind') { c.props.W = LOAD_KINDS[v].W; c.props.PF = LOAD_KINDS[v].PF; }
    if (c.type === 'consumer_unit' && k === 'slots') { store.reflowCabinet(c); store.pruneWires(); }
    if (c.type === 'junction' && k === 'ways') store.pruneWires();
    if (k === 'mount') store.pruneWires(); // เปลี่ยนเป็นแบบเสียบบัสบาร์ → ตัดสายที่ขั้ว L เข้าเดิม
    refresh();
  },
  setState(c, patch) { store.record(); c.state = { ...c.state, ...patch }; refresh(); },
  toggle(c) {
    const def = DEFS[c.type];
    if (def.toggle === 'onoff') {
      store.record();
      const on = !c.state.on;
      c.state = { ...c.state, on, tripped: null };
      addLog(`${c.label} ${on ? 'สับขึ้น (ON)' : 'สับลง (OFF)'}`);
      refresh();
    } else if (def.toggle === 'pos2') {
      store.record();
      c.state = { ...c.state, pos: c.state.pos === 2 ? 1 : 2 };
      refresh();
    } else if (def.toggle === 'pos4') {
      store.record();
      c.state = { ...c.state, pos: c.state.pos === 'cross' ? 'straight' : 'cross' };
      addLog(`${c.label} สลับเป็นท่า${c.state.pos === 'cross' ? 'ไขว้' : 'ตรง'}`);
      refresh();
    } else if (c.type === 'meter' && c.state.blown) {
      actions.setState(c, { blown: false });
    }
  },
  // ปุ่มหมุนดิมเมอร์/ตัวปรับรอบบนกระดาน: dir 1 = เพิ่ม, -1 = ลด (หลอด ทีละ 10% · พัดลม ทีละ 1 ระดับ) ค่าอยู่ใน props เดิม
  adjust(c, dir) {
    if (!c || !DEFS[c.type]?.dimmer) return;
    const fan = c.props.kind === 'fan';
    const k = fan ? 'speed' : 'pct', step = fan ? 1 : 10, max = fan ? 5 : 100;
    const raw = Number(c.props[k] ?? DEFS[c.type].props[k].default) || 0;
    const cur = Math.max(0, Math.min(max, Math.round(raw / step) * step));
    const v = Math.max(0, Math.min(max, cur + (dir > 0 ? step : -step)));
    const txt = (x) => (fan ? (x ? 'ระดับ ' + x : 'ปิด') : (x ? x + '%' : 'ปิด'));
    if (v === raw) { status(`${c.label} ${dir > 0 ? 'สูงสุด' : 'ต่ำสุด'}แล้ว (${txt(v)})`); return; }
    store.record();
    c.props[k] = v;
    addLog(`${c.label} ${fan ? 'ปรับรอบ' : 'ปรับความสว่าง'} ${txt(v)}`);
    refresh();
    status(`${c.label} ${txt(v)} · คลิกครึ่งขวาของปุ่มหมุน = เพิ่ม ครึ่งซ้าย = ลด`);
  },
  rotate(c) {
    if (!c) return;
    const def = DEFS[c.type];
    if (def.noRotate || def.din) { status('อุปกรณ์ราง DIN และตู้ไม่หมุน (ติดตั้งแนวตั้งบนราง)'); return; }
    store.record(); c.rot = ((c.rot || 0) + 90) % 360; refresh();
  },
  deleteSelection() {
    const s = store.selection; if (!s) return;
    store.record();
    if (s.kind === 'comp') store.removeComp(s.id); else store.removeWire(s.id);
    store.selection = null;
    refresh();
  },
  setWireProp(w, k, v) { store.record(); if (v === null) delete w.props[k]; else w.props[k] = v; refresh(); },
  heatOf: (id) => ui.heat[id] || 0,
};

// ---------- ข้อความสถานะ / บันทึกเหตุการณ์ ----------
function status(msg, kind = '') { const el = $('#status'); el.textContent = msg; el.className = kind; }
let toastTimer = null;
function toast(msg, kind = '') {
  const el = $('#toast'); el.textContent = msg; el.className = 'show ' + kind;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.className = ''; }, 4500);
}
function addLog(msg, kind = '') {
  const t = new Date().toLocaleTimeString('th-TH', { hour12: false });
  log.unshift({ t, msg, kind }); log.length = Math.min(log.length, 40);
  $('#log').innerHTML = log.map((l) => `<li class="${l.kind}"><time>${l.t}</time> ${l.msg.replace(/</g, '&lt;')}</li>`).join('');
}

// ---------- ตัวควบคุมกระดาน ----------
const editor = new Editor(svg, store, {
  changed: (o) => refresh(o),
  overlay: () => { updateProbe(); renderOverlay(overlayLayer, store, editor); renderTouchbar(); },
  touchbar: () => renderTouchbar(),
  status, toggle: (c) => actions.toggle(c), adjust: (c, d) => actions.adjust(c, d), rotate: (c) => actions.rotate(c),
  deleteSelection: () => actions.deleteSelection(),
  undo: () => { if (store.undo()) { editor.cancel(); refresh(); status('ย้อนกลับ (Ctrl+Z)'); } },
  redo: () => { if (store.redo()) { editor.cancel(); refresh(); status('ทำซ้ำ (Ctrl+Y)'); } },
  view: (save) => { applyView(); if (save) autosave(store); },
  toggleSnap: () => setGrid({ snap: !gridSet.snap }, gridMsg),
  togglePower: () => setPower(!ui.powered),
  cursor: (p) => { $('#coords').textContent = `x ${p[0] / 20} · y ${p[1] / 20}`; },
});

buildPalette($('#palette'), (type, preset) => { editor.startPlace(type, preset); if (panels.drawer()) panels.close(); });

// ---------- พับ/เปิดแผงซ้าย-ขวา (จอแคบหรือจอสัมผัส) ----------
// จอ 800 px ขึ้นไป: แผงอยู่ข้างกระดาน กดพับแล้วกระดานกว้างขึ้น (จำค่าไว้ในเบราว์เซอร์เครื่องนี้)
// จอแคบกว่า 800 px (แท็บเล็ตแนวตั้ง): แผงเลื่อนออกมาทับกระดานชั่วคราว เริ่มต้นปิด
// จอคอมกว้าง 1100 px ขึ้นไปที่ใช้เมาส์ ไม่มีปุ่มนี้ และแผงแสดงตามเดิมเสมอ (CSS)
const PANEL_KEY = 'thaihome-electrisim.panels.v1';
const panels = {
  mq: window.matchMedia ? window.matchMedia('(max-width: 799px)') : { matches: false },
  drawer() { return !!this.mq.matches; },
  load() {
    try { const v = JSON.parse(localStorage.getItem(PANEL_KEY) || '{}'); document.body.classList.toggle('hide-left', !!v.hideLeft); document.body.classList.toggle('hide-right', !!v.hideRight); } catch {}
  },
  save() {
    try { localStorage.setItem(PANEL_KEY, JSON.stringify({ hideLeft: document.body.classList.contains('hide-left'), hideRight: document.body.classList.contains('hide-right') })); } catch {}
  },
  toggle(side) {
    const b = document.body.classList;
    if (this.drawer()) {
      const open = !b.contains('show-' + side);
      b.remove('show-left', 'show-right');
      if (open) b.add('show-' + side);
    } else { b.toggle('hide-' + side); this.save(); }
    this.label();
  },
  close() { document.body.classList.remove('show-left', 'show-right'); this.label(); },
  label() {
    const b = document.body.classList, d = this.drawer();
    const leftOpen = d ? b.contains('show-left') : !b.contains('hide-left');
    const rightOpen = d ? b.contains('show-right') : !b.contains('hide-right');
    const mission = !$('#mission').hidden;
    $('#tog-left').textContent = leftOpen ? '◀' : '▶ อุปกรณ์';
    $('#tog-left').title = leftOpen ? 'ซ่อนแถบอุปกรณ์' : 'แสดงแถบอุปกรณ์';
    $('#tog-right').textContent = rightOpen ? '▶' : (mission ? 'โจทย์ · Properties ◀' : 'Properties ◀');
    $('#tog-right').title = rightOpen ? 'ซ่อนแผงด้านขวา' : 'แสดงแผงโจทย์ · Properties · บันทึกเหตุการณ์';
  },
};
panels.load();
$('#tog-left').addEventListener('click', (e) => { e.currentTarget.blur(); panels.toggle('left'); });
$('#tog-right').addEventListener('click', (e) => { e.currentTarget.blur(); panels.toggle('right'); });
// แตะกระดานขณะแผงเลื่อนทับอยู่ = ปิดแผง
svg.addEventListener('pointerdown', () => { if (panels.drawer() && /show-(left|right)/.test(document.body.className)) panels.close(); }, true);
panels.mq.addEventListener?.('change', () => { panels.close(); });

// ---------- แถบเครื่องมือ ----------
$('#btn-new').addEventListener('click', () => {
  if (!confirm('เริ่มกระดานใหม่? งานบนกระดานตอนนี้จะหายไป (Export เก็บไว้ก่อนได้)')) return;
  newSandbox(store); editor.cancel(); ui.mission = null; setPower(false, { quiet: true }); modeSel.value = 'sandbox'; refresh(); addLog('เริ่มกระดาน Sandbox ใหม่ (ยังไม่จ่ายไฟ)');
});
$('#btn-power').addEventListener('click', (e) => { e.currentTarget.blur(); setPower(!ui.powered); });
$('#btn-export').addEventListener('click', () => { exportJSON(store); status('ดาวน์โหลดไฟล์ .json แล้ว'); });
$('#btn-import').addEventListener('click', () => $('#file-import').click());
$('#file-import').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const doc = await importJSON(f);
    store.replaceDoc(doc); migrateDoc(); editor.cancel(); ui.mission = null; setPower(false, { quiet: true }); modeSel.value = modeById(store.doc.mode).id; fitView(); refresh();
    addLog(`นำเข้าไฟล์ ${f.name} (ยังไม่จ่ายไฟ)`); status('นำเข้าไฟล์เรียบร้อย — กด "▶ จ่ายไฟ" (P) เมื่อพร้อมทดสอบ');
  } catch (err) { toast('นำเข้าไม่ได้: ' + err.message, 'danger'); }
});
$('#btn-clamp').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'clamp' ? editor.cancel() : editor.startProbe('clamp')));
$('#btn-volt').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'volt' ? editor.cancel() : editor.startProbe('volt')));
$('#btn-insul').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'insul' ? editor.cancel() : editor.startProbe('insul')));
$('#btn-earth').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'earth' ? editor.cancel() : editor.startProbe('earth')));
// นาฬิกาจำลอง (ใช้กับสวิตช์แสงแดด/ตั้งเวลา) บันทึกไปกับไฟล์งาน
$('#clock').addEventListener('input', (e) => { store.doc.clock = Number(e.target.value); refresh(); });
$('#btn-undo').addEventListener('click', () => editor.hooks.undo());
$('#btn-redo').addEventListener('click', () => editor.hooks.redo());
$('#btn-fit').addEventListener('click', () => { fitView(); refresh({ solve: false }); });
$('#btn-zoom100').addEventListener('click', () => { store.view.zoom = 1; refresh({ solve: false }); });
$('#grid-size').addEventListener('change', (e) => { const v = Number(e.target.value); e.target.blur(); if (GRID_SIZES.includes(v)) setGrid({ size: v }, gridMsg); });
// ปุ่มบนแถบสถานะ: ปล่อยโฟกัสหลังคลิก กัน Space/Enter ไปกดปุ่มซ้ำ
$('#btn-snap').addEventListener('click', (e) => { e.currentTarget.blur(); setGrid({ snap: !gridSet.snap }, gridMsg); });
$('#btn-gridlines').addEventListener('click', (e) => { e.currentTarget.blur(); setGrid({ show: !gridSet.show }, gridSet.show ? 'ซ่อนเส้นกริดแล้ว (ยังดูดติดกริดตามที่ตั้ง)' : 'แสดงเส้นกริดแล้ว'); });

const modeSel = $('#mode');
modeSel.innerHTML = MODES.map((m) => `<option value="${m.id}">${m.name}</option>`).join('');
modeSel.value = modeById(store.doc.mode).id;
modeSel.addEventListener('change', () => {
  const id = modeSel.value;
  if (!confirm(`เริ่ม "${modeById(id).name}"? งานบนกระดานตอนนี้จะถูกแทนที่ (กด "ส่งออก" เก็บไว้ก่อนได้)`)) { modeSel.value = modeById(store.doc.mode).id; return; }
  startMode(id);
});
function startMode(id) {
  setupMode(store, id);
  modeSel.value = modeById(id).id;
  editor.cancel(); ui.mission = null; setPower(false, { quiet: true });
  fitView(); refresh();
  addLog(`เริ่ม ${modeById(id).name} (ยังไม่จ่ายไฟ)`);
  status(id === 'sandbox' ? 'พร้อมใช้งาน — เลือกอุปกรณ์จากแถบซ้ายเพื่อวางบนกระดาน · ต่อเสร็จแล้วกด "▶ จ่ายไฟ" (P)' : 'อ่านโจทย์ที่แผงด้านขวา ต่อสายแล้วกด "▶ จ่ายไฟ" (P) เพื่อทดสอบ และกด "ตรวจคำตอบ" เมื่อทำเสร็จ');
}

// ---------- แผงโจทย์ (ด่าน 1–5) ----------
function renderMission() {
  const el = $('#mission');
  const mode = modeById(store.doc.mode);
  if (mode.id === 'sandbox') { el.hidden = true; panels.label(); return; }
  el.hidden = false; panels.label();
  const m = ui.mission?.mode === mode.id ? ui.mission : null;
  const pass = m && m.results.length && m.results.every((r) => r.ok);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  el.innerHTML = `<div class="panel-title">โจทย์</div><div class="mission-body">
    <div class="mission-name">${esc(mode.name)}</div>
    <ol class="brief">${mode.brief.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>
    <div class="btn-row"><button class="btn primary" id="btn-check">ตรวจคำตอบ</button><button class="btn" id="btn-restart">เริ่มด่านนี้ใหม่</button></div>
    ${m ? `${pass ? '<div class="pass-banner">ผ่านด่าน! ทุกข้อถูกต้อง</div>' : ''}
      <ul class="results">${m.results.map((r) => `<li class="${r.ok ? 'ok' : 'bad'}"><span>${r.ok ? '✓' : '✗'}</span><div>${esc(r.text)}${r.hint ? `<small>${esc(r.hint)}</small>` : ''}</div></li>`).join('')}</ul>
      <div class="note small-note">ตรวจเมื่อ ${m.at} · แก้แล้วกดตรวจใหม่ได้</div>` : '<div class="note small-note">โปรแกรมจะลองสับสวิตช์ จำลองไฟรั่วและลัดวงจรบนสำเนาของงาน แล้วตรวจจากพฤติกรรมไฟฟ้า ไม่บังคับตำแหน่งวาง</div>'}
  </div>`;
  $('#btn-check').onclick = () => {
    const results = checkMode(store.doc, mode.id);
    ui.mission = { mode: mode.id, results, at: new Date().toLocaleTimeString('th-TH', { hour12: false }) };
    const ok = results.filter((r) => r.ok).length;
    addLog(`ตรวจคำตอบ ${mode.name}: ผ่าน ${ok}/${results.length} ข้อ`, ok === results.length ? '' : 'warn');
    renderMission();
  };
  $('#btn-restart').onclick = () => { if (confirm('เริ่มด่านนี้ใหม่? งานที่ทำไว้จะหายไป')) startMode(mode.id); };
}

document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
  $('#board-wrap').hidden = tab !== 'board';
  $('#ls-view').hidden = tab !== 'ls';
  refresh({ solve: false, save: false });
}));

function fitView() {
  const cs = store.doc.comps;
  if (!cs.length) { store.view = { x: 40, y: 40, zoom: 1 }; return; }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const c of cs) {
    const b = DEFS[c.type].box(c.props);
    x0 = Math.min(x0, c.x + b.x - 60); y0 = Math.min(y0, c.y + b.y - 60);
    x1 = Math.max(x1, c.x + b.x + b.w + 60); y1 = Math.max(y1, c.y + b.y + b.h + 60);
  }
  const r = svg.getBoundingClientRect();
  const z = Math.max(0.25, Math.min(1.5, Math.min(r.width / (x1 - x0), r.height / (y1 - y0))));
  store.view = { zoom: z, x: (r.width - (x1 - x0) * z) / 2 - x0 * z, y: (r.height - (y1 - y0) * z) / 2 - y0 * z };
}

// เปิดให้ทดสอบอัตโนมัติ/ดีบักผ่าน Console ได้
window.electrisim = { store, actions, get sim() { return sim; }, refresh, editor, tickThermal, startMode, ui, setPower };

renderPowerUI();
refresh({ save: false });
addLog((saved ? 'โหลดงานที่บันทึกไว้ในเครื่องแล้ว' : 'เริ่มกระดาน Sandbox (ตู้ 8 ช่อง)') + ' · ยังไม่จ่ายไฟ');
status('พร้อมใช้งาน — เลือกอุปกรณ์จากแถบซ้ายเพื่อวางบนกระดาน · ต่อเสร็จแล้วกด "▶ จ่ายไฟ" (P)');
