// main.js — จุดเริ่มโปรแกรม: เชื่อมข้อมูล แกนจำลอง หน้าจอ และปุ่มต่าง ๆ เข้าด้วยกัน
import { Store, emptyDoc } from './model.js';
import { DEFS, LOAD_KINDS } from './catalog.js';
import { solve, changedStates } from './solver.js';
import { renderBoard, renderOverlay } from './render.js';
import { Editor } from './editor.js';
import { buildPalette, renderProperties } from './panels.js';
import { autosave, loadSaved, exportJSON, importJSON } from './storage.js';
import { MODES, newSandbox } from './levels.js';
import { renderLoadSchedule } from './loadschedule.js';

const $ = (s) => document.querySelector(s);
const store = new Store(emptyDoc());
const saved = loadSaved();
if (saved) {
  store.replaceDoc(saved.doc);
  if (saved.view && Number.isFinite(saved.view.zoom)) store.view = saved.view;
} else newSandbox(store);

const svg = $('#board');
const viewport = $('#viewport');
const layers = { comps: $('#layer-comps'), wires: $('#layer-wires'), terms: $('#layer-terms') };
const overlayLayer = $('#layer-overlay');
const ui = { fault: null, usedModules: (c) => store.usedModules(c) };
let sim = null;
let tab = 'board';
let faultTimer = null;
const log = [];

// ---------- จำลองไฟฟ้า ----------
function simulate() {
  sim = solve(store.doc);
  for (const id of changedStates(store.doc, sim)) store.comp(id).state = sim.states[id];
  if (sim.events.length) {
    const wires = new Set(), comps = new Set();
    for (const ev of sim.events) {
      ev.wires.forEach((w) => wires.add(w));
      (ev.comps || []).forEach((c) => comps.add(c));
      comps.add(ev.id);
      const c = store.comp(ev.id);
      const where = (ev.comps || []).map((id) => store.comp(id)?.label).filter(Boolean);
      const msg = ev.type === 'trip'
        ? `${c?.label} ทริปทันที (Magnetic Trip) เพราะลัดวงจร${where.length ? ' · เส้นทางผ่าน ' + where.join(', ') : ''}`
        : 'ลัดวงจรโดยไม่มีเบรกเกอร์ป้องกัน → ฟิวส์การไฟฟ้าขาด ไฟดับทั้งบ้าน';
      addLog(msg, 'danger');
      toast(msg, 'danger');
    }
    ui.fault = { wires, comps };
    clearTimeout(faultTimer);
    faultTimer = setTimeout(() => { ui.fault = null; refresh({ solve: false, save: false }); }, 6000);
  }
}

// ---------- วาดทุกส่วนใหม่ ----------
function refresh(opts = {}) {
  if (opts.solve !== false) simulate();
  applyView();
  renderBoard(layers, store, sim, ui);
  renderOverlay(overlayLayer, store, editor);
  renderProperties($('#props'), store, sim, actions);
  if (tab === 'ls') renderLoadSchedule($('#ls-view'), store, sim);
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
}

// ---------- คำสั่งที่แผง Properties และคีย์ลัดเรียกใช้ ----------
const actions = {
  setLabel(c, v) { store.record(); c.label = v.slice(0, 16); refresh({ solve: false }); },
  setProp(c, k, v) {
    store.record();
    c.props[k] = v;
    if (c.type === 'load' && k === 'kind') { c.props.W = LOAD_KINDS[v].W; c.props.PF = LOAD_KINDS[v].PF; }
    if (c.type === 'consumer_unit' && k === 'slots') { store.reflowCabinet(c); store.pruneWires(); }
    if (c.type === 'junction' && k === 'ways') store.pruneWires();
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
    } else if (c.type === 'meter' && c.state.blown) {
      actions.setState(c, { blown: false });
    }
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
  setWireProp(w, k, v) { store.record(); w.props[k] = v; refresh({ solve: false }); },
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
  overlay: () => renderOverlay(overlayLayer, store, editor),
  status, toggle: (c) => actions.toggle(c), rotate: (c) => actions.rotate(c),
  deleteSelection: () => actions.deleteSelection(),
  undo: () => { if (store.undo()) { editor.cancel(); refresh(); status('ย้อนกลับ (Ctrl+Z)'); } },
  redo: () => { if (store.redo()) { editor.cancel(); refresh(); status('ทำซ้ำ (Ctrl+Y)'); } },
  view: (save) => { applyView(); if (save) autosave(store); },
  cursor: (p) => { $('#coords').textContent = `x ${p[0] / 20} · y ${p[1] / 20}`; },
});

buildPalette($('#palette'), (type, preset) => editor.startPlace(type, preset));

// ---------- แถบเครื่องมือ ----------
$('#btn-new').addEventListener('click', () => {
  if (!confirm('เริ่มกระดานใหม่? งานบนกระดานตอนนี้จะหายไป (Export เก็บไว้ก่อนได้)')) return;
  newSandbox(store); editor.cancel(); refresh(); addLog('เริ่มกระดาน Sandbox ใหม่');
});
$('#btn-export').addEventListener('click', () => { exportJSON(store); status('ดาวน์โหลดไฟล์ .json แล้ว'); });
$('#btn-import').addEventListener('click', () => $('#file-import').click());
$('#file-import').addEventListener('change', async (e) => {
  const f = e.target.files[0]; e.target.value = '';
  if (!f) return;
  try {
    const doc = await importJSON(f);
    store.replaceDoc(doc); editor.cancel(); fitView(); refresh();
    addLog(`นำเข้าไฟล์ ${f.name}`); status('นำเข้าไฟล์เรียบร้อย');
  } catch (err) { toast('นำเข้าไม่ได้: ' + err.message, 'danger'); }
});
$('#btn-undo').addEventListener('click', () => editor.hooks.undo());
$('#btn-redo').addEventListener('click', () => editor.hooks.redo());
$('#btn-fit').addEventListener('click', () => { fitView(); refresh({ solve: false }); });
$('#btn-zoom100').addEventListener('click', () => { store.view.zoom = 1; refresh({ solve: false }); });

const modeSel = $('#mode');
modeSel.innerHTML = MODES.map((m) => `<option value="${m.id}" ${m.ready ? '' : 'disabled'}>${m.name}${m.ready ? '' : ' (ช่วง 3)'}</option>`).join('');
modeSel.value = 'sandbox';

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
window.electrisim = { store, actions, get sim() { return sim; }, refresh, editor };

refresh({ save: false });
addLog(saved ? 'โหลดงานที่บันทึกไว้ในเครื่องแล้ว' : 'เริ่มกระดาน Sandbox (ตู้ 8 ช่อง)');
status('พร้อมใช้งาน — เลือกอุปกรณ์จากแถบซ้ายเพื่อวางบนกระดาน');
