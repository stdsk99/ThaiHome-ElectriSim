// model.js — ข้อมูลแบบงานบนกระดาน (อุปกรณ์ + สายไฟ) และระบบ Undo/Redo
import { DEFS, PALETTE, defaultProps, defaultState, CU_RAIL, MOD, cuWidth, GRID } from './catalog.js';

export const DOC_VERSION = 1;

export function emptyDoc(name = 'Sandbox อิสระ', mode = 'sandbox') {
  return { app: 'ThaiHome ElectriSim', version: DOC_VERSION, name, mode, seq: 1, comps: [], wires: [] };
}

export const snap = (v) => Math.round(v / GRID) * GRID;

export class Store {
  constructor(doc) {
    this.doc = doc;
    this.view = { x: 40, y: 40, zoom: 1 };
    this.selection = null;          // { kind:'comp'|'wire', id }
    this.undoStack = [];
    this.redoStack = [];
    this.listeners = [];
  }

  // ---------- ประวัติ (Undo/Redo) ----------
  snapshot() { return JSON.stringify({ seq: this.doc.seq, comps: this.doc.comps, wires: this.doc.wires }); }
  restore(s) { const o = JSON.parse(s); this.doc.seq = o.seq; this.doc.comps = o.comps; this.doc.wires = o.wires; }
  record() {
    this.undoStack.push(this.snapshot());
    if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack = [];
  }
  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    this.restore(this.undoStack.pop());
    this.validateSelection();
    return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    this.restore(this.redoStack.pop());
    this.validateSelection();
    return true;
  }
  replaceDoc(doc) { this.doc = doc; this.undoStack = []; this.redoStack = []; this.selection = null; }

  on(fn) { this.listeners.push(fn); }
  emit(opts = {}) { for (const fn of this.listeners) fn(opts); }

  // ---------- ค้นหา ----------
  comp(id) { return this.doc.comps.find((c) => c.id === id) || null; }
  wire(id) { return this.doc.wires.find((w) => w.id === id) || null; }
  validateSelection() {
    const s = this.selection;
    if (s && !(s.kind === 'comp' ? this.comp(s.id) : this.wire(s.id))) this.selection = null;
  }

  // ---------- แก้ไข (ผู้เรียกต้อง record() ก่อนเอง) ----------
  newId(p) { return p + '_' + (this.doc.seq++); }

  nextLabel(type) {
    const pre = DEFS[type].prefix;
    let n = 1;
    const used = new Set(this.doc.comps.map((c) => c.label));
    while (used.has(pre + n)) n++;
    return pre + n;
  }

  addComp(type, x, y, rot = 0, preset = {}) {
    const def = DEFS[type];
    const c = {
      id: this.newId(type), type, label: this.nextLabel(type),
      x: snap(x), y: snap(y), rot: def.noRotate || def.din ? 0 : rot,
      props: { ...defaultProps(type), ...preset }, state: defaultState(type),
    };
    this.doc.comps.push(c);
    if (def.din) this.seatDin(c);
    return c;
  }

  removeComp(id) {
    const c = this.comp(id); if (!c) return;
    const kill = new Set([id]);
    if (c.type === 'consumer_unit') this.doc.comps.filter((x) => x.parent === id).forEach((x) => kill.add(x.id));
    this.doc.comps = this.doc.comps.filter((x) => !kill.has(x.id));
    this.doc.wires = this.doc.wires.filter((w) => !kill.has(w.from.c) && !kill.has(w.to.c));
  }
  removeWire(id) { this.doc.wires = this.doc.wires.filter((w) => w.id !== id); }

  addWire(from, to, pts, props) {
    const w = { id: this.newId('w'), from, to, pts, props };
    this.doc.wires.push(w);
    return w;
  }

  moveComp(c, x, y) {
    const dx = snap(x) - c.x, dy = snap(y) - c.y;
    if (!dx && !dy) return false;
    c.x += dx; c.y += dy;
    if (c.type === 'consumer_unit') {
      for (const k of this.doc.comps) if (k.parent === c.id) { k.x += dx; k.y += dy; }
    }
    return true;
  }

  // ลบสายที่ขั้วปลายทางหายไป (เช่น ลดจำนวนช่อง Junction / ตู้)
  pruneWires() {
    const ok = (e) => { const c = this.comp(e.c); return c && DEFS[c.type].terms(c.props).some((t) => t.id === e.t); };
    this.doc.wires = this.doc.wires.filter((w) => ok(w.from) && ok(w.to));
  }

  // ---------- ราง DIN ในตู้ Consumer Unit ----------
  // ถ้าอุปกรณ์ราง DIN ถูกวางในแถบรางของตู้ จะดูดเข้าช่องว่างที่ใกล้ที่สุด
  seatDin(c) {
    const def = DEFS[c.type];
    delete c.parent; delete c.slot;
    for (const cu of this.doc.comps.filter((k) => k.type === 'consumer_unit')) {
      const slots = Number(cu.props.slots);
      const x0 = cu.x + CU_RAIL.x0;
      if (c.y < cu.y + CU_RAIL.top - 20 || c.y > cu.y + CU_RAIL.bottom + 20) continue;
      if (c.x < x0 - MOD || c.x > x0 + slots * MOD + MOD) continue;
      const want = Math.round((c.x - x0) / MOD - def.din / 2 - 0.01); // จุดกึ่งกลางระหว่างช่องให้เลือกช่องซ้าย
      const free = this.freeSlots(cu, c.id);
      let best = null;
      for (let s = 0; s + def.din <= slots; s++) {
        let fits = true; for (let k = 0; k < def.din; k++) if (!free[s + k]) fits = false;
        if (fits && (best === null || Math.abs(s - want) < Math.abs(best - want))) best = s;
      }
      if (best === null) return { full: cu };
      c.parent = cu.id; c.slot = best; c.rot = 0;
      c.x = x0 + best * MOD + def.din * MOD / 2;
      c.y = cu.y + CU_RAIL.yCenter;
      return { seated: cu };
    }
    return {};
  }
  freeSlots(cu, exceptId) {
    const free = new Array(Number(cu.props.slots)).fill(true);
    for (const k of this.doc.comps) {
      if (k.parent !== cu.id || k.id === exceptId) continue;
      for (let i = 0; i < DEFS[k.type].din; i++) if (k.slot + i < free.length) free[k.slot + i] = false;
    }
    return free;
  }
  usedModules(cu) { return this.doc.comps.filter((k) => k.parent === cu.id).reduce((s, k) => s + DEFS[k.type].din, 0); }
  // ลดขนาดตู้แล้วอุปกรณ์ล้น → ย้ายออกมาวางใต้ตู้
  reflowCabinet(cu) {
    const slots = Number(cu.props.slots);
    let ox = cu.x + 40;
    for (const k of this.doc.comps) {
      if (k.parent !== cu.id || k.slot + DEFS[k.type].din <= slots) continue;
      delete k.parent; delete k.slot;
      k.x = snap(ox + DEFS[k.type].din * MOD / 2); k.y = cu.y + 480; ox += DEFS[k.type].din * MOD + 40;
    }
  }
  cabinetWidth(cu) { return cuWidth(cu.props.slots); }
}

export function paletteLabel(item) { return item.label || DEFS[item.type].name; }
export { PALETTE };
