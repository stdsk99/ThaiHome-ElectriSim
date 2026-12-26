// main.js — จุดเริ่มโปรแกรม: เชื่อมข้อมูล แกนจำลอง หน้าจอ และปุ่มต่าง ๆ เข้าด้วยกัน
import { Store, emptyDoc } from './model.js';
import { DEFS, LOAD_KINDS, termWorld, docClock, fmtHM, MEGGER_V, INSUL_PASS_MOHM, INSUL_GOOD_MOHM, EARTH_PASS_OHM, TESTER_V, BEEP_OHM, MOTION_HOLD } from './catalog.js';
import { solve, changedStates, probeVoltage, insulationTest, ohmTest, key, TRUE_EARTH } from './solver.js';
import { renderBoard, renderOverlay, wirePoints } from './render.js';
import { Editor } from './editor.js';
import { gridSet, loadGrid, saveGrid, GRID_SIZES } from './gridset.js';
import { buildPalette, renderProperties } from './panels.js';
import { autosave, loadSaved, exportJSON, importJSON, downloadText } from './storage.js';
import { isGradedMode, setStudent, cleanStudent, exportFileName, gradeDoc, sortResults, duplicateKeys, toCSV } from './results.js';
import { MODES, newSandbox, setupMode, checkMode, modeById, lv9Upgrade, lv9Point, lv9AlreadyFound, lv9Fix, lv9Seed, LV9_SEED_MAX, lv9NextHint, LV9_CIRCUITS, LV9_HANDOVER, LV9_LEVELS, LV9_PARTS, lv9Level, isSolarMode } from './levels.js';
import { WS_ROWS, WS_MC, WS_DIRS, cleanWs } from './solarws.js';
import { explainTester, explainVolt, explainOhm, TUT_STEPS, tutAdvance, tutNeed } from './lv9help.js';
import { renderLoadSchedule } from './loadschedule.js';
import { PV_RECONNECT_S, docSun, SOLAR_NOTE, isInverter } from './solar.js';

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
  lv9Upgrade(store.doc, Store); // ด่าน 9 ที่ทำค้างไว้ก่อนมีใบแจ้งซ่อม: เติมอาการจากเลขโจทย์เดิม
  for (const cu of store.doc.comps.filter((c) => c.type === 'consumer_unit')) store.reflowCabinet(cu);
  store.pruneWires();
}

const svg = $('#board');
const viewport = $('#viewport');
const layers = { comps: $('#layer-comps'), wires: $('#layer-wires'), terms: $('#layer-terms') };
const overlayLayer = $('#layer-overlay');
// powered: ปุ่ม "จ่ายไฟ" / "หยุดจ่ายไฟ" (ไม่บันทึกในไฟล์ · เปิดโปรแกรม/กระดานใหม่/ด่าน/นำเข้า เริ่มที่ "ไม่มีไฟ")
// motion: เซนเซอร์จับความเคลื่อนไหวที่กำลังตรวจพบคน (id → วินาทีที่เหลือ) ไม่บันทึกในไฟล์ เปิดใหม่ = ไม่มีคน
// hl: วงจรที่เน้นบนกระดาน (ด่าน 9 แตะข้อในใบแจ้งซ่อม) · tut: สิ่งที่ทำแล้วในโหมดสอน (ไม่บันทึกในไฟล์)
const ui = { fault: null, usedModules: (c) => store.usedModules(c), heat: {}, mission: null, powered: false, motion: new Map(), hl: null, hlSet: null, tut: {} };
// โหมดโซล่าเซลล์ (ไม่บันทึกในไฟล์): gridDown = ปุ่ม "ไฟการไฟฟ้าดับ" · wait = อินเวอร์เตอร์ที่กำลังนับถอยหลังก่อนต่อกลับ (id → วินาที)
// seen = อินเวอร์เตอร์ที่เห็นไฟการไฟฟ้าในการคำนวณครั้งก่อน (เพิ่งเห็นไฟ = เริ่มนับถอยหลัง)
ui.pv = { gridDown: false, wait: new Map(), seen: new Set() };
function resetPV() { ui.pv.gridDown = false; ui.pv.wait.clear(); ui.pv.seen.clear(); }
let sim = null;
let tab = 'board';
let faultTimer = null;
const log = [];

// ---------- จำลองไฟฟ้า ----------
function simulate() {
  for (const id of [...ui.motion.keys()]) if (!store.comp(id)) ui.motion.delete(id);
  const base = { deferThermal: true, dead: !ui.powered, motion: new Set(ui.motion.keys()) };
  if (isSolarMode(store.doc.mode)) {
    // โหมดโซล่าเซลล์และใบงานโซล่าเซลล์เท่านั้น: ส่งแสงแดด ไฟการไฟฟ้าดับ และอินเวอร์เตอร์ที่รอต่อกลับ ให้แกนจำลอง
    const run = () => solve(store.doc, { ...base, solar: { sun: docSun(store.doc), gridDown: ui.pv.gridDown, wait: new Set(ui.pv.wait.keys()) } });
    sim = run();
    if (pvTrack(sim)) sim = run(); // เพิ่งเห็นไฟการไฟฟ้า: เริ่มนับถอยหลังก่อนจ่าย แล้วคำนวณใหม่
  } else {
    if (ui.pv.wait.size || ui.pv.seen.size) resetPV();
    sim = solve(store.doc, base);
  }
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

// อินเวอร์เตอร์ที่เพิ่งเห็นไฟการไฟฟ้า (เปิดเมน ไฟกลับมา สับเบรกเกอร์ขึ้น จ่ายไฟ) ต้องรอ PV_RECONNECT_S วินาทีก่อนจ่าย
// คืน true ถ้ามีตัวที่เริ่มนับใหม่ (ต้องคำนวณอีกรอบ)
function pvTrack(res) {
  let added = false;
  const seen = new Set();
  for (const c of store.doc.comps.filter(isInverter)) {
    const pv = res.comps[c.id]?.pv;
    if (pv?.sees) {
      seen.add(c.id);
      if (!ui.pv.seen.has(c.id) && !ui.pv.wait.has(c.id)) { ui.pv.wait.set(c.id, PV_RECONNECT_S); added = true; }
    } else ui.pv.wait.delete(c.id);
  }
  ui.pv.seen = seen;
  return added;
}
function tickPV(dt) {
  if (!ui.pv.wait.size) return;
  let done = false;
  for (const [id, t] of ui.pv.wait) {
    const left = t - dt;
    if (left <= 0 || !store.comp(id)) { ui.pv.wait.delete(id); done = true; } else ui.pv.wait.set(id, left);
  }
  if (done) { refresh({ save: false }); const c = [...store.doc.comps].find((x) => isInverter(x) && sim?.comps[x.id]?.pv?.status === 'grid'); if (c) addLog(`${c.label} ต่อกลับเข้าระบบแล้ว เริ่มจ่ายไฟ`); }
  else { renderBoard(layers, store, sim, ui); pvReadout(); }
}
setInterval(() => tickPV(0.25), 250);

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
// เซนเซอร์จับความเคลื่อนไหว: นับถอยหลังเวลาเปิดค้าง (วินาทีจริง) หมดเวลา = หน้าสัมผัสตัด
function tickMotion(dt) {
  if (!ui.motion.size) return;
  let expired = false;
  for (const [id, t] of ui.motion) {
    const left = t - dt;
    if (left <= 0) { ui.motion.delete(id); expired = true; } else ui.motion.set(id, left);
  }
  if (expired) refresh({ save: false }); else renderBoard(layers, store, sim, ui);
}
setInterval(() => tickMotion(0.25), 250);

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

// ---------- เครื่องมือวัด (แคลมป์ / มัลติมิเตอร์ / ไขควงเช็คไฟ ฯลฯ) ----------
let audio = null, ohmCache = null;
function beepSound() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    audio ||= new AC();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 2400; g.gain.value = 0.06;
    o.connect(g); g.connect(audio.destination);
    o.start(); o.stop(audio.currentTime + 0.18);
  } catch { /* ไม่มีเสียงก็ไม่เป็นไร */ }
}
function updateProbe() {
  const el = $('#probe');
  const pr = editor.mode === 'probe' ? editor.probe : null;
  ui.probeWire = pr?.kind === 'clamp' ? pr.wire : null;
  if (!pr) { el.hidden = true; return; }
  el.hidden = false;
  const name = (t) => { const c = store.comp(t.c); return c ? `${c.label} · ${termWorld(c, t.t)?.label}` : '?'; };
  let big = '—', sub = '';
  const ref = (t) => { const c = store.comp(t.c); return c && DEFS[c.type].earth ? TRUE_EARTH : key(t.c, t.t); };
  const lv9 = store.doc.mode === 'lv9' && !!store.doc.lv9;
  let exp = ''; // ด่าน 9: คำอธิบายผลวัดเป็นภาษาง่าย
  const TITLE = { clamp: 'แคลมป์มิเตอร์', volt: 'มัลติมิเตอร์', insul: `เครื่องวัดฉนวน ${MEGGER_V} V`, earth: 'เครื่องวัดความต้านทานดิน', tester: 'ไขควงเช็คไฟ', point: 'ชี้จุดเสีย (ด่าน 9)' };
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
  } else if (pr.kind === 'point') {
    big = pr.res === 'hit' ? 'ถูกต้อง' : pr.res === 'miss' ? 'ยังไม่ใช่' : pr.res === 'again' ? 'ซ่อมแล้ว' : '—';
    sub = pr.msg || 'คลิกสายหรืออุปกรณ์ที่คิดว่าเสีย · ชี้ผิดจะนับไว้';
  } else if (pr.kind === 'tester') {
    // ไขควงเช็คไฟ: หลอดนีออนติดเมื่อจุดที่แตะมีแรงดันเทียบดินเกินเกณฑ์ (ใช้แรงดันที่คำนวณไว้แล้ว ไม่คำนวณใหม่)
    if (!pr.a) { sub = 'แตะขั้วที่ต้องการดูว่ามีไฟไหม'; pr.lit = false; }
    else {
      const v = ui.powered ? probeVoltage(sim, ref(pr.a), TRUE_EARTH) : 0;
      pr.lit = v !== null && v > TESTER_V;
      big = pr.lit ? 'หลอดติด' : 'ไม่ติด';
      sub = `${name(pr.a)} · ` + (pr.lit
        ? 'จุดนี้มีไฟ · ไขควงบอกได้แค่มีไฟหรือไม่มีไฟ ถ้าต้องการค่าแรงดันให้ใช้มัลติมิเตอร์ (V)'
        : (ui.powered ? 'ไม่พบไฟที่จุดนี้' : 'หยุดจ่ายไฟอยู่ จึงไม่พบไฟ') + ' · ก่อนจับสายจริงควรยืนยันด้วยมัลติมิเตอร์อีกครั้ง')
        + ` (ติดเมื่อแรงดันเทียบดินเกินราว ${TESTER_V} V เป็นค่าที่ตั้งเอง)`;
      if (lv9) {
        const c = store.comp(pr.a.c), kind = c && termWorld(c, pr.a.t)?.kind;
        exp = explainTester({ powered: ui.powered, lit: pr.lit, kind });
        tutTouch(c, pr.a.t, kind, pr.lit);
      }
    }
    if (lv9 && !pr.a) exp = 'เริ่มจากขั้ว L ของเครื่องที่เสียตามใบแจ้งซ่อม ถ้าไม่ติด ให้แตะจุดที่ใกล้ตู้ขึ้นไปทีละจุด';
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
    // มัลติมิเตอร์: V = แรงดัน (เหมือนโวลต์มิเตอร์เดิม) · R = ความต้านทาน · beep = เสียงต่อเนื่อง (สองแบบหลังวัดได้เฉพาะจุดที่ไม่มีไฟ)
    const mm = editor.mmMode || 'V';
    pr.beep = false;
    if (!pr.a) { sub = 'คลิกขั้วแรก (สายวัดสีแดง)'; if (lv9) exp = mm === 'V' ? 'โหมด V: แตะสายวัดแดงที่ขั้ว L และสายวัดดำที่ขั้ว N ของเครื่องที่เสีย ถ้าได้ราว 220 V แปลว่าไฟมาถึงเครื่อง' : 'โหมดนี้วัดตอนไม่มีไฟ: กด "■ หยุดจ่ายไฟ" ก่อน แล้วแตะหัวและท้ายของสายเส้นที่สงสัย'; }
    else if (!pr.b) sub = `แดง: ${name(pr.a)} — คลิกขั้วที่สอง (สายวัดสีดำ)`;
    else if (mm === 'V') {
      if (!ui.powered) {
        big = '0.0 V';
        sub = `แดง: ${name(pr.a)} · ดำ: ${name(pr.b)} · หยุดจ่ายไฟอยู่ ไม่มีแรงดัน — กด "▶ จ่ายไฟ" เพื่อวัดค่าจริง`;
        if (lv9) exp = explainVolt({ powered: false });
      } else {
        const v = probeVoltage(sim, ref(pr.a), ref(pr.b));
        big = v === null ? 'OL' : `${v.toFixed(1)} V`;
        sub = `แดง: ${name(pr.a)} · ดำ: ${name(pr.b)}${v === null ? ' · จุดลอย ไม่ได้ต่อกับวงจร' : ''}`;
        if (lv9) exp = explainVolt({ powered: true, v, va: probeVoltage(sim, ref(pr.a), TRUE_EARTH), vb: probeVoltage(sim, ref(pr.b), TRUE_EARTH) });
      }
    } else {
      const ka = ref(pr.a), kb = ref(pr.b);
      const vs = ui.powered ? [probeVoltage(sim, ka, TRUE_EARTH), probeVoltage(sim, kb, TRUE_EARTH), probeVoltage(sim, ka, kb)] : [];
      if (vs.some((v) => v !== null && v > 50)) {
        big = 'มีไฟ!';
        sub = `แดง: ${name(pr.a)} · ดำ: ${name(pr.b)} · ห้ามวัดโอห์มหรือเสียงต่อเนื่องตอนมีไฟ (มิเตอร์อาจเสียหาย) — สับเบรกเกอร์ลง หรือกด "■ หยุดจ่ายไฟ" ก่อน`;
        if (lv9) exp = explainOhm({ live: true });
      } else {
        // คำนวณใหม่เฉพาะเมื่องานเปลี่ยน (sim ใหม่) หรือย้ายปลายวัด — กล่องผลวัดวาดใหม่ทุกครั้งที่ขยับเมาส์
        if (!(ohmCache && ohmCache.sim === sim && ohmCache.k === ka + '|' + kb)) ohmCache = { sim, k: ka + '|' + kb, ...ohmTest(store.doc, sim?.states || {}, ka, kb) };
        const { R, viaSupply } = ohmCache;
        const supNote = viaSupply ? ' · ค่านี้วัดผ่านหม้อแปลงของการไฟฟ้า เพราะเบรกเกอร์ยังสับขึ้น ให้สับเบรกเกอร์ของวงจรลงก่อนวัด' : '';
        big = !Number.isFinite(R) || R >= 20e6 ? 'OL' : R >= 1e6 ? `${(R / 1e6).toFixed(2)} MΩ` : R >= 1000 ? `${(R / 1000).toFixed(R >= 1e4 ? 1 : 2)} kΩ` : `${R.toFixed(R >= 100 ? 0 : R >= 10 ? 1 : 2)} Ω`;
        if (mm === 'beep') {
          pr.beep = Number.isFinite(R) && R <= BEEP_OHM;
          sub = `<b class="${pr.beep ? 'probe-ok' : 'probe-bad'}">${pr.beep ? 'ปี๊บ — ต่อถึงกัน' : 'เงียบ — ไม่ต่อถึงกัน'}</b> · แดง: ${name(pr.a)} · ดำ: ${name(pr.b)} (ดังเมื่อ ≤ ${BEEP_OHM} Ω เป็นค่าที่ตั้งเอง)${supNote}`;
          if (pr.beep && pr.beepKey !== ka + '|' + kb) beepSound();
        } else sub = `แดง: ${name(pr.a)} · ดำ: ${name(pr.b)}${big === 'OL' ? ' · ไม่ต่อถึงกัน (เกินช่วงวัด)' : ''} · ค่าหลอดและเครื่องใช้คิดจากกำลังไฟตอนทำงาน${supNote}`;
        pr.beepKey = pr.beep ? ka + '|' + kb : null;
        if (lv9) exp = explainOhm({ R, viaSupply, beepMode: mm === 'beep', beep: pr.beep });
      }
    }
    pr.text = pr.b ? big : '';
  }
  // ข้อความย่อยมาจากชื่ออุปกรณ์ที่ผู้ใช้ตั้งเอง: escape ก่อน แล้วคืนเฉพาะป้ายผ่าน/ไม่ผ่านที่โปรแกรมสร้าง
  const safe = sub.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/&lt;b class="(probe-ok|probe-bad)">/g, '<b class="$1">').replace(/&lt;\/b>/g, '</b>');
  const MM = [['V', 'V ~ แรงดัน'], ['R', 'Ω โอห์ม'], ['beep', '♪ ต่อเนื่อง']];
  const modes = pr.kind === 'volt' ? `<div class="mm-modes">${MM.map(([k, l]) => `<button class="tb ${(editor.mmMode || 'V') === k ? 'active' : ''}" data-mm="${k}">${l}</button>`).join('')}</div>` : '';
  el.innerHTML = `<div class="probe-title">${TITLE[pr.kind]}</div>${modes}
    <div class="probe-big">${big}</div><div class="probe-sub">${safe}</div>
    ${exp ? `<div class="probe-explain"><b>แปลผล:</b> ${exp.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>` : ''}
    <button class="tb" id="probe-close">ปิด (Esc)</button>`;
  $('#probe-close').onclick = () => editor.cancel();
  el.querySelectorAll('[data-mm]').forEach((b) => b.addEventListener('click', (e) => {
    e.currentTarget.blur();
    editor.mmMode = b.dataset.mm;
    refresh({ solve: false, save: false });
  }));
}

// ---------- วาดทุกส่วนใหม่ ----------
function refresh(opts = {}) {
  if (opts.solve !== false) simulate();
  const solarMode = isSolarMode(store.doc.mode);
  ui.solar = solarMode; ui.pvSun = solarMode ? docSun(store.doc) / 100 : 0;
  ui.pvSum = solarMode ? sim?.pv || null : null; ui.pvWait = ui.pv.wait;
  if (ui.palSolar !== solarMode) { // แถบอุปกรณ์: อินเวอร์เตอร์แสดงเฉพาะโหมดโซล่าเซลล์
    ui.palSolar = solarMode;
    buildPalette($('#palette'), pickPalette, { solar: solarMode });
    document.body.classList.toggle('solar-mode', solarMode);
  }
  ui.hideFaults = store.doc.mode === 'lv9'; // ด่านหาจุดเสีย: ไม่วงขั้วที่หลวมในกล่องพักสาย
  ui.hlSet = hlSetOf(ui.hl);
  applyView();
  updateProbe();
  renderBoard(layers, store, sim, ui);
  renderOverlay(overlayLayer, store, editor);
  renderTouchbar();
  renderProperties($('#props'), store, sim, actions);
  renderMission();
  const mark0 = String(ui.tutMark || '');
  renderTutorial();
  if (String(ui.tutMark || '') !== mark0) renderBoard(layers, store, sim, ui); // วงกลมชี้ของโหมดสอนเปลี่ยนที่
  if (tab === 'ls') renderLoadSchedule($('#ls-view'), store, sim);
  $('#btn-clamp').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'clamp');
  $('#btn-volt').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'volt');
  $('#btn-insul').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'insul');
  $('#btn-earth').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'earth');
  $('#btn-tester').classList.toggle('active', editor.mode === 'probe' && editor.probe?.kind === 'tester');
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
    } else if (def.toggle === 'motion') {
      // จำลองคนเดินผ่าน (ไม่บันทึกในไฟล์ ไม่ย้อนด้วย Ctrl+Z) · คลิกซ้ำระหว่างนับ = เริ่มนับใหม่
      ui.motion.set(c.id, Number(c.props.hold) || MOTION_HOLD);
      addLog(`${c.label} ตรวจพบคนเดินผ่าน`);
      refresh({ save: false });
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
  pointFault: (t) => pointFault(t),
  cursor: (p) => { $('#coords').textContent = `x ${p[0] / 20} · y ${p[1] / 20}`; },
});

function pickPalette(type, preset) { editor.startPlace(type, preset); if (panels.drawer()) panels.close(); }
ui.palSolar = isSolarMode(store.doc.mode);
buildPalette($('#palette'), pickPalette, { solar: ui.palSolar });
document.body.classList.toggle('solar-mode', ui.palSolar);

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
  newSandbox(store); editor.cancel(); ui.mission = null; ui.motion.clear(); resetPV(); setPower(false, { quiet: true }); modeSel.value = 'sandbox'; refresh(); addLog('เริ่มกระดาน Sandbox ใหม่ (ยังไม่จ่ายไฟ)');
});
$('#btn-power').addEventListener('click', (e) => { e.currentTarget.blur(); setPower(!ui.powered); });
$('#btn-export').addEventListener('click', (e) => {
  e.currentTarget.blur();
  if (isGradedMode(store.doc.mode)) { openSubmitDialog(); return; } // ด่าน 1–9: ถามชื่อ รหัส กลุ่มเรียน ก่อนส่งออก
  exportJSON(store); status('ดาวน์โหลดไฟล์ .json แล้ว');
});

// ---------- ส่งงาน: กรอกชื่อผู้ส่งก่อนดาวน์โหลดไฟล์ (เฉพาะด่าน 1–9) ----------
function openSubmitDialog() {
  if ($('#submit-dlg')) return;
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const st = cleanStudent(store.doc.student);
  const back = document.createElement('div');
  back.id = 'submit-dlg'; back.className = 'modal-back';
  back.innerHTML = `<form class="modal" role="dialog" aria-modal="true" aria-labelledby="submit-title">
    <div class="modal-title" id="submit-title">ส่งงานให้อาจารย์ · ${esc(modeById(store.doc.mode).name)}</div>
    <div class="note">ชื่อที่กรอกจะอยู่ในไฟล์งาน แล้วนำไฟล์ที่ดาวน์โหลดได้ส่งอาจารย์ตามช่องทางที่อาจารย์กำหนด · ถ้าเครื่องนี้มีชื่อคนก่อนค้างอยู่ ให้แก้เป็นชื่อของตัวเอง</div>
    <label>ชื่อ-นามสกุล <input name="name" required maxlength="80" autocomplete="off" value="${esc(st.name)}"></label>
    <label>รหัสนักศึกษา <input name="id" required maxlength="30" autocomplete="off" value="${esc(st.id)}"></label>
    <label>กลุ่มเรียน (ไม่บังคับ) <input name="group" maxlength="30" autocomplete="off" value="${esc(st.group)}"></label>
    <div class="btn-row"><button type="submit" class="btn primary">ดาวน์โหลดไฟล์ส่งงาน</button><button type="button" class="btn" data-x>ยกเลิก</button></div>
  </form>`;
  document.body.appendChild(back);
  const form = back.querySelector('form');
  const close = () => { back.remove(); document.removeEventListener('keydown', onEsc, true); };
  const onEsc = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onEsc, true);
  back.addEventListener('pointerdown', (e) => { if (e.target === back) close(); });
  back.querySelector('[data-x]').addEventListener('click', close);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const who = cleanStudent({ name: f.get('name'), id: f.get('id'), group: f.get('group') });
    if (!who.name || !who.id) { status('กรอกชื่อและรหัสนักศึกษาก่อน', 'warn'); return; }
    setStudent(store.doc, who);
    const name = exportFileName(store.doc);
    exportJSON(store, name);
    close();
    refresh({ solve: false });
    addLog(`ส่งออกไฟล์ส่งงาน ${name}`);
    status(`ดาวน์โหลด ${name} แล้ว — ส่งไฟล์นี้ให้อาจารย์`);
  });
  setTimeout(() => form.querySelector(st.name ? '[name=id]' : '[name=name]').focus(), 0);
}

// ---------- แท็บรวมผล (อาจารย์): ตรวจไฟล์ส่งงานทั้งห้องใหม่จากสาย ไม่แตะกระดานที่เปิดอยู่ ----------
let gradeRows = [];
const GRADE_MAX_BYTES = 5e6;
function renderGrade() {
  const el = $('#grade-view');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const rows = sortResults(gradeRows), dup = duplicateKeys(rows);
  const when = (iso) => { const d = new Date(iso); return iso && !Number.isNaN(d.getTime()) ? d.toLocaleString('th-TH', { hour12: false }) : '-'; };
  const okN = rows.filter((r) => !r.error).length;
  el.innerHTML = `<div class="grade-wrap">
    <h3>รวมผลคะแนน (สำหรับอาจารย์)</h3>
    <div class="phase-note">เลือกไฟล์ .json ที่นักศึกษาส่งมา เลือกหลายไฟล์พร้อมกันได้ และเพิ่มทีละชุดได้ · โปรแกรมตรวจคำตอบใหม่จากสายในแต่ละไฟล์ ไม่ใช้ผลที่นักศึกษาเห็นบนจอ · ไฟล์อ่านในเครื่องนี้เท่านั้น ไม่ส่งขึ้นอินเทอร์เน็ต · งานบนกระดานไม่เปลี่ยน
      <br><b>ข้อจำกัด:</b> กันการลอกไฟล์เพื่อนแล้วเปลี่ยนชื่อไม่ได้ · เวลาส่งออกมาจากนาฬิกาเครื่องนักศึกษา · ด่าน 9 ข้อ "ชี้จุดเสียเจอครบ" และจำนวนชี้ผิด/คำใบ้ อ่านจากไฟล์ จึงแก้ไฟล์ได้ ส่วนข้ออื่นตรวจจากสายจริง · ตารางนี้ไม่บันทึก ปิดหน้าเว็บแล้วหาย ให้ดาวน์โหลด CSV เก็บไว้</div>
    <div class="btn-row"><button class="btn primary" id="grade-pick">เลือกไฟล์ .json</button><button class="btn" id="grade-csv" ${rows.length ? '' : 'disabled'}>ดาวน์โหลด CSV (Excel)</button><button class="btn" id="grade-clear" ${rows.length ? '' : 'disabled'}>ล้างตาราง</button><input type="file" id="grade-files" accept=".json,application/json" multiple hidden></div>
    ${rows.length ? `<div class="note">ทั้งหมด ${rows.length} ไฟล์ · ตรวจได้ ${okN} · ผ่านครบ ${rows.filter((r) => !r.error && r.total && r.pass === r.total).length}${dup.size ? ` · <b class="warn-txt2">มีรหัสเดียวกันส่งด่านเดียวกันซ้ำ ${dup.size} คน</b>` : ''}</div>
    <table class="ls grade"><thead><tr><th>ชื่อ</th><th>รหัส</th><th>กลุ่ม</th><th>ด่าน</th><th>ผ่าน</th><th>ด่าน 9</th><th>ส่งออกเมื่อ</th><th>ไฟล์</th><th>รายละเอียด</th></tr></thead><tbody>
    ${rows.map((r) => {
      const l9 = r.lv9 ? `เลข ${esc(r.lv9.seed)} · ${esc(r.lv9.level)}<br>เจอ ${r.lv9.found}/${r.lv9.faults} · ชี้ผิด ${r.lv9.wrong} · คำใบ้ ${r.lv9.hints}` : '';
      const full = !r.error && r.total && r.pass === r.total;
      const d = dup.has(r.id + '|' + r.mode) ? ' <span class="tag-dup">ส่งซ้ำ</span>' : '';
      return `<tr class="${r.error ? 'err' : full ? 'full' : ''}"><td>${esc(r.name) || '<span class="muted">ไม่ระบุชื่อ</span>'}</td><td>${esc(r.id) || '-'}${d}</td><td>${esc(r.group) || '-'}</td><td>${esc(r.modeName) || '-'}</td>
        <td class="num">${r.error ? '-' : `<b>${r.pass}/${r.total}</b>`}</td><td>${l9}</td><td>${esc(when(r.exportedAt))}</td><td class="muted">${esc(r.file)}</td>
        <td>${r.error ? `<span class="bad-txt">${esc(r.error)}</span>` : `<details><summary>${full ? 'ผ่านครบ' : `ไม่ผ่าน ${r.total - r.pass} ข้อ`}</summary><ol>${r.items.map((x) => `<li class="${x.ok ? 'ok' : 'bad'}">${x.ok ? '✓' : '✗'} ${esc(x.text)}</li>`).join('')}</ol></details>`}</td></tr>`;
    }).join('')}</tbody></table>` : '<div class="note">ยังไม่ได้เลือกไฟล์</div>'}
  </div>`;
  const inp = $('#grade-files');
  $('#grade-pick').onclick = (e) => { e.currentTarget.blur(); inp.click(); };
  inp.onchange = async () => {
    const files = [...inp.files]; inp.value = '';
    for (const f of files) {
      if (f.size > GRADE_MAX_BYTES) { gradeRows.push({ file: f.name, name: '', id: '', group: '', mode: '', modeName: '', items: [], pass: 0, total: 0, exportedAt: '', lv9: null, error: 'ไฟล์ใหญ่เกิน 5 MB' }); continue; }
      let raw = null;
      try { raw = JSON.parse(await f.text()); } catch { gradeRows.push({ file: f.name, name: '', id: '', group: '', mode: '', modeName: '', items: [], pass: 0, total: 0, exportedAt: '', lv9: null, error: 'ไฟล์นี้ไม่ใช่ไฟล์ .json ของโปรแกรม' }); continue; }
      gradeRows.push(gradeDoc(raw, f.name));
    }
    if (files.length) addLog(`รวมผล: ตรวจไฟล์ส่งงาน ${files.length} ไฟล์`);
    renderGrade();
  };
  $('#grade-csv').onclick = (e) => {
    e.currentTarget.blur();
    const d = new Date(), st = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
    downloadText(toCSV(sortResults(gradeRows)), `electrisim-ผลคะแนน-${st}.csv`, 'text/csv;charset=utf-8');
    status('ดาวน์โหลดไฟล์ CSV แล้ว — เปิดด้วย Excel ได้');
  };
  $('#grade-clear').onclick = (e) => { e.currentTarget.blur(); if (confirm('ล้างตารางรวมผล? (ไฟล์ของนักศึกษาไม่หาย)')) { gradeRows = []; renderGrade(); } };
}
$('#btn-import').addEventListener('click', () => $('#file-import').click());
$('#file-import').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const doc = await importJSON(f);
    store.replaceDoc(doc); migrateDoc(); editor.cancel(); ui.mission = null; ui.motion.clear(); resetPV(); setPower(false, { quiet: true }); modeSel.value = modeById(store.doc.mode).id; fitView(); refresh();
    addLog(`นำเข้าไฟล์ ${f.name} (ยังไม่จ่ายไฟ)`); status('นำเข้าไฟล์เรียบร้อย — กด "▶ จ่ายไฟ" (P) เมื่อพร้อมทดสอบ');
  } catch (err) { toast('นำเข้าไม่ได้: ' + err.message, 'danger'); }
});
$('#btn-clamp').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'clamp' ? editor.cancel() : editor.startProbe('clamp')));
$('#btn-volt').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'volt' ? editor.cancel() : editor.startProbe('volt')));
$('#btn-insul').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'insul' ? editor.cancel() : editor.startProbe('insul')));
$('#btn-tester').addEventListener('click', () => (editor.mode === 'probe' && editor.probe.kind === 'tester' ? editor.cancel() : editor.startProbe('tester')));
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
function startMode(id, opts = {}) {
  setupMode(store, id, opts);
  modeSel.value = modeById(id).id;
  editor.cancel(); ui.mission = null; ui.motion.clear(); ui.hl = null; ui.tut = {}; resetPV(); setPower(false, { quiet: true });
  fitView(); refresh();
  addLog(`เริ่ม ${modeById(id).name} (ยังไม่จ่ายไฟ)`);
  status(id === 'sandbox' ? 'พร้อมใช้งาน — เลือกอุปกรณ์จากแถบซ้ายเพื่อวางบนกระดาน · ต่อเสร็จแล้วกด "▶ จ่ายไฟ" (P)'
    : id === 'solar' ? (opts.answer ? 'นี่คือเฉลยที่ต่อสายครบแล้ว — กด "▶ จ่ายไฟ" (P) แล้วลองเลื่อนแสงแดดที่แผงด้านขวา' : 'วางอุปกรณ์ไว้ให้แล้ว เดินสายให้ครบ แล้วกด "▶ จ่ายไฟ" (P) · ดูวิธีที่แผงด้านขวา')
    : id === 'solarws' ? 'วางอุปกรณ์ไว้ให้แล้ว เดินสายตามใบงาน แล้วกด "▶ จ่ายไฟ" (P) · ใบงานและตารางบันทึกค่าอยู่ที่แผงด้านขวา'
    : id === 'lv9' ? 'อ่านใบแจ้งซ่อมที่แผงด้านขวา แล้วใช้ไขควงหรือมัลติมิเตอร์หาจุดเสีย · ครั้งแรกลองกดปุ่ม "โหมดสอน"'
      : 'อ่านโจทย์ที่แผงด้านขวา ต่อสายแล้วกด "▶ จ่ายไฟ" (P) เพื่อทดสอบ และกด "ตรวจคำตอบ" เมื่อทำเสร็จ');
}

// ---------- แผงโจทย์ (ด่าน 1–5) ----------
function renderMission() {
  const el = $('#mission');
  const mode = modeById(store.doc.mode);
  if (mode.id === 'sandbox') { el.hidden = true; delete el.dataset.pv; panels.label(); return; }
  el.hidden = false; panels.label();
  if (isSolarMode(mode.id)) return renderSolarPanel(el, mode);
  delete el.dataset.pv;
  const m = ui.mission?.mode === mode.id ? ui.mission : null;
  const pass = m && m.results.length && m.results.every((r) => r.ok);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  el.innerHTML = `<div class="panel-title">โจทย์</div><div class="mission-body">
    <div class="mission-name">${esc(mode.name)}</div>
    <ol class="brief">${mode.brief.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>
    ${mode.id === 'lv9' ? lv9Box(esc) : ''}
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
  $('#btn-restart').onclick = () => { if (confirm('เริ่มด่านนี้ใหม่? งานที่ทำไว้จะหายไป')) startMode(mode.id, mode.id === 'lv9' ? lv9Opts() : {}); };
  if (mode.id === 'lv9') {
    const lvSel = () => lv9Level($('#lv9-level')?.value) ?? 1;
    const go = (seed) => { const lv = lvSel(); if (confirm(`เริ่มโจทย์เลข ${seed} ระดับ${LV9_LEVELS[lv]}? งานในด่านนี้จะหายไป`)) startMode('lv9', { seed, level: lv }); };
    const lsel = $('#lv9-level');
    if (lsel) lsel.onchange = (e) => { e.currentTarget.blur(); const L = store.doc.lv9; go(L && !L.tutorial ? L.seed : 1 + Math.floor(Math.random() * LV9_SEED_MAX)); if (store.doc.lv9 && lv9Level(lsel.value) !== (store.doc.lv9.level ?? null)) renderMission(); };
    el.querySelectorAll('.lv9-ticket li[data-circ]').forEach((li) => li.addEventListener('click', () => { ui.hl = ui.hl === li.dataset.circ ? null : li.dataset.circ; refresh({ solve: false, save: false }); }));
    const hlOff = $('#lv9-hloff'); if (hlOff) hlOff.onclick = () => { ui.hl = null; refresh({ solve: false, save: false }); };
    el.querySelectorAll('.lv9-tutgo').forEach((b) => b.addEventListener('click', (e) => { e.currentTarget.blur(); if (confirm('เริ่มโหมดสอน? โปรแกรมจะพาหาจุดเสีย 1 จุดทีละขั้น (งานในด่านนี้จะถูกแทนที่)')) startMode('lv9', { tutorial: true }); }));
    const later = $('#lv9-tutlater'); if (later) later.onclick = () => { tutSeen(true); renderMission(); };
    $('#lv9-go').onclick = () => { const s = lv9Seed($('#lv9-seed').value); if (!s) { status(`ใส่เลขโจทย์ 1–${LV9_SEED_MAX}`, 'warn'); return; } go(s); };
    $('#lv9-rand').onclick = () => go(1 + Math.floor(Math.random() * LV9_SEED_MAX));
    $('#lv9-hint').onclick = (e) => { e.currentTarget.blur(); askHint(); };
    $('#lv9-point').onclick = (e) => { e.currentTarget.blur(); if (editor.mode === 'probe' && editor.probe?.kind === 'point') editor.cancel(); else editor.startProbe('point'); };
  }
}

// ---------- แผงโหมดโซล่าเซลล์ (โหมดอิสระ ไม่มีปุ่มตรวจคำตอบ) และใบงานโซล่าเซลล์ (มีปุ่มตรวจคำตอบ) ----------
// สร้างครั้งเดียวต่อโหมด แล้วอัปเดตเฉพาะตัวเลข (กันแถบเลื่อนหลุดขณะลาก และช่องที่กำลังพิมพ์ไม่หาย)
function renderSolarPanel(el, mode) {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  if (mode.id === 'solarws') return renderSolarWs(el, mode, esc);
  if (el.dataset.pv !== '1') {
    el.dataset.pv = '1';
    el.innerHTML = `<div class="panel-title">โจทย์</div><div class="mission-body">
      <div class="mission-name">${esc(mode.name)}</div>
      <ol class="brief">${mode.brief.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>
      <div class="pv-box">
        <label class="pv-sun" title="แสงแดดที่ตกบนแผง (0% = กลางคืน)">☀ แสงแดด <input type="range" id="pv-sun" min="0" max="100" step="5"> <b id="pv-sun-txt"></b></label>
        <div class="btn-row"><button class="btn" id="pv-grid"></button></div>
        <div class="pv-read" id="pv-read"></div>
      </div>
      <details class="pv-try" open><summary>ลองทำ 5 อย่าง</summary><ol>
        <li>เลื่อนแสงแดดขึ้นช้า ๆ ดูมิเตอร์เปลี่ยนจาก "ซื้อไฟ" เป็น "ขายคืน"</li>
        <li>ตั้งแสงแดด 70% แล้วสับ C3 (แอร์) ลง ดูมิเตอร์ขายไฟคืน จากนั้นสับขึ้นเพื่อเปิดแอร์ ดูมิเตอร์กลับมาซื้อไฟ</li>
        <li>กด "ทำให้ไฟการไฟฟ้าดับ" อินเวอร์เตอร์หยุดทันทีแม้มีแดด · กดให้ไฟกลับมา แล้วดูอินเวอร์เตอร์นับถอยหลัง ${PV_RECONNECT_S} วินาทีก่อนจ่าย</li>
        <li>สับเมน MB1 ลง แล้วใช้ไขควงเช็คไฟ (T) แตะขั้ว L ของเต้ารับ P1 · จากนั้นตั้ง "ระบบกันไฟย้อน" ของ INV1 เป็น "เสีย" แล้วแตะซ้ำ ไขควงจะติด จึงต้องสับ C4 ของอินเวอร์เตอร์ลงด้วยทุกครั้งก่อนทำงาน</li>
        <li>สลับปลายสายแผง (+ ไป PV−, − ไป PV+) ดูอินเวอร์เตอร์ขึ้น "แผงสลับขั้ว" และหยุดจ่าย แล้วต่อกลับให้ถูก · ถอดสายแผงออกเส้นหนึ่ง อินเวอร์เตอร์ก็หยุดจ่ายเช่นกัน</li>
      </ol></details>
      <div class="btn-row"><button class="btn" id="pv-answer">ดูเฉลย</button><button class="btn" id="btn-restart">เริ่มใหม่</button></div>
      <div class="note small-note">${esc(SOLAR_NOTE)}</div>
    </div>`;
    $('#pv-sun').addEventListener('input', (e) => { store.doc.sun = Number(e.target.value); refresh(); });
    $('#pv-sun').addEventListener('change', (e) => e.currentTarget.blur());
    $('#pv-grid').onclick = (e) => {
      e.currentTarget.blur();
      ui.pv.gridDown = !ui.pv.gridDown;
      addLog(ui.pv.gridDown ? 'จำลองไฟการไฟฟ้าดับ' : 'ไฟการไฟฟ้ากลับมาแล้ว', ui.pv.gridDown ? 'warn' : '');
      refresh({ save: false });
    };
    $('#pv-answer').onclick = () => { if (confirm('ดูเฉลย? โปรแกรมจะโหลดบ้านที่ต่อสายครบแล้ว งานบนกระดานตอนนี้จะถูกแทนที่ (กด "ส่งออก" เก็บไว้ก่อนได้)')) startMode('solar', { answer: true }); };
    $('#btn-restart').onclick = () => { if (confirm('เริ่มใหม่? กระดานจะกลับเป็นอุปกรณ์ที่ยังไม่เดินสาย งานที่ทำไว้จะหายไป')) startMode('solar'); };
  }
  pvControls();
}
// แถบแสงแดด ปุ่มไฟการไฟฟ้าดับ และตัวเลขผลิต/ใช้/ซื้อขาย (ใช้ทั้ง 2 โหมด)
const PV_BOX = `<div class="pv-box">
        <label class="pv-sun" title="แสงแดดที่ตกบนแผง (0% = กลางคืน)">☀ แสงแดด <input type="range" id="pv-sun" min="0" max="100" step="5"> <b id="pv-sun-txt"></b></label>
        <div class="btn-row"><button class="btn" id="pv-grid"></button></div>
        <div class="pv-read" id="pv-read"></div>
      </div>`;
function pvBind() {
  $('#pv-sun').addEventListener('input', (e) => { store.doc.sun = Number(e.target.value); refresh(); });
  $('#pv-sun').addEventListener('change', (e) => e.currentTarget.blur());
  $('#pv-grid').onclick = (e) => {
    e.currentTarget.blur();
    ui.pv.gridDown = !ui.pv.gridDown;
    addLog(ui.pv.gridDown ? 'จำลองไฟการไฟฟ้าดับ' : 'ไฟการไฟฟ้ากลับมาแล้ว', ui.pv.gridDown ? 'warn' : '');
    refresh({ save: false });
  };
}
function pvControls() {
  const sun = docSun(store.doc), inp = $('#pv-sun');
  if (document.activeElement !== inp) inp.value = String(sun);
  $('#pv-sun-txt').textContent = sun + '%';
  const gb = $('#pv-grid');
  gb.textContent = ui.pv.gridDown ? '↺ ให้ไฟการไฟฟ้ากลับมา' : '⚡ ทำให้ไฟการไฟฟ้าดับ';
  gb.classList.toggle('pv-grid-down', ui.pv.gridDown);
  pvReadout();
}
function pvReadout() {
  const el = $('#pv-read'); if (!el || !isSolarMode(store.doc.mode)) return;
  const kw = (w) => (w / 1000).toFixed(2) + ' kW';
  const pv = sim?.pv;
  if (!ui.powered) { el.innerHTML = 'ยังไม่จ่ายไฟ — กด "▶ จ่ายไฟ" (P) เพื่อดูการผลิตและซื้อ/ขายไฟ'; return; }
  if (!pv) { el.innerHTML = 'ยังไม่มีอินเวอร์เตอร์บนกระดาน — วางจากแถบอุปกรณ์ กลุ่ม "โซล่าเซลล์"'; return; }
  const waits = [...ui.pv.wait.entries()].map(([id, t]) => `${store.comp(id)?.label || id} รอต่อกลับอีก ${Math.ceil(t)} วินาที`);
  const net = pv.gridDown ? '<span class="pv-net down">ไฟการไฟฟ้าดับ — มิเตอร์ไม่มีไฟ</span>'
    : pv.sell > 0 ? `<span class="pv-net sell">ขายไฟคืน ${kw(pv.sell)}</span>` : pv.buy > 0 ? `<span class="pv-net buy">ซื้อไฟ ${kw(pv.buy)}</span>` : '<span class="pv-net">ไม่ซื้อไม่ขาย</span>';
  el.innerHTML = `ผลิตจากโซล่า <b>${kw(pv.gen)}</b> · ใช้ในบ้าน <b>${kw(pv.use)}</b><br>มิเตอร์: ${net}${waits.length ? `<br><small>${waits.join(' · ')}</small>` : ''}`;
}

// ใบงานโซล่าเซลล์: แผงควบคุมเดียวกับโหมดอิสระ + ตารางบันทึกค่า (ส่วน ค) + ข้อเลือกตอบ (ส่วน ง) + ปุ่มตรวจคำตอบ
// ไม่มีปุ่ม "ดูเฉลย" · คำตอบเก็บใน doc.solarWs (บันทึกอัตโนมัติและอยู่ในไฟล์ส่งงาน) · Ctrl+Z ไม่ย้อนคำตอบ
const WS_LETTER = { a: 'ก', b: 'ข', c: 'ค', d: 'ง' };
function wsDoc() { store.doc.solarWs = cleanWs(store.doc.solarWs); return store.doc.solarWs; }
function renderSolarWs(el, mode, esc) {
  if (el.dataset.pv !== 'ws') {
    el.dataset.pv = 'ws'; delete el.dataset.wsAt;
    const dirOpts = `<option value="">เลือก</option>${Object.entries(WS_DIRS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}`;
    el.innerHTML = `<div class="panel-title">โจทย์</div><div class="mission-body">
      <div class="mission-name">${esc(mode.name)}</div>
      <ol class="brief">${mode.brief.map((b) => `<li>${esc(b)}</li>`).join('')}</ol>
      ${PV_BOX}
      <div class="ws-sec"><div class="ws-h">ส่วน ค ตารางบันทึกค่า (kW)</div>
        <table class="ws-table"><thead><tr><th>สภาพ</th><th>ผลิต</th><th>ใช้ในบ้าน</th><th>มิเตอร์</th></tr></thead><tbody>
        ${WS_ROWS.map((r, i) => `<tr><td><b>${i + 1}.</b> แดด ${r.sun}%<br><small>${r.ac ? 'เปิดแอร์' : 'ปิดแอร์'}</small></td>
          <td><input data-ws="${r.id}.gen" inputmode="decimal" maxlength="8" aria-label="แถว ${i + 1} ผลิต kW"></td>
          <td><input data-ws="${r.id}.use" inputmode="decimal" maxlength="8" aria-label="แถว ${i + 1} ใช้ในบ้าน kW"></td>
          <td><select data-ws="${r.id}.dir" aria-label="แถว ${i + 1} มิเตอร์">${dirOpts}</select><input data-ws="${r.id}.kw" inputmode="decimal" maxlength="8" aria-label="แถว ${i + 1} ค่าที่มิเตอร์ kW"></td></tr>`).join('')}
        </tbody></table>
        <div class="note small-note">ทุกแถว: เปิดไฟ H1 (S1) เสียบเครื่อง 1000 W ที่ P1 · เปลี่ยนแดดแล้วรออินเวอร์เตอร์ต่อกลับก่อนอ่าน</div>
      </div>
      <div class="ws-sec"><div class="ws-h">ส่วน ง เลือกตอบ</div>
        ${WS_MC.map((q, i) => `<div class="ws-q"><div class="ws-qt">${i + 1}. ${esc(q.text)}</div>
          ${Object.entries(q.choices).map(([k, v]) => `<label><input type="radio" name="ws-${q.id}" value="${k}" data-wsq="${q.id}"> ${WS_LETTER[k]}. ${esc(v)}</label>`).join('')}</div>`).join('')}
      </div>
      <div class="btn-row"><button class="btn primary" id="btn-check">ตรวจคำตอบ</button><button class="btn" id="btn-restart">เริ่มใหม่</button></div>
      <div id="ws-results"></div>
      <div class="note small-note">${esc(SOLAR_NOTE)}</div>
    </div>`;
    pvBind();
    el.querySelectorAll('[data-ws]').forEach((inp) => {
      const save = (e) => {
        const [row, f] = e.currentTarget.dataset.ws.split('.');
        const ws = wsDoc(); ws.rows[row][f] = e.currentTarget.value; store.doc.solarWs = cleanWs(ws);
        autosave(store);
      };
      inp.addEventListener(inp.tagName === 'SELECT' ? 'change' : 'input', save);
      if (inp.tagName === 'SELECT') inp.addEventListener('change', (e) => e.currentTarget.blur());
    });
    el.querySelectorAll('[data-wsq]').forEach((inp) => inp.addEventListener('change', (e) => {
      const ws = wsDoc(); ws.mc[e.currentTarget.dataset.wsq] = e.currentTarget.value; store.doc.solarWs = cleanWs(ws);
      e.currentTarget.blur(); autosave(store);
    }));
    $('#btn-check').onclick = (e) => {
      e.currentTarget.blur();
      const results = checkMode(store.doc, mode.id);
      ui.mission = { mode: mode.id, results, at: new Date().toLocaleTimeString('th-TH', { hour12: false }) };
      const ok = results.filter((r) => r.ok).length;
      addLog(`ตรวจคำตอบ ${mode.name}: ผ่าน ${ok}/${results.length} ข้อ`, ok === results.length ? '' : 'warn');
      renderMission();
    };
    $('#btn-restart').onclick = () => { if (confirm('เริ่มใหม่? กระดานจะกลับเป็นอุปกรณ์ที่ยังไม่เดินสาย และคำตอบในตารางกับข้อเลือกตอบจะหายไป')) startMode('solarws'); };
  }
  // ช่องคำตอบ: แสดงค่าจากงาน (หลังนำเข้าไฟล์/เริ่มใหม่) ยกเว้นช่องที่กำลังพิมพ์
  const ws = cleanWs(store.doc.solarWs);
  el.querySelectorAll('[data-ws]').forEach((inp) => {
    if (document.activeElement === inp) return;
    const [row, f] = inp.dataset.ws.split('.'); const v = ws.rows[row][f];
    if (inp.value !== v) inp.value = v;
  });
  el.querySelectorAll('[data-wsq]').forEach((inp) => { inp.checked = ws.mc[inp.dataset.wsq] === inp.value; });
  // ผลตรวจ: วาดใหม่เมื่อกดตรวจหรือเริ่มใหม่เท่านั้น
  const m = ui.mission?.mode === mode.id ? ui.mission : null;
  const mark = m ? m.at + ':' + m.results.length : '';
  if (el.dataset.wsAt !== mark) {
    el.dataset.wsAt = mark;
    const pass = m && m.results.length && m.results.every((r) => r.ok);
    $('#ws-results').innerHTML = m ? `${pass ? '<div class="pass-banner">ผ่านใบงาน! ทุกข้อถูกต้อง</div>' : `<div class="note small-note">ผ่าน ${m.results.filter((r) => r.ok).length}/${m.results.length} ข้อ</div>`}
      <ul class="results">${m.results.map((r) => `<li class="${r.ok ? 'ok' : 'bad'}"><span>${r.ok ? '✓' : '✗'}</span><div>${esc(r.text)}${r.hint ? `<small>${esc(r.hint)}</small>` : ''}</div></li>`).join('')}</ul>
      <div class="note small-note">ตรวจเมื่อ ${m.at} · แก้แล้วกดตรวจใหม่ได้</div>` : '<div class="note small-note">โปรแกรมจะลองสับสวิตช์ เปลี่ยนแสงแดด และทำให้ไฟการไฟฟ้าดับบนสำเนาของงาน แล้วตรวจจากพฤติกรรม</div>';
  }
  pvControls();
}

// ด่าน 9: ใบแจ้งซ่อม ตัวนับ ปุ่มชี้จุดเสีย/ขอคำใบ้ ขั้นตอนแนะนำ และเลขโจทย์
function lv9Box(esc) {
  const L = store.doc.lv9;
  if (!L) return '<div class="warn-box">ไม่พบข้อมูลโจทย์ — กด "สุ่มโจทย์ใหม่"</div><div class="btn-row"><button class="btn" id="lv9-rand">สุ่มโจทย์ใหม่</button><input id="lv9-seed" hidden><button id="lv9-go" hidden></button><button id="lv9-point" hidden></button><button id="lv9-hint" hidden></button></div>';
  const found = L.faults.filter((f) => L.found.includes(f.id));
  const pointing = editor.mode === 'probe' && editor.probe?.kind === 'point';
  // ข้อในใบแจ้งซ่อม: อาการ 1 ข้อต่อ 1 วงจร (แตะแล้วเน้นวงจรนั้นบนกระดาน)
  const items = []; for (const f of L.faults) if (f.symptom && !items.some((x) => x.t === f.symptom)) items.push({ t: f.symptom, c: f.circuit });
  const hasTicket = L.faults.some((f) => 'symptom' in f || f.circuit);
  const hints = (L.hinted || []).map((id) => L.faults.find((f) => f.id === id)).filter(Boolean);
  const done = found.length === L.faults.length;
  const lvTxt = L.tutorial ? 'โหมดสอน' : `โจทย์เลข ${esc(L.seed)}${L.level ? ` · ระดับ${esc(LV9_LEVELS[L.level].split(' ')[0])}` : ''}`;
  const tutBtn = '<button class="btn lv9-tutgo">โหมดสอน</button>';
  const first = !L.tutorial && !tutSeen() ? `<div class="lv9-first"><b>เปิดด่านนี้ครั้งแรก?</b> ลองโหมดสอนก่อน โปรแกรมจะพาหาจุดเสีย 1 จุดทีละขั้น มีลูกศรชี้ว่าต้องกดอะไร
      <div class="btn-row"><button class="btn primary lv9-tutgo">เริ่มโหมดสอน</button><button class="btn" id="lv9-tutlater">ไม่ต้อง ทำเองได้</button></div></div>` : '';
  const lvOpts = (L.level ? '' : '<option value="" selected>แบบเดิม (2–3 จุด)</option>') + [1, 2, 3].map((n) => `<option value="${n}" ${L.level === n && !L.tutorial ? 'selected' : ''}>${LV9_LEVELS[n]}</option>`).join('');
  return `<div class="lv9-box">
    ${first}
    <div class="lv9-ticket"><div class="lv9-h">ใบแจ้งซ่อม · ${lvTxt}${ui.hl ? '<button class="lv9-hloff" id="lv9-hloff" title="เลิกเน้นวงจร">เลิกเน้น ✕</button>' : ''}</div>
      ${hasTicket ? `<ol>${items.map((x) => `<li data-circ="${esc(x.c)}" class="${ui.hl === x.c ? 'on' : ''}" title="แตะเพื่อเน้นวงจรนี้บนกระดาน">${esc(x.t)}</li>`).join('')}<li class="handover">${esc(LV9_HANDOVER)}</li></ol>
        ${items.length ? '<div class="lv9-tip">แตะข้อที่ขีดเส้นใต้ กระดานจะเน้นวงจรนั้นให้</div>' : ''}`
        : '<div class="note">โจทย์นี้สร้างก่อนมีใบแจ้งซ่อม — กด "เริ่มด่านนี้ใหม่" เพื่อดูใบแจ้งซ่อม</div>'}</div>
    <div class="lv9-count ${done ? 'done' : ''}"><b>เจอแล้ว ${found.length} จาก ${L.faults.length} จุด</b><span>ชี้ผิด ${Number(L.wrong) || 0} ครั้ง · ขอคำใบ้ ${Number(L.hints) || 0} ครั้ง</span></div>
    <div class="btn-row lv9-acts"><button class="btn ${pointing ? 'primary' : ''} lv9-point" id="lv9-point">${pointing ? 'เลิกชี้จุดเสีย (Esc)' : 'ชี้จุดเสีย'}</button><button class="btn" id="lv9-hint" ${done ? 'disabled' : ''}>ขอคำใบ้</button></div>
    ${hints.length ? `<ul class="lv9-hints">${hints.map((f) => `<li>คำใบ้: จุดเสียจุดหนึ่งอยู่ใน${esc(LV9_CIRCUITS[f.circuit] || 'วงจรหนึ่ง')}${L.found.includes(f.id) ? ' (เจอแล้ว)' : ''}</li>`).join('')}</ul>` : ''}
    ${found.length ? `<ul class="results">${found.map((f) => `<li class="ok"><span>✓</span><div>${esc(f.text)}</div></li>`).join('')}</ul>` : ''}
    <details class="lv9-steps" ${found.length || L.tutorial ? '' : 'open'}><summary>ขั้นตอนแนะนำ</summary><ol>
      <li>กด "▶ จ่ายไฟ" แล้วลองใช้ทุกอย่างตามใบแจ้งซ่อม: เปิด-ปิดสวิตช์ ดูหลอด เต้ารับ เครื่องใช้ และคำเตือนในแผงด้านขวา</li>
      <li>ใช้ไขควงเช็คไฟ (T) หรือมัลติมิเตอร์โหมด V แตะไล่จากเบรกเกอร์ไปหาเครื่อง ดูว่าไฟไปถึงจุดไหนแล้วหายไป</li>
      <li>กด "■ หยุดจ่ายไฟ" (หรือสับเบรกเกอร์ของวงจรลง) แล้วใช้มัลติมิเตอร์โหมด Ω หรือเสียงต่อเนื่องวัดทีละเส้นหาสายขาด และใช้เครื่องวัดฉนวน (I) วัดจากขั้ว L ออกของเบรกเกอร์ไปบาร์ G</li>
      <li>เจอแล้วกด "ชี้จุดเสีย" แล้วคลิกสายหรืออุปกรณ์ที่เสีย ถ้าติดอยู่ กด "ขอคำใบ้" ดูว่าจุดเสียอยู่วงจรไหน</li>
    </ol></details>
    <div class="lv9-seedrow"><span>เปลี่ยนโจทย์</span>
      <label class="lv9-lv">ระดับ <select id="lv9-level" title="ง่าย = 1 จุดเสีย มีอาการให้เห็นชัด · ปานกลาง = 2 จุด · ยาก = 3 จุด">${lvOpts}</select></label>
      <div class="btn-row lv9-seed"><input id="lv9-seed" type="number" min="1" max="${LV9_SEED_MAX}" value="${L.tutorial ? '' : esc(L.seed)}" placeholder="เลขโจทย์" title="ครูใส่เลขและระดับเดียวกันให้ทั้งห้อง จะได้โจทย์เดียวกัน"><button class="btn" id="lv9-go">ใช้เลขนี้</button><button class="btn" id="lv9-rand">สุ่มโจทย์ใหม่</button>${tutBtn}</div></div>
  </div>`;
}
// ตัวเลือกตอนกด "เริ่มด่านนี้ใหม่" ในด่าน 9: เลขโจทย์ ระดับ และโหมดสอนเดิม
function lv9Opts() {
  const L = store.doc.lv9;
  if (!L) return {};
  if (L.tutorial) return { tutorial: true };
  return { seed: L.seed, level: L.level ?? null };
}
// เคยเห็นโหมดสอนแล้วหรือยัง (เก็บในเบราว์เซอร์ ไม่อยู่ในไฟล์งาน)
const TUT_KEY = 'thaihome-electrisim.lv9tut.v1';
function tutSeen(set) {
  try { if (set) localStorage.setItem(TUT_KEY, '1'); return localStorage.getItem(TUT_KEY) === '1'; } catch { return !!set; }
}
// วงจรที่เน้น: อุปกรณ์ของวงจรนั้น และสายที่มีปลายอยู่ที่อุปกรณ์เหล่านั้น
function hlSetOf(tag) {
  if (!tag || store.doc.mode !== 'lv9' || !LV9_PARTS[tag]) return null;
  const comps = new Set(store.doc.comps.filter((c) => LV9_PARTS[tag].includes(c.label)).map((c) => c.id));
  const wires = new Set(store.doc.wires.filter((w) => comps.has(w.from.c) || comps.has(w.to.c)).map((w) => w.id));
  return { comps, wires };
}

// ---------- ด่าน 9 โหมดสอน: กล่องข้อความบนกระดาน + ลูกศรชี้สิ่งที่ต้องกด ----------
const tutTarget = { el: null, world: null };
function tutCtx() {
  const L = store.doc.lv9;
  const tool = editor.mode === 'probe' ? editor.probe?.kind : null;
  return { started: (L.tutStep | 0) >= 1, hl: ui.hl, powered: ui.powered, tool, pointing: tool === 'point', p1: !!ui.tut.p1, jb: !!ui.tut.jb, found: L.found.length > 0 };
}
// ไขควงแตะขั้วในโหมดสอน: นับเฉพาะขั้นที่กำลังทำ
function tutTouch(c, t, kind, lit) {
  const L = store.doc.lv9;
  if (!L?.tutorial || !c || !ui.powered) return;
  const st = L.tutStep | 0;
  if (st === 4 && c.label === 'P1' && t === 'L') ui.tut.p1 = true;
  if (st === 5 && c.label === 'JB1' && kind === 'L' && lit) ui.tut.jb = true;
}
function renderTutorial() {
  const box = $('#tut');
  const L = store.doc.mode === 'lv9' ? store.doc.lv9 : null;
  if (!L?.tutorial || L.tutOff || tab !== 'board') { box.hidden = true; tutTarget.el = tutTarget.world = null; ui.tutMark = null; document.querySelectorAll('.tut-target').forEach((x) => x.classList.remove('tut-target')); placeArrow(); return; }
  const c = tutCtx();
  const i = tutAdvance(L.tutStep | 0, c);
  if (i !== (L.tutStep | 0)) { L.tutStep = i; autosave(store); }
  const st = TUT_STEPS[i], need = tutNeed(i, c);
  const text = need ? need.text : st.text, target = need ? need.target : st.target;
  if (st.final) tutSeen(true);
  box.hidden = false;
  box.innerHTML = `<div class="tut-h"><b>โหมดสอน</b><span>${i === 0 ? 'เริ่มต้น' : st.final ? 'เสร็จแล้ว' : `ขั้นที่ ${i} จาก ${TUT_STEPS.length - 2}`}</span><button class="tut-x" id="tut-close" title="ปิดโหมดสอน">✕</button></div>
    <div class="tut-t ${need ? 'need' : ''}">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>
    ${st.btn && !need ? `<div class="btn-row"><button class="btn primary" id="tut-next">${st.btn}</button></div>` : ''}
    ${st.final ? '<div class="btn-row"><button class="btn primary" id="tut-real">เริ่มโจทย์จริง ระดับง่าย</button><button class="btn" id="tut-stay">ปิดกล่องนี้</button></div>' : ''}`;
  $('#tut-close').onclick = () => { if (st.final || confirm('ปิดโหมดสอน? (กดปุ่ม "โหมดสอน" ในแผงโจทย์เพื่อเริ่มใหม่ได้)')) { L.tutOff = true; tutSeen(true); refresh({ solve: false }); } };
  const nx = $('#tut-next'); if (nx) nx.onclick = (e) => { e.currentTarget.blur(); L.tutStep = 1; refresh({ solve: false }); };
  const real = $('#tut-real'); if (real) real.onclick = () => startMode('lv9', { level: 1 });
  const stay = $('#tut-stay'); if (stay) stay.onclick = () => { L.tutOff = true; refresh({ solve: false }); };
  // เป้าหมายของลูกศร: ปุ่ม/ข้อในแผง หรือจุดบนกระดาน (ขั้ว หรือกึ่งกลางสายที่เสีย)
  tutTarget.el = tutTarget.world = null;
  if (target?.el) tutTarget.el = target.el;
  else if (target?.term) {
    const comp = store.doc.comps.find((k) => k.label === target.term[0]);
    const p = comp && termWorld(comp, target.term[1]);
    if (p) tutTarget.world = [p.x, p.y];
  } else if (target?.wire) {
    const w = store.doc.wires.find((x) => x.id === L.faults[0]?.accept.wires[0]);
    const pts = w && wirePoints(store, w);
    if (pts && pts.length > 1) { const k = Math.floor((pts.length - 1) / 2); tutTarget.world = [(pts[k][0] + pts[k + 1][0]) / 2, (pts[k][1] + pts[k + 1][1]) / 2]; }
  }
  ui.tutMark = tutTarget.world;
  document.querySelectorAll('.tut-target').forEach((x) => x.classList.remove('tut-target'));
  if (tutTarget.el) { const e = document.querySelector(tutTarget.el); if (e) { e.classList.add('tut-target'); if (tutTarget.scrolled !== tutTarget.el) { tutTarget.scrolled = tutTarget.el; e.scrollIntoView?.({ block: 'nearest' }); } } }
  placeArrow();
}
// ลูกศรลอย (position: fixed) วางชี้เป้าหมาย · เรียกซ้ำทุกเฟรมขณะเปิดโหมดสอน (ตามการเลื่อน/ซูมกระดานและการเลื่อนแผง)
function placeArrow() {
  const a = $('#tut-arrow');
  let x = null, y = null, r = null;
  if (tutTarget.el) {
    const seen = (b) => b && b.width && b.height && b.right > 0 && b.left < innerWidth && b.bottom > 0 && b.top < innerHeight;
    const b = document.querySelector(tutTarget.el)?.getBoundingClientRect();
    // จอแคบที่พับแผงไว้: เป้าอยู่ในแผงที่ปิด → ชี้ปุ่มเปิดแผงแทน
    const tog = (tutTarget.el.startsWith('.lv9') || tutTarget.el.startsWith('#lv9')) ? $('#tog-right')?.getBoundingClientRect() : null;
    if (seen(b)) r = b; else if (seen(tog)) r = tog;
  } else if (tutTarget.world) {
    const v = store.view, b = svg.getBoundingClientRect();
    const sx = b.left + v.x + tutTarget.world[0] * v.zoom, sy = b.top + v.y + tutTarget.world[1] * v.zoom;
    if (sx >= b.left && sx <= b.right && sy >= b.top && sy <= b.bottom) r = { left: sx - 8, right: sx + 8, top: sy - 8, bottom: sy + 8, width: 16, height: 16 };
  }
  if (!r) { a.hidden = true; return; }
  const up = r.top < 140; // เป้าอยู่ใกล้ขอบบน (แถบปุ่มบน) → ลูกศรอยู่ใต้เป้า ชี้ขึ้น
  x = (r.left + r.right) / 2; y = up ? r.bottom + 4 : r.top - 4;
  a.hidden = false;
  a.className = 'tut-arrow ' + (up ? 'up' : 'down');
  a.style.left = `${Math.round(x)}px`; a.style.top = `${Math.round(y)}px`;
}
if (typeof requestAnimationFrame === 'function') (function tutLoop() { if (!$('#tut').hidden) placeArrow(); requestAnimationFrame(tutLoop); })();
function askHint() {
  const L = store.doc.lv9; if (!L) return;
  const f = lv9NextHint(store.doc);
  if (!f) { status('ไม่มีคำใบ้ใหม่ — ทุกจุดที่ยังไม่เจอได้คำใบ้ไปแล้ว ดูคำใบ้ในแผงโจทย์', 'warn'); return; }
  if (!confirm('ขอคำใบ้? โปรแกรมจะบอกว่าจุดเสียจุดหนึ่งอยู่วงจรไหน (ไม่บอกสาย) และนับจำนวนครั้งที่ขอไว้')) return;
  L.hinted = [...(L.hinted || []), f.id];
  L.hints = (Number(L.hints) || 0) + 1;
  addLog(`ขอคำใบ้: จุดเสียจุดหนึ่งอยู่ใน${LV9_CIRCUITS[f.circuit]}`, 'warn');
  status(`คำใบ้: จุดเสียจุดหนึ่งอยู่ใน${LV9_CIRCUITS[f.circuit]}`);
  refresh();
}
function pointFault(t) {
  const pr = editor.probe, L = store.doc.lv9;
  if (!pr || !L) return;
  const hit = lv9Point(store.doc, t);
  if (hit) {
    store.record(); lv9Fix(store, hit);
    const left = L.faults.length - L.found.length;
    pr.res = 'hit'; pr.msg = `${hit.text} — ซ่อมให้แล้ว · ${left ? `เหลืออีก ${left} จุด` : 'ครบทุกจุดแล้ว กด "ตรวจคำตอบ"'}`;
    addLog(`ชี้จุดเสียถูก: ${hit.text} (ซ่อมแล้ว)`);
  } else if (lv9AlreadyFound(store.doc, t)) {
    pr.res = 'again'; pr.msg = 'จุดนี้ซ่อมไปแล้ว (ไม่นับเป็นชี้ผิด)';
  } else {
    L.wrong = (Number(L.wrong) || 0) + 1;
    const nm = t.wire ? (() => { const w = store.wire(t.wire); return w ? `สาย ${store.comp(w.from.c)?.label} → ${store.comp(w.to.c)?.label}` : 'สายนี้'; })() : store.comp(t.comp)?.label || 'จุดนี้';
    pr.res = 'miss'; pr.msg = `${nm} ยังไม่ใช่จุดเสีย (ชี้ผิดครั้งที่ ${L.wrong}) · วัดเพิ่มก่อนชี้`;
    addLog(`ชี้จุดเสียผิด: ${nm}`, 'warn');
  }
  refresh();
}

document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
  $('#board-wrap').hidden = tab !== 'board';
  $('#ls-view').hidden = tab !== 'ls';
  $('#grade-view').hidden = tab !== 'grade';
  if (tab === 'grade') renderGrade();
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
