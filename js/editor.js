// editor.js — การควบคุมด้วยเมาส์และคีย์บอร์ดบนกระดาน CAD
// คลิกขั้ว → คลิกจุดหักมุม (หักฉาก 90°) → คลิกขั้วปลาย = เดินสาย
// คีย์ลัด: Esc ยกเลิก, Backspace ลบมุมล่าสุด, R หมุน, Delete ลบ, Ctrl+Z ย้อนกลับ, Ctrl+Y ทำซ้ำ,
//          คลิกก้านเบรกเกอร์/ปุ่มกดสวิตช์ = สับ (ตัวที่ทริป = รีเซ็ต), ดับเบิลคลิกอุปกรณ์ = สับ/เปิด-ปิด
// เลื่อนกระดาน: ลากพื้นที่ว่าง, Space+ลาก, ปุ่มกลางเมาส์, ปุ่มลูกศร (Shift = ก้าวใหญ่), Shift+ลูกกลิ้ง = ซ้าย-ขวา
// ซูม: ลูกกลิ้ง (ตรงจุดที่เมาส์ชี้)
// เครื่องมือวัด: C แคลมป์, V โวลต์มิเตอร์, I เครื่องวัดฉนวน (Megger), E เครื่องวัดดิน
// จอสัมผัส (เฉพาะเมื่อแตะด้วยนิ้ว ไม่กระทบเมาส์): สองนิ้วถ่าง/หุบ = ซูมและเลื่อน, แตะใกล้ขั้ว = เลือกขั้วที่ใกล้ที่สุด,
//   แตะใกล้ก้านเบรกเกอร์/ปุ่มสวิตช์ = สับ, ต้องลากเกิน 8 px อุปกรณ์จึงย้าย, แตะค้างไม่ยกเลิกสาย,
//   แถบปุ่มบนจอ (ถอยจุด / ยกเลิก / หมุน / ลบ / วางต่อ) แทนคีย์ลัด
// กริด (แถบสถานะใต้กระดาน): ขนาด 5/10/20/40 และเปิด/ปิดดูดติด (G) ใช้กับจุดหักมุมสายและอุปกรณ์นอกตู้ · กด Alt ค้าง = ไม่ดูดติดชั่วคราว
//   ตู้ Consumer Unit และเบรกเกอร์ในช่องตู้ใช้กริด 20 เดิมเสมอ · ปลายสายยังติดขั้วอุปกรณ์เหมือนเดิม
// แก้แนวสายที่เดินไว้แล้ว (wireedit.js): กดบนสายแล้วลาก = เลื่อนช่วงสาย (ช่วงแนวนอนขึ้นลง ช่วงแนวตั้งซ้ายขวา)
//   สายที่เลือกมีจุดจับ: วงกลม = จุดหักมุม (ลากย้าย · คลิกขวา/แตะค้าง = ลบ) · สี่เหลี่ยม = ปลายสาย (ลากไปขั้วอื่น = ย้ายปลายสาย)
//   ดับเบิลคลิกบนสาย = เพิ่มจุด · ใช้กริด/ดูดติด/Alt เหมือนการเดินสาย · Esc ระหว่างลาก = ยกเลิก · Ctrl+Z ย้อนได้
import { DEFS, GRID, termWorld, suggestWireType, isPlugOn, BUS_MAINS } from './catalog.js';
import { snapTo } from './model.js';
import { gridSet } from './gridset.js';
import { orthoRoute, dedupe, expand, moveSeg, moveVertex, vertexIndex, finish, collinearKeys, nearestSeg, addPoint, deletePoint } from './wireedit.js';

const TOUCH_TERM_PX = 18;   // รัศมีรับแตะรอบขั้ว (พิกเซลบนจอ) เมื่อใช้นิ้ว
const TOUCH_TOGGLE_PX = 12; // ระยะรับแตะรอบก้านเบรกเกอร์/ปุ่มสวิตช์ เมื่อใช้นิ้ว
const TOUCH_MOVE_PX = 8;    // นิ้วต้องขยับเกินนี้จึงนับเป็นการลาก (กันแตะแล้วอุปกรณ์ขยับเอง)
const HANDLE_PX = 8;        // รัศมีรับคลิกรอบจุดจับของสายที่เลือก (พิกเซลบนจอ) เมื่อใช้เมาส์
const TOUCH_HANDLE_PX = 16; // ... เมื่อใช้นิ้ว
const TOUCH_SEG_PX = 12;    // แตะใกล้สายที่เลือกภายในระยะนี้ = จับช่วงสาย (นิ้ว)
const END_DROP_PX = 12;     // ปล่อยปลายสายใกล้ขั้วภายในระยะนี้ = ต่อเข้าขั้วนั้น (เมาส์ · นิ้วใช้ TOUCH_TERM_PX)

export class Editor {
  constructor(svg, store, hooks) {
    this.svg = svg; this.store = store; this.hooks = hooks; // hooks: changed(opts), overlay(), status(msg), toggle(comp)
    this.mode = 'select';
    this.mouse = [0, 0];
    this.draft = null; this.place = null; this.drag = null; this.pan = null;
    this.space = false; this.hoverTerm = null;
    this.mmMode = 'V'; // โหมดมัลติมิเตอร์: 'V' | 'R' (โอห์ม) | 'beep' (เสียงต่อเนื่อง) — จำไว้ระหว่างการวัด
    this.probe = null; // เครื่องมือวัด { kind: 'clamp' | 'volt' | 'insul' | 'earth' | 'tester', wire, at, a, b, rod }
    // จอสัมผัส: นิ้วที่แตะอยู่, การถ่าง/หุบสองนิ้ว, การแตะที่รอทำตอนยกนิ้ว
    this.touches = new Map(); this.pinch = null; this.pinchLock = false; this.tap = null;
    this.lastPointer = 'mouse'; this.touchUI = false;
    this.alt = false; // กด Alt ค้าง = ไม่ดูดติดกริดชั่วคราว
    this.wedit = null; // กำลังแก้แนวสาย { id, kind: 'seg' | 'vert' | 'end', ... }
    this.bind();
  }

  // ---------- พิกัด ----------
  toWorld(ev) {
    const r = this.svg.getBoundingClientRect(), v = this.store.view;
    return [(ev.clientX - r.left - v.x) / v.zoom, (ev.clientY - r.top - v.y) / v.zoom];
  }
  // ขนาดกริดที่ใช้ตอนนี้ (px): ตู้ = 20 เสมอ · สาย/อุปกรณ์นอกตู้ = ตามที่ตั้ง · ปิดดูดติดหรือกด Alt = 1 (ไม่ดูดติด)
  gridStep(type = null, alt = this.alt) {
    if (type === 'consumer_unit') return GRID;
    return !gridSet.snap || alt ? 1 : gridSet.size;
  }
  snapPt(p, type = null) { const g = this.gridStep(type); return [snapTo(p[0], g), snapTo(p[1], g)]; }
  // บังคับให้เส้นช่วงสุดท้ายเป็นแนวนอนหรือแนวตั้ง (หักฉาก 90°)
  constrain(last, p) {
    const s = this.snapPt(p);
    return Math.abs(s[0] - last[0]) >= Math.abs(s[1] - last[1]) ? [s[0], last[1]] : [last[0], s[1]];
  }
  termFromEvent(ev) {
    const el = ev.target.closest?.('[data-term]');
    if (!el) return null;
    const [c, t] = el.dataset.term.split('|');
    return { c, t };
  }

  // ---------- จอสัมผัส: หาขั้ว/ก้านที่ใกล้นิ้ว ----------
  // ขั้วที่ใกล้จุดแตะที่สุดภายในรัศมี px บนจอ (ไม่ขึ้นกับการซูม)
  nearestTerm(ev, px = TOUCH_TERM_PX) {
    const [wx, wy] = this.toWorld(ev), z = this.store.view.zoom || 1;
    let best = null, bd = px;
    for (const el of this.svg.querySelectorAll('#layer-terms [data-term]')) {
      const d = Math.hypot(+el.getAttribute('cx') - wx, +el.getAttribute('cy') - wy) * z;
      if (d <= bd) { bd = d; best = el; }
    }
    if (!best) return null;
    const [c, t] = best.dataset.term.split('|');
    return { c, t };
  }
  // ก้านเบรกเกอร์/ปุ่มกดสวิตช์ที่ใกล้จุดแตะภายใน px บนจอ → คืน id ของอุปกรณ์
  nearestToggle(ev, px = TOUCH_TOGGLE_PX) {
    let best = null, bd = px;
    for (const el of this.svg.querySelectorAll('#layer-comps [data-toggle]')) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const dx = Math.max(r.left - ev.clientX, 0, ev.clientX - r.right), dy = Math.max(r.top - ev.clientY, 0, ev.clientY - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d <= bd) { bd = d; best = el; }
    }
    return best?.closest('[data-comp]')?.dataset.comp || null;
  }
  // ครึ่งปุ่มหมุนของดิมเมอร์ที่ใกล้จุดแตะภายใน px บนจอ → { id, dir } (dir -1 = ลด, 1 = เพิ่ม)
  nearestKnob(ev, px = TOUCH_TOGGLE_PX) {
    let best = null, bd = px;
    for (const el of this.svg.querySelectorAll('#layer-comps [data-knob]')) {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const dx = Math.max(r.left - ev.clientX, 0, ev.clientX - r.right), dy = Math.max(r.top - ev.clientY, 0, ev.clientY - r.bottom);
      const d = Math.hypot(dx, dy);
      if (d <= bd) { bd = d; best = el; }
    }
    const id = best?.closest('[data-comp]')?.dataset.comp;
    return id ? { id, dir: Number(best.dataset.knob) } : null;
  }
  // แตะด้วยนิ้ว: ขั้วที่แตะโดนตรง ๆ หรือขั้วที่ใกล้ที่สุด
  pickTerm(e) {
    const t = this.termFromEvent(e);
    if (t || e.pointerType !== 'touch') return t;
    if (e.target.closest?.('[data-toggle],[data-knob]')) return null; // แตะโดนก้าน/ปุ่มหมุนตรง ๆ = สับ/ปรับ ไม่ใช่เดินสาย
    return this.nearestTerm(e);
  }
  setTouchUI(on) {
    if (this.touchUI === on) return;
    this.touchUI = on;
    document.body.classList.toggle('touch-ui', on);
    this.hooks.touchbar?.();
  }
  // ถอยจุดหักมุมล่าสุดของสายที่กำลังเดิน (เหมือน Backspace) ถ้าไม่มีจุดแล้ว = ยกเลิกสาย
  stepBack() {
    if (this.mode !== 'wire') return;
    if (this.draft.pts.length) this.draft.pts.pop(); else { this.cancel(); this.hooks.status('ยกเลิกแล้ว'); }
    this.hooks.overlay();
  }

  // ---------- แก้แนวสายที่เดินไว้แล้ว ----------
  selWire() { const s = this.store.selection; return this.mode === 'select' && s?.kind === 'wire' ? this.store.wire(s.id) : null; }
  // แนวสายบนจอ: ขั้วต้น → จุดหักมุม → ขั้วปลาย (ไม่มีจุดซ้ำ)
  wirePoly(w) {
    const a = termWorld(this.store.comp(w.from.c), w.from.t), b = termWorld(this.store.comp(w.to.c), w.to.t);
    return a && b ? dedupe(orthoRoute([[a.x, a.y], ...w.pts, [b.x, b.y]])) : [];
  }
  // จุดจับของสายที่เลือกที่ใกล้จุดกดภายใน px บนจอ → { w, kind: 'vert', k } (จุดหักมุม) หรือ { w, kind: 'end', side } (ปลายสาย)
  hitHandle(ev, px) {
    const w = this.selWire(); if (!w) return null;
    const poly = this.wirePoly(w); if (poly.length < 2) return null;
    const [wx, wy] = this.toWorld(ev), z = this.store.view.zoom || 1;
    let best = null, bd = px;
    poly.forEach((p, k) => {
      const d = Math.hypot(p[0] - wx, p[1] - wy) * z;
      if (d <= bd) { bd = d; best = k === 0 ? { kind: 'end', side: 'from' } : k === poly.length - 1 ? { kind: 'end', side: 'to' } : { kind: 'vert', k }; }
    });
    return best && { w, ...best };
  }
  // สายที่เลือกผ่านใกล้จุดแตะภายใน px บนจอหรือไม่ (ใช้กับนิ้ว)
  nearSelWire(ev, px) {
    const w = this.selWire(); if (!w) return null;
    const poly = this.wirePoly(w); if (poly.length < 2) return null;
    const hit = nearestSeg(poly, this.toWorld(ev));
    return hit && hit.d * (this.store.view.zoom || 1) <= px ? w : null;
  }
  // เตรียมแก้แนวสาย: ยังไม่เปลี่ยนอะไรจนกว่าจะลากเกินระยะ (เมาส์ 3 px / นิ้ว 8 px)
  beginWireEdit(w, kind, e, extra = {}) {
    if (!w) return;
    this.wedit = { id: w.id, kind, k: extra.k, side: extra.side, e, pointer: e.pointerType || 'mouse', sx: e.clientX, sy: e.clientY,
      th: e.pointerType === 'touch' ? TOUCH_MOVE_PX : 3, down: [...this.mouse], moved: false, recorded: false, orig: w.pts.map((p) => [...p]) };
  }
  wireHelp() {
    return this.lastPointer === 'touch'
      ? 'เลือกสายแล้ว — ลากช่วงสายเพื่อย้ายแนว · ลากจุดกลมเพื่อย้ายมุม · แตะค้างที่จุดกลม = ลบจุด · ลากปลายสาย (สี่เหลี่ยม) ไปขั้วอื่น = ย้ายปลายสาย'
      : 'เลือกสายแล้ว — ลากช่วงสายเพื่อย้ายแนว · ลากจุดกลมเพื่อย้ายมุม · ดับเบิลคลิกบนสาย = เพิ่มจุด · คลิกขวาที่จุดกลม = ลบจุด · ลากปลายสาย (สี่เหลี่ยม) ไปขั้วอื่น = ย้ายปลายสาย';
  }
  // เริ่มลากจริง (ขยับเกินระยะแล้ว): เตรียมแนวสายแบบแก้ได้
  startWireDrag(w) {
    const ed = this.wedit;
    ed.moved = true; this.lastWireDown = null; // กดแล้วลาก ไม่นับเป็นครั้งแรกของดับเบิลคลิก
    if (ed.kind === 'end') { this.svg.classList.add('dragging-end'); return; }
    const poly = this.wirePoly(w);
    const ex = expand(poly); if (!ex) { this.wedit = null; return; }
    ed.ex = ex; ed.keep = collinearKeys(poly);
    if (ed.kind === 'seg') {
      const hit = nearestSeg(poly, ed.down);
      ed.j = ex.segE[hit.s];
      ed.ax = ex.O[ed.j] === 'h' ? 1 : 0;
      ed.base = ex.E[ed.j][ed.ax];
      this.svg.classList.add(ed.ax ? 'dragging-seg-h' : 'dragging-seg-v');
    } else {
      ed.i = vertexIndex(ex, ed.k);
      ed.base = [...ex.E[ed.i]];
      this.svg.classList.add('dragging-handle');
    }
  }
  setWirePts(w, pts) {
    if (JSON.stringify(pts) === JSON.stringify(w.pts)) return;
    if (!this.wedit.recorded) {
      // บันทึกก่อนแก้ครั้งแรก (Ctrl+Z ย้อนกลับไปแนวเดิม) — ใช้แนวเดิมก่อนกด
      const cur = w.pts; w.pts = this.wedit.orig.map((p) => [...p]);
      this.store.record(); w.pts = cur; this.wedit.recorded = true;
    }
    w.pts = pts;
    this.hooks.changed({ solve: false, save: false });
  }
  dragWire(e) {
    const ed = this.wedit, w = this.store.wire(ed.id);
    if (!w) { this.wedit = null; return; }
    if (!ed.moved) {
      if (Math.abs(e.clientX - ed.sx) <= ed.th && Math.abs(e.clientY - ed.sy) <= ed.th) return;
      this.startWireDrag(w);
      if (!this.wedit) return;
    }
    if (ed.kind === 'end') {
      const t = this.nearestTerm(e, ed.pointer === 'touch' ? TOUCH_TERM_PX : END_DROP_PX);
      this.hoverTerm = t;
      this.hooks.overlay();
      return;
    }
    const g = this.gridStep();
    if (ed.kind === 'seg') {
      const v = snapTo(ed.base + (this.mouse[ed.ax] - ed.down[ed.ax]), g);
      ed.E = moveSeg(ed.ex.E, ed.ex.O, ed.j, v);
    } else {
      const p = [snapTo(ed.base[0] + this.mouse[0] - ed.down[0], g), snapTo(ed.base[1] + this.mouse[1] - ed.down[1], g)];
      ed.E = moveVertex(ed.ex.E, ed.ex.O, ed.i, p);
    }
    this.setWirePts(w, ed.E.slice(1, -1));
  }
  clearDragClass() { this.svg.classList.remove('dragging-end', 'dragging-seg-h', 'dragging-seg-v', 'dragging-handle'); }
  // ปล่อยเมาส์/ยกนิ้ว
  endWireEdit(e) {
    const ed = this.wedit; this.wedit = null;
    this.clearDragClass();
    const w = ed && this.store.wire(ed.id);
    if (!w) return;
    if (!ed.moved) {
      if (ed.kind === 'end') {
        // กดที่ปลายสายโดยไม่ลาก = คลิกขั้วตามปกติ (เริ่มเดินสายเส้นใหม่จากขั้วนั้น)
        const ev = ed.e;
        this.mouse = this.toWorld(ev);
        this.downCore(ev, ed.pointer === 'touch' ? this.pickTerm(ev) : undefined);
        this.wedit = null; this.pan = null;
        if (ed.pointer === 'touch' && this.mode === 'select') this.hoverTerm = null;
        this.hooks.overlay();
      } else if (ed.kind === 'vert') this.hooks.status(this.wireHelp());
      return;
    }
    if (ed.kind === 'end') { this.dropEnd(w, ed.side, this.hoverTerm); return; }
    if (!ed.E) { this.hooks.overlay(); return; }
    // ลากแล้วกลับมาที่เดิม: คืนข้อมูลเดิมทุกตัว ไม่เพิ่มประวัติย้อนกลับ
    const now = JSON.stringify(this.wirePoly(w));
    w.pts = ed.orig; const before = JSON.stringify(this.wirePoly(w));
    if (now === before) { if (ed.recorded) { this.store.undoStack.pop(); this.hooks.changed({ solve: false, save: false }); } else this.hooks.overlay(); return; }
    w.pts = finish(ed.E, ed.keep);
    if (!ed.recorded) { this.hooks.overlay(); return; }
    this.hooks.status(ed.kind === 'seg' ? 'ย้ายแนวสายแล้ว (Ctrl+Z = ย้อนกลับ)' : 'ย้ายจุดหักมุมแล้ว (Ctrl+Z = ย้อนกลับ)');
    this.hooks.changed();
  }
  // ปล่อยปลายสาย: ต่อเข้าขั้วใหม่ (กติกาเดียวกับการเดินสาย) หรือกลับที่เดิม
  dropEnd(w, side, to) {
    this.hoverTerm = null;
    const other = side === 'from' ? w.to : w.from, cur = w[side];
    const back = (msg) => { this.hooks.status(msg, 'warn'); this.hooks.overlay(); };
    if (!to) return back('ปล่อยไม่ตรงขั้ว — ปลายสายกลับที่เดิม');
    if (to.c === cur.c && to.t === cur.t) { this.hooks.overlay(); return; }
    if (to.c === other.c && to.t === other.t) return back('ต่อปลายสายทั้งสองข้างเข้าขั้วเดียวกันไม่ได้ — ปลายสายกลับที่เดิม');
    const dup = this.store.doc.wires.some((x) => x.id !== w.id && ((x.from.c === to.c && x.from.t === to.t && x.to.c === other.c && x.to.t === other.t) || (x.to.c === to.c && x.to.t === to.t && x.from.c === other.c && x.from.t === other.t)));
    if (dup) return back('มีสายเส้นนี้อยู่แล้ว — ปลายสายกลับที่เดิม');
    this.store.record();
    w[side] = { c: to.c, t: to.t };
    const c = this.store.comp(to.c), t = c && DEFS[c.type].terms(c.props).find((x) => x.id === to.t);
    this.hooks.status(`ย้ายปลายสายไปขั้ว ${c?.label || ''} · ${t?.label || ''} แล้ว (Ctrl+Z = ย้อนกลับ)`);
    this.hooks.changed();
  }
  // ยกเลิกระหว่างลาก (Esc / สองนิ้ว / ระบบยกเลิก): แนวสายกลับเหมือนก่อนกด
  abortWireEdit() {
    const ed = this.wedit; if (!ed) return;
    this.wedit = null; this.clearDragClass();
    const w = this.store.wire(ed.id);
    if (w && ed.recorded) { w.pts = ed.orig; this.store.undoStack.pop(); }
    if (ed.kind === 'end') this.hoverTerm = null;
    if (ed.moved) this.hooks.changed({ solve: false, save: false });
  }
  // คลิกขวา/แตะค้างที่จุดหักมุมของสายที่เลือก = ลบจุด
  deletePointAt(e) {
    if (this.wedit?.moved) return false;
    const h = this.hitHandle(e, this.lastPointer === 'touch' ? TOUCH_HANDLE_PX : HANDLE_PX);
    if (!h || h.kind !== 'vert') return false;
    this.wedit = null;
    const pts = deletePoint(this.wirePoly(h.w), h.k);
    if (!pts) return false;
    this.store.record();
    h.w.pts = pts;
    this.hooks.status('ลบจุดหักมุมแล้ว (Ctrl+Z = ย้อนกลับ)');
    this.hooks.changed();
    return true;
  }
  // ดับเบิลคลิกบนสาย = เพิ่มจุด (ลากจุดนี้ หรือลากช่วงข้าง ๆ เพื่อทำขั้นหักสาย)
  addPointAt(e, w) {
    if (this.hitHandle(e, HANDLE_PX)) return;
    const g = this.gridStep(null, !!e.altKey);
    const pts = addPoint(this.wirePoly(w), this.toWorld(e), (v) => snapTo(v, g));
    if (!pts) { this.hooks.status('ช่วงสายสั้นเกินไป เพิ่มจุดไม่ได้'); return; }
    this.store.record();
    w.pts = pts;
    this.store.selection = { kind: 'wire', id: w.id };
    this.hooks.status('เพิ่มจุดบนสายแล้ว — ลากจุดกลม หรือลากช่วงสายข้างจุด เพื่อหักสาย · คลิกขวาที่จุด = ลบ');
    this.hooks.changed({ solve: false });
  }
  // เมาส์ชี้: เปลี่ยนรูปเคอร์เซอร์ให้รู้ว่าลากอะไรได้
  hoverCursor(e) {
    let cls = '';
    if (this.mode === 'select' && !this.termFromEvent(e)) {
      const h = this.hitHandle(e, HANDLE_PX);
      if (h) cls = h.kind === 'end' ? 'over-end' : 'over-handle';
      else {
        const wEl = e.target.closest?.('[data-wire]'), w = wEl && this.store.wire(wEl.dataset.wire);
        const poly = w && this.wirePoly(w);
        if (poly && poly.length > 1) { const s = nearestSeg(poly, this.mouse).s; cls = poly[s][1] === poly[s + 1][1] ? 'over-seg-h' : 'over-seg-v'; }
      }
    }
    if (cls === this.hoverCls) return;
    if (this.hoverCls) this.svg.classList.remove(this.hoverCls);
    if (cls) this.svg.classList.add(cls);
    this.hoverCls = cls;
  }

  // ---------- โหมด ----------
  startPlace(type, props) {
    this.cancel();
    this.mode = 'place';
    this.place = { type, props: { ...props }, rot: 0 };
    this.svg.classList.add('placing');
    this.hooks.status(`วาง "${DEFS[type].name}" — คลิกบนกระดานเพื่อวาง · R = หมุน · Esc = ยกเลิก · กด Shift ค้างเพื่อวางต่อเนื่อง`);
    this.hooks.overlay();
  }
  startWire(from) {
    const c = this.store.comp(from.c);
    const t = termWorld(c, from.t);
    this.mode = 'wire';
    this.draft = { from, pts: [], type: suggestWireType(t.kind) };
    this.hooks.status('เดินสาย: คลิกจุดหักมุมบนกริด แล้วคลิกขั้วปลายทาง · Backspace = ลบมุมล่าสุด · Esc = ยกเลิก' + (gridSet.snap ? ' · กด Alt ค้าง = ไม่ดูดติดกริด' : ' · ดูดติดกริดปิดอยู่ (G = เปิด)'));
    this.hooks.overlay();
  }
  finishWire(to) {
    const d = this.draft;
    if (to.c === d.from.c && to.t === d.from.t) return;
    const exists = this.store.doc.wires.some((w) => (w.from.c === d.from.c && w.from.t === d.from.t && w.to.c === to.c && w.to.t === to.t) || (w.to.c === d.from.c && w.to.t === d.from.t && w.from.c === to.c && w.from.t === to.t));
    if (exists) { this.hooks.status('มีสายเส้นนี้อยู่แล้ว'); return; }
    this.store.record();
    // ความยาวตั้งต้น: สายภายในตู้ (ทั้งสองปลายอยู่ในตู้) 0.5 m, สายออกนอกตู้ 10 m — ปรับได้ที่แผง Properties
    const inCab = (c) => c && (c.type === 'consumer_unit' || !!c.parent);
    const length = inCab(this.store.comp(d.from.c)) && inCab(this.store.comp(to.c)) ? 0.5 : 10;
    const w = this.store.addWire(d.from, to, d.pts.map((p) => [...p]), { type: d.type, size: d.type === 'L' || d.type === 'N' || d.type === 'G' ? 2.5 : 1.5, length });
    this.store.selection = { kind: 'wire', id: w.id };
    this.mode = 'select'; this.draft = null;
    this.hooks.status('ต่อสายแล้ว — ปรับสี/ขนาด/ความยาวสายได้ที่แผง Properties ด้านขวา');
    this.hooks.changed();
  }
  startProbe(kind) {
    this.cancel();
    this.mode = 'probe';
    this.probe = { kind };
    this.svg.classList.add('probing');
    this.hooks.status({
      clamp: 'แคลมป์มิเตอร์: คลิกที่สายไฟเพื่ออ่านกระแส · Esc = เลิกวัด',
      volt: 'มัลติมิเตอร์: คลิกขั้วแรก (สายวัดสีแดง) แล้วคลิกขั้วที่สอง (สายวัดสีดำ) · เลือก V / Ω / เสียงต่อเนื่องในกล่องผลวัด · หลักดินใช้เป็นจุดอ้างอิงดินได้ · Esc = เลิกวัด',
      insul: 'เครื่องวัดฉนวน 500 V: สับเบรกเกอร์ลงก่อน แล้วคลิกขั้วที่ 1 (LINE) และขั้วที่ 2 (EARTH) · Esc = เลิกวัด',
      earth: 'เครื่องวัดดิน: คลิกที่หลักดินเพื่ออ่านค่าความต้านทานดิน · Esc = เลิกวัด',
      tester: 'ไขควงเช็คไฟ: แตะขั้วที่ต้องการดูว่ามีไฟไหม (หลอดที่ด้ามติด = มีไฟ) · Esc = เลิกใช้',
      point: 'ชี้จุดเสีย: คลิกสายหรืออุปกรณ์ที่คิดว่าเสีย ถ้าถูกโปรแกรมจะซ่อมให้ · Esc = เลิกชี้',
    }[kind]);
    this.hooks.changed({ solve: false, save: false });
  }
  cancel() {
    const wasProbe = this.mode === 'probe';
    this.mode = 'select'; this.draft = null; this.place = null; this.drag = null; this.probe = null; this.wedit = null;
    this.svg.classList.remove('placing', 'probing'); this.clearDragClass();
    this.hooks.touchbar?.();
    if (wasProbe) this.hooks.changed?.({ solve: false, save: false });
    this.hooks.overlay();
  }

  // ---------- เหตุการณ์ ----------
  bind() {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => this.onDown(e));
    svg.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onCancelPointer(e));
    svg.addEventListener('dblclick', (e) => this.onDbl(e));
    svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    // คลิกขวา = ยกเลิก (เฉพาะเมาส์) · แตะค้างบนจอสัมผัสจะเปิดเหตุการณ์นี้ด้วย จึงไม่ยกเลิกสายที่กำลังเดิน
    // คลิกขวา/แตะค้างที่จุดหักมุมของสายที่เลือก = ลบจุด
    svg.addEventListener('contextmenu', (e) => { e.preventDefault(); if (this.mode === 'select' && this.deletePointAt(e)) return; if (this.lastPointer === 'touch' || this.lastPointer === 'pen') return; if (this.mode !== 'select') this.cancel(); });
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') { this.space = false; svg.classList.remove('panning'); }
      if (e.key === 'Alt') this.setAlt(false);
    });
    window.addEventListener('blur', () => this.setAlt(false));
  }

  setAlt(on) {
    if (this.alt === on) return;
    this.alt = on;
    if (this.mode === 'wire' || this.mode === 'place') this.hooks.overlay();
  }

  // เริ่มเลื่อนกระดาน (soft = ลากจากพื้นที่ว่าง: ถือว่าเป็นการเลื่อนเมื่อขยับเกิน 3 px)
  startPan(e, soft = false) {
    const v = this.store.view;
    this.pan = { sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y, soft, moved: !soft, th: e.pointerType === 'touch' ? TOUCH_MOVE_PX : 3 };
    if (!soft) this.svg.classList.add('panning');
  }
  // เลื่อนกระดานตามจำนวนพิกเซลบนจอ
  panBy(dx, dy) {
    const v = this.store.view;
    v.x -= dx; v.y -= dy;
    this.hooks.view(true);
  }

  onDown(e) {
    this.lastPointer = e.pointerType || 'mouse';
    this.alt = !!e.altKey;
    if (e.pointerType === 'touch') { this.touchDown(e); return; }
    if (e.pointerType === 'mouse') this.setTouchUI(false);
    // สายที่เลือก: กดที่จุดจับ (จุดหักมุม/ปลายสาย) = เตรียมลาก
    if (this.mode === 'select' && e.button === 0 && !this.space) {
      const h = this.hitHandle(e, HANDLE_PX);
      if (h) { this.mouse = this.toWorld(e); this.beginWireEdit(h.w, h.kind, e, h); return; }
    }
    this.downCore(e);
  }

  // ---------- จอสัมผัส ----------
  touchDown(e) {
    this.setTouchUI(true);
    this.touches.set(e.pointerId, [e.clientX, e.clientY]);
    try { this.svg.setPointerCapture?.(e.pointerId); } catch { /* บางเบราว์เซอร์ไม่รองรับ */ }
    if (this.touches.size >= 2) { this.startPinch(); return; }
    if (this.pinchLock) return;
    this.mouse = this.toWorld(e);
    // สายที่เลือก: แตะที่จุดจับ = เตรียมลาก (ถ้าไม่ลาก ปลายสาย = แตะขั้วตามปกติ)
    if (this.mode === 'select') {
      const h = this.hitHandle(e, TOUCH_HANDLE_PX);
      if (h) { this.beginWireEdit(h.w, h.kind, e, h); return; }
    }
    const noTerm = this.mode === 'place' || (this.mode === 'probe' && (this.probe?.kind === 'clamp' || this.probe?.kind === 'point'));
    const term = noTerm ? null : this.pickTerm(e);
    // แตะใกล้สายที่เลือก (ไม่ใช่ขั้ว) = จับช่วงสาย
    if (this.mode === 'select' && !term && !e.target.closest?.('[data-comp],[data-wire]')) {
      const w = this.nearSelWire(e, TOUCH_SEG_PX);
      if (w) { this.beginWireEdit(w, 'seg', e); return; }
    }
    // โหมดวาง/เดินสาย/วัด และการแตะขั้ว: ทำตอนยกนิ้ว (ถ้าไม่ได้ลากหรือถ่างสองนิ้ว) ระหว่างนั้นลากเพื่อเลื่อนกระดานได้
    if (this.mode !== 'select' || term) {
      this.tap = { e, term };
      this.startPan(e, true);
      if (term) this.showTerm(term);
      else if (this.hoverTerm) { this.hoverTerm = null; this.hooks.overlay(); }
      return;
    }
    const direct = e.target.closest('[data-toggle],[data-knob]');
    const tog = direct ? null : this.nearestToggle(e);
    if (tog) { this.grabComp(this.store.comp(tog), true, e); return; }
    const kn = direct ? null : this.nearestKnob(e);
    if (kn) { this.grabComp(this.store.comp(kn.id), false, e, kn.dir); return; }
    this.downCore(e);
    if (this.drag) { this.drag.touch = true; this.drag.sx = e.clientX; this.drag.sy = e.clientY; }
  }
  // ไฮไลต์ขั้วที่นิ้วเลือก และบอกชื่อขั้วที่แถบสถานะ
  showTerm(term) {
    this.hoverTerm = term;
    const c = this.store.comp(term.c), t = c && DEFS[c.type].terms(c.props).find((x) => x.id === term.t);
    if (c && t) this.hooks.status(`ขั้ว ${c.label} · ${t.label}` + (this.mode === 'wire' ? ' — ยกนิ้วเพื่อต่อสายถึงขั้วนี้' : this.mode === 'select' ? ' — ยกนิ้วเพื่อเริ่มเดินสาย' : ''));
    this.hooks.overlay();
  }
  startPinch() {
    // นิ้วที่สองมา: ยกเลิกการลากย้าย/การแตะที่รออยู่/การแก้แนวสาย แล้วเริ่มซูม
    this.abortWireEdit();
    if (this.drag) {
      const moved = this.drag.moved;
      this.drag = null;
      if (moved) this.hooks.undo();
    }
    this.tap = null; this.pan = null; this.svg.classList.remove('panning');
    if (this.mode === 'select') this.hoverTerm = null;
    const [a, b] = [...this.touches.values()];
    const v = this.store.view;
    this.pinch = { d0: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v0: { ...v } };
    this.hooks.overlay();
  }
  updatePinch() {
    const [a, b] = [...this.touches.values()];
    const p = this.pinch, r = this.svg.getBoundingClientRect(), v = this.store.view;
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const z = Math.min(3, Math.max(0.25, p.v0.zoom * d / p.d0));
    // จุดบนกระดานที่อยู่กลางสองนิ้วตอนเริ่ม ให้ตามกลางสองนิ้วไป
    const wx = (p.m0[0] - r.left - p.v0.x) / p.v0.zoom, wy = (p.m0[1] - r.top - p.v0.y) / p.v0.zoom;
    const mx = (a[0] + b[0]) / 2 - r.left, my = (a[1] + b[1]) / 2 - r.top;
    v.zoom = z; v.x = mx - wx * z; v.y = my - wy * z;
    this.hooks.view();
  }
  touchUp(e) {
    this.touches.delete(e.pointerId);
    if (this.pinch) {
      if (this.touches.size < 2) { this.pinch = null; this.pinchLock = this.touches.size > 0; this.hooks.view(true); }
      return true;
    }
    if (this.pinchLock) { if (!this.touches.size) this.pinchLock = false; return true; }
    if (this.wedit) { this.endWireEdit(e); return true; }
    const tap = this.tap;
    if (!tap) return false;
    this.tap = null;
    const moved = this.pan?.moved;
    this.pan = null; this.svg.classList.remove('panning');
    if (moved) { this.hooks.view(true); if (this.mode === 'select') this.hoverTerm = null; this.hooks.overlay(); return true; }
    this.mouse = this.toWorld(tap.e);
    this.downCore(tap.e, tap.term);
    this.pan = null; // การแตะทำเสร็จตอนยกนิ้วแล้ว ไม่ต้องเลื่อนกระดานต่อ
    if (this.mode === 'select' || this.mode === 'probe') this.hoverTerm = null;
    this.hooks.overlay();
    return true;
  }
  onCancelPointer(e) {
    if (e.pointerType !== 'touch') { this.onUp(e); return; }
    this.touches.delete(e.pointerId);
    if (this.pinch && this.touches.size < 2) { this.pinch = null; this.pinchLock = this.touches.size > 0; this.hooks.view(true); }
    if (!this.touches.size) this.pinchLock = false;
    this.tap = null;
    this.abortWireEdit();
    if (this.pan) { this.pan = null; this.svg.classList.remove('panning'); }
    if (this.drag) { const moved = this.drag.moved; this.drag = null; if (moved) this.hooks.changed(); }
  }
  // เลือกอุปกรณ์และเตรียมลากย้าย (toggle = กดที่ก้าน/ปุ่ม: ปล่อยโดยไม่ลาก = สับ)
  // knob = กดที่ครึ่งปุ่มหมุนดิมเมอร์ (-1 ลด / 1 เพิ่ม): ปล่อยโดยไม่ลาก = ปรับระดับ
  grabComp(c, toggle, e, knob = 0) {
    const st = this.store;
    st.selection = { kind: 'comp', id: c.id };
    this.drag = { id: c.id, ox: this.mouse[0] - c.x, oy: this.mouse[1] - c.y, recorded: false, moved: false, toggle, knob };
    if (e?.pointerType === 'touch') { this.drag.touch = true; this.drag.sx = e.clientX; this.drag.sy = e.clientY; }
    this.hooks.changed({ solve: false });
  }

  // term: ขั้วที่เลือกไว้แล้ว (จากการแตะด้วยนิ้ว) — ถ้าไม่ส่งมาจะดูจากจุดที่คลิก
  downCore(e, pickedTerm) {
    const st = this.store;
    this.mouse = this.toWorld(e);
    if (e.button === 1 || this.space) { this.startPan(e); e.preventDefault(); return; }
    if (e.button !== 0) return;
    const term = pickedTerm !== undefined ? pickedTerm : this.termFromEvent(e);

    if (this.mode === 'probe') {
      const pr = this.probe;
      const wireEl = e.target.closest('[data-wire]');
      if (pr.kind === 'clamp' && wireEl) { pr.wire = wireEl.dataset.wire; pr.at = [...this.mouse]; }
      else if (pr.kind === 'tester' && term) pr.a = term;
      else if (pr.kind === 'point' && (wireEl || term || e.target.closest('[data-comp]'))) {
        const t = wireEl ? { wire: wireEl.dataset.wire } : { comp: term ? term.c : e.target.closest('[data-comp]').dataset.comp };
        this.hooks.pointFault?.(t);
        return;
      }
      else if ((pr.kind === 'volt' || pr.kind === 'insul') && term) {
        if (!pr.a || pr.b) { pr.a = term; pr.b = null; } else pr.b = term;
      } else if (pr.kind === 'earth' && (term || e.target.closest('[data-comp]'))) {
        pr.rod = term ? term.c : e.target.closest('[data-comp]').dataset.comp;
      } else if (!term && !wireEl && !e.target.closest('[data-comp]')) { this.startPan(e, true); return; }
      this.hooks.changed({ solve: false, save: false });
      return;
    }
    if (this.mode === 'place') {
      const g = this.gridStep(this.place.type);
      const [x, y] = this.snapPt(this.mouse, this.place.type);
      st.record();
      const c = st.addComp(this.place.type, x, y, this.place.rot, this.place.props, g);
      const def = DEFS[c.type];
      if (def.din) this.reportSeat(st.lastSeat);
      st.selection = { kind: 'comp', id: c.id };
      if (!e.shiftKey && !this.place.keep) this.cancel();
      this.hooks.changed();
      return;
    }
    if (this.mode === 'wire') {
      if (term) { this.finishWire(term); return; }
      const pts = this.draft.pts;
      const a = termWorld(st.comp(this.draft.from.c), this.draft.from.t);
      const last = pts.length ? pts[pts.length - 1] : [a.x, a.y];
      const p = this.constrain(last, this.mouse);
      if (p[0] !== last[0] || p[1] !== last[1]) pts.push(p);
      this.hooks.overlay();
      return;
    }
    // โหมดเลือก
    if (term) { this.startWire(term); return; }
    const wireEl = e.target.closest('[data-wire]');
    const compEl = e.target.closest('[data-comp]');
    if (compEl) {
      // กดที่ก้านโยก/ปุ่มกด (data-toggle): ถ้าปล่อยโดยไม่ลากย้าย = สับอุปกรณ์
      const knobEl = e.target.closest('[data-knob]');
      this.grabComp(st.comp(compEl.dataset.comp), !!e.target.closest('[data-toggle]'), undefined, knobEl ? Number(knobEl.dataset.knob) : 0);
    } else if (wireEl) {
      // กดบนสาย = เลือก และถ้าลากต่อ = เลื่อนช่วงสายนั้น
      // กดสองครั้งติดกันที่จุดเดิมบนสายเส้นเดียวกัน = ดับเบิลคลิก (เพิ่มจุด) — ตรวจเองเพราะเส้นสายถูกวาดใหม่ทุกครั้งที่กด
      // เบราว์เซอร์จึงไม่ส่งเหตุการณ์ dblclick ให้สาย
      const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()), lw = this.lastWireDown;
      const id = wireEl.dataset.wire;
      if (lw && lw.id === id && now - lw.t < 450 && Math.hypot(e.clientX - lw.x, e.clientY - lw.y) <= 6) {
        this.lastWireDown = null; this.wedit = null;
        const w = st.wire(id); if (w) this.addPointAt(e, w);
        return;
      }
      this.lastWireDown = { id, t: now, x: e.clientX, y: e.clientY };
      st.selection = { kind: 'wire', id };
      this.beginWireEdit(st.wire(id), 'seg', e);
      this.hooks.changed({ solve: false });
      this.hooks.status(this.wireHelp());
    } else {
      // พื้นที่ว่าง: ยกเลิกการเลือก แล้วลากต่อเพื่อเลื่อนกระดานได้
      st.selection = null;
      this.hooks.changed({ solve: false });
      this.startPan(e, true);
    }
  }

  onMove(e) {
    const st = this.store;
    if (e.pointerType === 'touch') {
      if (!this.touches.has(e.pointerId)) return;
      this.touches.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.pinch) { this.updatePinch(); return; }
      if (this.pinchLock) return;
    }
    this.mouse = this.toWorld(e);
    if (e.pointerType !== 'touch' && !!e.altKey !== this.alt) { this.alt = !!e.altKey; if (this.mode !== 'select') this.hooks.overlay(); }
    this.hooks.cursor(this.snapPt(this.mouse));
    if (this.wedit) {
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) { this.endWireEdit(e); return; } // ปล่อยปุ่มนอกหน้าต่าง
      this.dragWire(e); return;
    }
    if (this.pan) {
      const dx = e.clientX - this.pan.sx, dy = e.clientY - this.pan.sy;
      if (!this.pan.moved) {
        if (Math.abs(dx) <= this.pan.th && Math.abs(dy) <= this.pan.th) return;
        this.pan.moved = true; this.svg.classList.add('panning');
      }
      st.view.x = this.pan.vx + dx;
      st.view.y = this.pan.vy + dy;
      this.hooks.view(); return;
    }
    if (this.drag) {
      const c = st.comp(this.drag.id); if (!c) return;
      if (this.drag.touch && !this.drag.moved && Math.hypot(e.clientX - this.drag.sx, e.clientY - this.drag.sy) < TOUCH_MOVE_PX) return;
      const nx = this.mouse[0] - this.drag.ox, ny = this.mouse[1] - this.drag.oy;
      const g = this.gridStep(c.type);
      if (snapTo(nx, g) !== c.x || snapTo(ny, g) !== c.y) {
        if (!this.drag.recorded) { st.record(); this.drag.recorded = true; }
        if (c.parent) { delete c.parent; delete c.slot; }
        st.moveComp(c, nx, ny, g);
        this.drag.moved = true;
        this.hooks.changed({ solve: false, save: false });
      }
      return;
    }
    if (e.pointerType === 'touch') return; // นิ้วไม่มีการชี้ค้าง: ขั้วที่เลือกแสดงตอนแตะแล้ว
    this.hoverCursor(e);
    const term = this.termFromEvent(e);
    const prev = this.hoverTerm;
    this.hoverTerm = term;
    if (this.mode !== 'select' || term || prev) this.hooks.overlay();
  }

  onUp(e) {
    if (e?.pointerType === 'touch' && this.touchUp(e)) return;
    if (this.wedit) { this.endWireEdit(e); return; }
    if (this.pan) {
      const moved = this.pan.moved;
      this.pan = null;
      if (!this.space) this.svg.classList.remove('panning');
      if (moved) this.hooks.view(true);
      return;
    }
    if (this.drag) {
      const c = this.store.comp(this.drag.id);
      if (c && this.drag.moved && DEFS[c.type].din) this.reportSeat(this.store.seatDin(c));
      const moved = this.drag.moved, toggle = this.drag.toggle, knob = this.drag.knob;
      this.drag = null;
      if (moved) this.hooks.changed();
      else if (knob && c) this.hooks.adjust?.(c, knob);
      else if (toggle && c) this.hooks.toggle(c);
    }
  }

  onDbl(e) {
    if (this.mode !== 'select') return;
    if (e.target.closest('[data-wire]')) return; // ดับเบิลคลิกบนสายตรวจเองตอนกด (downCore) แล้ว
    const el = e.target.closest('[data-comp]');
    if (el) this.hooks.toggle(this.store.comp(el.dataset.comp));
  }

  // ลูกกลิ้ง = ซูม (ตรงจุดที่เมาส์ชี้), Shift+ลูกกลิ้ง = เลื่อนซ้าย-ขวา,
  // ปัดแนวนอนบนทัชแพด (deltaX) = เลื่อนซ้าย-ขวา
  onWheel(e) {
    e.preventDefault();
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    const dx = (e.deltaX || 0) * k, dy = (e.deltaY || 0) * k;
    if (e.shiftKey && !(e.ctrlKey || e.metaKey)) { const h = dx || dy; if (h) this.panBy(h, 0); return; }
    if (!(e.ctrlKey || e.metaKey) && Math.abs(dx) > Math.abs(dy)) { this.panBy(dx, 0); return; }
    const v = this.store.view, r = this.svg.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    if (!e.deltaY) return;
    const z = Math.min(3, Math.max(0.25, v.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
    v.x = mx - (mx - v.x) * (z / v.zoom);
    v.y = my - (my - v.y) * (z / v.zoom);
    v.zoom = z;
    this.hooks.view(true);
  }

  onKey(e) {
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
    const st = this.store;
    const ctrl = e.ctrlKey || e.metaKey;
    // Alt ค้าง = ไม่ดูดติดกริดชั่วคราว (กันเบราว์เซอร์ย้ายโฟกัสไปเมนูเมื่อกด Alt เปล่า ๆ)
    if (e.key === 'Alt') { e.preventDefault(); this.setAlt(true); return; }
    // G = เปิด/ปิดการดูดติดกริด (รับทั้งแป้นอังกฤษและแป้นไทยตำแหน่งเดียวกัน)
    if (!ctrl && !e.altKey && (e.key === 'g' || e.key === 'G' || e.code === 'KeyG')) { this.hooks.toggleSnap?.(); return; }
    // P = เริ่ม/หยุดจ่ายไฟ (รับแป้นไทยตำแหน่งเดียวกันด้วย)
    if (!ctrl && !e.altKey && (e.key === 'p' || e.key === 'P' || e.code === 'KeyP')) { this.hooks.togglePower?.(); return; }
    if (ctrl && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) { e.preventDefault(); this.hooks.undo(); return; }
    if (ctrl && (e.key === 'y' || e.key === 'Y' || ((e.key === 'z' || e.key === 'Z') && e.shiftKey))) { e.preventDefault(); this.hooks.redo(); return; }
    if (e.code === 'Space') { e.preventDefault(); this.space = true; this.svg.classList.add('panning'); return; }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key] && !ctrl && !e.altKey) {
      if (e.target.isContentEditable) return;
      e.preventDefault();
      const step = e.shiftKey ? 240 : 60, [ax, ay] = arrows[e.key];
      this.panBy(ax * step, ay * step);
      return;
    }
    if (e.key === 'Escape') {
      if (this.wedit) { this.abortWireEdit(); this.hooks.status('ยกเลิกการแก้แนวสาย — สายกลับที่เดิม'); return; }
      if (this.mode !== 'select') { this.cancel(); this.hooks.status('ยกเลิกแล้ว'); }
      else { st.selection = null; this.hooks.changed({ solve: false }); }
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (this.mode === 'wire') {
        if (this.draft.pts.length) this.draft.pts.pop(); else this.cancel();
        this.hooks.overlay();
      }
      return;
    }
    if (e.key === 'Delete') { this.hooks.deleteSelection(); return; }
    if (!ctrl && (e.key === 'c' || e.key === 'C')) { if (this.mode === 'probe' && this.probe.kind === 'clamp') this.cancel(); else this.startProbe('clamp'); return; }
    if (!ctrl && (e.key === 'v' || e.key === 'V')) { if (this.mode === 'probe' && this.probe.kind === 'volt') this.cancel(); else this.startProbe('volt'); return; }
    if (!ctrl && (e.key === 'i' || e.key === 'I')) { if (this.mode === 'probe' && this.probe.kind === 'insul') this.cancel(); else this.startProbe('insul'); return; }
    if (!ctrl && (e.key === 'e' || e.key === 'E')) { if (this.mode === 'probe' && this.probe.kind === 'earth') this.cancel(); else this.startProbe('earth'); return; }
    if (!ctrl && !e.altKey && (e.key === 't' || e.key === 'T' || e.code === 'KeyT')) { if (this.mode === 'probe' && this.probe.kind === 'tester') this.cancel(); else this.startProbe('tester'); return; }
    if (e.key === 'r' || e.key === 'R') {
      if (this.mode === 'place') { this.place.rot = (this.place.rot + 90) % 360; this.hooks.overlay(); return; }
      if (st.selection?.kind === 'comp') this.hooks.rotate(st.comp(st.selection.id));
    }
  }

  reportSeat(r) {
    if (r?.full) this.hooks.status('ตู้นี้ไม่มีช่องว่างพอสำหรับอุปกรณ์นี้ — เพิ่มจำนวนช่องตู้ หรือย้ายอุปกรณ์อื่นออกก่อน', 'warn');
    else if (r?.notAllowed) this.hooks.status('ช่องในตู้ติดตั้งได้เฉพาะเบรกเกอร์ (เมนหรือลูกย่อย) — วาง SPD และมิเตอร์ DIN ไว้นอกตู้', 'warn');
    else if (r?.seated) {
      const c = r.comp, plug = c && isPlugOn(c), mainBus = !!c?.props?._bus;
      const ab = r.absorbed, extra = ab && (ab.converted.length || ab.removed)
        ? ` · ตัดสายที่ขั้ว L ออกเดิม ${ab.removed} เส้น` + (ab.converted.length ? ` และเปลี่ยน ${ab.converted.join(', ')} เป็นแบบเสียบบัสบาร์ (ยังมีไฟเหมือนเดิม)` : '') : '';
      if (r.zone === 'main') this.hooks.status(plug ? 'ลูกย่อยแบบเสียบอยู่ในช่องเมน จะไม่ได้รับไฟจากบัสบาร์ — ควรย้ายไปช่องลูกย่อย' : mainBus ? 'ติดตั้งในช่องเมนแล้ว · ขา L ออกต่อลงบัสบาร์ภายใน (สาย N ออก ต้องเดินไปบาร์ N เอง)' + extra
        : r.rcdCab && c && BUS_MAINS.includes(c.type) ? 'ติดตั้งในช่องเมนแล้ว · ตู้นี้มีช่องเมนกันดูด: เดินสาย L ออกและ N ออกของเมนไปขั้ว L เข้าและ N เข้าของเมนกันดูด' : 'ติดตั้งในช่องเมนแล้ว', plug ? 'warn' : undefined);
      else if (r.zone === 'rcd') this.hooks.status(c?.type === 'rcd_main' ? 'ติดตั้งในช่องเมนกันดูดแล้ว · ขา L ออกต่อลงบัสบาร์ภายใน · เดินสาย L/N จากเมนเข้าขั้วบน และเดินสาย N ออกไปบาร์ N เอง' + extra
        : mainBus ? 'ช่องนี้ควรใช้เมนกันดูด (RCD/RCBO 2P) — เมนเบรกเกอร์ควรอยู่ช่องเมนซ้ายสุด' + extra : 'ช่องนี้เป็นช่องเมนกันดูด — ลูกย่อยควรย้ายไปแถวลูกย่อย', c?.type === 'rcd_main' ? undefined : 'warn');
      else this.hooks.status(plug ? 'เสียบบัสบาร์แล้ว · รับไฟ L จากบัสบาร์' + (c.type === 'rcbo' ? ' (เดินสาย N จากบาร์ N เข้าขั้ว N เข้าเอง)' : '') : 'ติดตั้งในช่องลูกย่อยแล้ว' + (c && (c.type === 'mcb' || c.type === 'rcbo') ? ' · แบบ 2 ขั้ว ต้องเดินสาย L เข้าเอง' : ''));
    }
  }
}

export { GRID };
