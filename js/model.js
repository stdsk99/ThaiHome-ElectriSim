// model.js — ข้อมูลแบบงานบนกระดาน (อุปกรณ์ + สายไฟ) และระบบ Undo/Redo
import { DEFS, PALETTE, defaultProps, defaultState, CU, CU_ALLOWED, MOD, cuWidth, cuHeight, cuSlots, cuSlotX, cuZone, cuCap, cuFeedZone, hasRcdSlot, GRID, BUS_MAINS, isPlugOn } from './catalog.js';

export const DOC_VERSION = 1;

export function emptyDoc(name = 'Sandbox อิสระ', mode = 'sandbox') {
  return { app: 'ThaiHome ElectriSim', version: DOC_VERSION, name, mode, seq: 1, comps: [], wires: [] };
}

// ปัดลงกริด g px (g ≤ 1 = ไม่ดูดติด ปัดเป็นพิกเซลเต็ม) · snap() = กริด 20 เดิม
export const snapTo = (v, g = GRID) => (g > 1 ? Math.round(v / g) * g : Math.round(v));
export const snap = (v) => snapTo(v, GRID);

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

  // g = ขนาดกริดที่ใช้วาง (ค่าเริ่มต้น 20 เดิม) — ตู้ Consumer Unit ใช้ 20 เสมอ
  addComp(type, x, y, rot = 0, preset = {}, g = GRID) {
    const def = DEFS[type];
    if (type === 'consumer_unit') g = GRID;
    const c = {
      id: this.newId(type), type, label: this.nextLabel(type),
      x: snapTo(x, g), y: snapTo(y, g), rot: def.noRotate || def.din ? 0 : rot,
      props: { ...defaultProps(type), ...preset }, state: defaultState(type),
    };
    this.doc.comps.push(c);
    this.lastSeat = def.din ? this.seatDin(c) : null; // ผลการติดตั้งในตู้ (ให้หน้าจอแจ้งผู้ใช้)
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

  moveComp(c, x, y, g = GRID) {
    if (c.type === 'consumer_unit') g = GRID;
    const dx = snapTo(x, g) - c.x, dy = snapTo(y, g) - c.y;
    if (!dx && !dy) return false;
    c.x += dx; c.y += dy;
    if (c.type === 'consumer_unit') {
      for (const k of this.doc.comps) if (k.parent === c.id) { k.x += dx; k.y += dy; }
    }
    return true;
  }

  // ลบสายที่ขั้วปลายทางหายไป (เช่น ลดจำนวนช่อง Junction / ตู้)
  // ขั้วภายใน (เช่น L เข้าของลูกย่อยแบบเสียบบัสบาร์) ต่อสายไม่ได้ จึงตัดสายที่เคยต่อไว้ออกด้วย
  pruneWires() {
    const ok = (e) => { const c = this.comp(e.c); return c && DEFS[c.type].terms(c.props).some((t) => t.id === e.t && !t.internal); };
    this.doc.wires = this.doc.wires.filter((w) => ok(w.from) && ok(w.to));
  }

  // ไฟล์รุ่นเก่า: เติมค่าที่ยังไม่มี (เช่น แบบการติดตั้งลูกย่อย, พิกัดบัสบาร์) ด้วยค่าเริ่มต้น
  fillDefaults() {
    for (const c of this.doc.comps) {
      const def = DEFS[c.type]; if (!def) continue;
      c.props ||= {};
      for (const [k, spec] of Object.entries(def.props)) if (c.props[k] === undefined) c.props[k] = spec.default;
    }
  }

  // ---------- ราง DIN ในตู้ Consumer Unit ----------
  // เลขช่องรวม: 0–1 = ช่องเมน, [2–3 = ช่องเมนกันดูด ถ้าตู้เปิดไว้], ที่เหลือ = ช่องลูกย่อย · ติดตั้งในช่องได้เฉพาะเบรกเกอร์
  // วางผิดโซน (เช่น ลูกย่อยในช่องเมน) วางได้ แต่ layoutWarnings() จะเตือน
  seatDin(c) {
    const def = DEFS[c.type];
    delete c.parent; delete c.slot; delete c.props._bus;
    for (const cu of this.doc.comps.filter((k) => k.type === 'consumer_unit')) {
      const P = cu.props, cap = cuCap(P);
      if (c.y < cu.y + CU.top - 20 || c.y > cu.y + CU.bottom + 20) continue;
      if (c.x < cu.x + CU.mainX0 - MOD || c.x > cu.x + cuSlotX(cap - 1, P) + 2 * MOD) continue;
      if (!CU_ALLOWED[c.type]) { c.y = snap(cu.y + cuHeight(cu.props.slots) + 100); return { notAllowed: cu }; }
      const free = this.freeSlots(cu, c.id);
      let best = null, bestD = Infinity;
      for (let u = 0; u + def.din <= cap; u++) {
        if (cuZone(u, P) !== cuZone(u + def.din - 1, P)) continue; // ห้ามคร่อมเส้นกั้น
        let fits = true; for (let k = 0; k < def.din; k++) if (!free[u + k]) fits = false;
        if (!fits) continue;
        const cx = cu.x + cuSlotX(u, P) + def.din * MOD / 2;
        const d = Math.abs(cx - c.x) - (cx <= c.x ? 0.01 : 0); // กึ่งกลางพอดีให้เลือกช่องซ้าย
        if (d < bestD) { bestD = d; best = u; }
      }
      if (best === null) return { full: cu };
      this.placeInSlot(c, cu, best);
      const absorbed = this.absorbMainL(c);
      return { seated: cu, zone: cuZone(best, P), comp: c, absorbed, rcdCab: hasRcdSlot(P) };
    }
    return {};
  }
  placeInSlot(c, cu, u) {
    c.parent = cu.id; c.slot = u; c.rot = 0;
    // เมนที่อยู่ในช่องจ่ายบัสบาร์ (ช่องเมน หรือช่องเมนกันดูดถ้าตู้เปิดไว้) → ขา L ออกต่อลงบัสบาร์ภายใน
    if (BUS_MAINS.includes(c.type) && cuZone(u, cu.props) === cuFeedZone(cu.props)) c.props._bus = true; else delete c.props._bus;
    c.x = cu.x + cuSlotX(u, cu.props) + DEFS[c.type].din * MOD / 2;
    c.y = cu.y + CU.yCenter;
  }
  freeSlots(cu, exceptId) {
    const free = new Array(cuCap(cu.props)).fill(true);
    for (const k of this.doc.comps) {
      if (k.parent !== cu.id || k.id === exceptId) continue;
      for (let i = 0; i < DEFS[k.type].din; i++) if (k.slot + i < free.length) free[k.slot + i] = false;
    }
    return free;
  }
  usedModules(cu) { return this.doc.comps.filter((k) => k.parent === cu.id && cuZone(k.slot, cu.props) === 'sub').reduce((s, k) => s + DEFS[k.type].din, 0); }
  // เปิด/ปิดช่องเมนกันดูด: เลื่อนเลขช่องของลูกย่อยให้อยู่ช่องเดิม (เปิด +2, ปิด −2)
  // ตัวที่อยู่ในช่องเมนกันดูดตอนปิด → reflowCabinet หาช่องลูกย่อยว่างให้ ถ้าไม่มีย้ายไปวางใต้ตู้
  remapRcdSlot(cu, on) {
    const d = CU.rcdMods;
    for (const k of this.doc.comps) {
      if (k.parent !== cu.id || k.slot < CU.mainMods) continue;
      if (on) k.slot += d;
      else if (k.slot >= CU.mainMods + d) k.slot -= d;
      else k.slot = CU.mainMods + 999; // อยู่ในช่องเมนกันดูดเดิม → ให้ reflow หาช่องว่างใกล้ที่สุดจากท้ายแถว
    }
  }
  // จัดอุปกรณ์ในตู้ใหม่ตามเลขช่อง (หลังเปลี่ยนจำนวนช่อง หรือเปิดไฟล์รุ่นเก่า)
  // ตัวที่ล้นหรือคร่อมเส้นกั้น → หาช่องว่างใกล้ที่สุด ถ้าไม่มีให้ย้ายออกมาวางใต้ตู้
  reflowCabinet(cu) {
    cu.props.slots = cuSlots(cu.props.slots);
    const P = cu.props, cap = cuCap(P);
    const kids = this.doc.comps.filter((k) => k.parent === cu.id).sort((a, b) => a.slot - b.slot);
    const taken = new Array(cap).fill(false);
    let ox = cu.x + 40;
    for (const k of kids) {
      const din = DEFS[k.type].din;
      const ok = (u) => u >= 0 && u + din <= cap && cuZone(u, P) === cuZone(u + din - 1, P) && [...Array(din).keys()].every((i) => !taken[u + i]);
      const want = Math.min(k.slot, cap - din);
      let u = ok(want) ? want : null;
      if (u === null) for (let d = 1; d < cap && u === null; d++) { if (ok(want + d)) u = want + d; else if (ok(want - d)) u = want - d; }
      if (u === null || !CU_ALLOWED[k.type]) {
        delete k.parent; delete k.slot; delete k.props._bus;
        k.x = snap(ox + din * MOD / 2); k.y = cu.y + cuHeight(cu.props.slots) + 120; ox += din * MOD + 40;
        continue;
      }
      for (let i = 0; i < din; i++) taken[u + i] = true;
      this.placeInSlot(k, cu, u);
    }
    for (const k of kids) if (k.parent === cu.id) this.absorbMainL(k);
  }
  // เมนเข้าช่องเมน → ขั้ว L ออกหายไป (ต่อบัสบาร์ภายใน)
  // ลูกย่อยแบบ 2 ขั้วในตู้เดียวกันที่เคยรับ L จากขั้วนี้ด้วยสายพ่วง (รวมที่พ่วงต่อกันเป็นทอด) → เปลี่ยนเป็นแบบเสียบบัสบาร์
  // เพื่อให้ยังมีไฟเหมือนเดิม แล้วตัดสายที่ขั้ว L ออกของเมนและสายพ่วงเหล่านั้นออก · คืนค่า { converted:[ชื่อ], removed:จำนวนสาย }
  absorbMainL(m) {
    const out = { converted: [], removed: 0 };
    if (!m?.props?._bus || !m.parent) return out;
    const k = (e) => e.c + ':' + e.t;
    const feed = new Set([m.id + ':L_out']);
    let grew = true;
    while (grew) {
      grew = false;
      for (const w of this.doc.wires) {
        const a = k(w.from), b = k(w.to);
        for (const [x, y, e] of [[a, b, w.to], [b, a, w.from]]) {
          if (!feed.has(x) || feed.has(y)) continue;
          const c = this.comp(e.c);
          if (c && c.parent === m.parent && cuZone(c.slot, this.comp(m.parent)?.props) === 'sub' && (c.type === 'mcb' || c.type === 'rcbo') && !isPlugOn(c) && e.t === 'L_in') {
            feed.add(y); grew = true;
            c.props.mount = 'bus'; out.converted.push(c.label);
          }
        }
      }
    }
    const before = this.doc.wires.length;
    this.pruneWires();
    out.removed = before - this.doc.wires.length;
    return out;
  }

  // คำเตือนการจัดวางในตู้ (ไม่เกี่ยวกับไฟฟ้า)
  layoutWarnings() {
    const out = [];
    for (const k of this.doc.comps) {
      if (!k.parent) continue;
      const cu = this.comp(k.parent), P = cu?.props;
      const want = CU_ALLOWED[k.type], zone = cuZone(k.slot, P);
      if (want === 'sub' && zone === 'main') out.push(`${k.label} เป็นลูกย่อย แต่ติดตั้งในช่องเมน — ช่องเมนควรใช้เมนเบรกเกอร์หรือเมนกันดูด`);
      if (want === 'sub' && zone === 'rcd') out.push(`${k.label} เป็นลูกย่อย แต่ติดตั้งในช่องเมนกันดูด — ช่องนี้ควรใช้เมนกันดูด (RCD/RCBO 2P) ย้ายลูกย่อยไปแถวลูกย่อย`);
      if (want === 'main' && zone === 'sub') out.push(`${k.label} เป็นเมนเบรกเกอร์ แต่ติดตั้งในแถวลูกย่อย — ควรย้ายไปช่องเมนด้านซ้าย`);
      if (k.type === 'main_breaker' && zone === 'rcd') out.push(`${k.label} เป็นเมนเบรกเกอร์ แต่ติดตั้งในช่องเมนกันดูด — ช่องนี้ควรใช้เมนกันดูด (RCD/RCBO 2P) ส่วนเมนเบรกเกอร์ควรอยู่ช่องเมนซ้ายสุด`);
      if (k.type === 'rcd_main' && zone === 'sub' && hasRcdSlot(P)) out.push(`${k.label} เป็นเมนกันดูด แต่ติดตั้งในแถวลูกย่อย — ตู้นี้มีช่องเมนกันดูดแล้ว ควรย้ายไปช่องนั้นเพื่อป้องกันลูกย่อยทุกวงจร`);
    }
    return out;
  }
  cabinetWidth(cu) { return cuWidth(cu.props.slots, cu.props); }
}

export function paletteLabel(item) { return item.label || DEFS[item.type].name; }
export { PALETTE };
