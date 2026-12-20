// editor.js — การควบคุมด้วยเมาส์และคีย์บอร์ดบนกระดาน CAD
// คลิกขั้ว → คลิกจุดหักมุม (หักฉาก 90°) → คลิกขั้วปลาย = เดินสาย
// คีย์ลัด: Esc ยกเลิก, Backspace ลบมุมล่าสุด, R หมุน, Delete ลบ, Ctrl+Z ย้อนกลับ, Ctrl+Y ทำซ้ำ,
//          คลิกก้านเบรกเกอร์/ปุ่มกดสวิตช์ = สับ (ตัวที่ทริป = รีเซ็ต), ดับเบิลคลิกอุปกรณ์ = สับ/เปิด-ปิด
// เลื่อนกระดาน: ลากพื้นที่ว่าง, Space+ลาก, ปุ่มกลางเมาส์, ปุ่มลูกศร (Shift = ก้าวใหญ่), Shift+ลูกกลิ้ง = ซ้าย-ขวา
// ซูม: ลูกกลิ้ง (ตรงจุดที่เมาส์ชี้)
// เครื่องมือวัด: C แคลมป์, V โวลต์มิเตอร์, I เครื่องวัดฉนวน (Megger), E เครื่องวัดดิน
import { DEFS, GRID, termWorld, suggestWireType, isPlugOn, BUS_MAINS } from './catalog.js';
import { snap } from './model.js';

export class Editor {
  constructor(svg, store, hooks) {
    this.svg = svg; this.store = store; this.hooks = hooks; // hooks: changed(opts), overlay(), status(msg), toggle(comp)
    this.mode = 'select';
    this.mouse = [0, 0];
    this.draft = null; this.place = null; this.drag = null; this.pan = null;
    this.space = false; this.hoverTerm = null;
    this.probe = null; // เครื่องมือวัด { kind: 'clamp' | 'volt' | 'insul' | 'earth', wire, at, a, b, rod }
    this.bind();
  }

  // ---------- พิกัด ----------
  toWorld(ev) {
    const r = this.svg.getBoundingClientRect(), v = this.store.view;
    return [(ev.clientX - r.left - v.x) / v.zoom, (ev.clientY - r.top - v.y) / v.zoom];
  }
  snapPt(p) { return [snap(p[0]), snap(p[1])]; }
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
    this.hooks.status('เดินสาย: คลิกจุดหักมุมบนกริด แล้วคลิกขั้วปลายทาง · Backspace = ลบมุมล่าสุด · Esc = ยกเลิก');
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
      volt: 'โวลต์มิเตอร์: คลิกขั้วแรก (สายวัดสีแดง) แล้วคลิกขั้วที่สอง (สายวัดสีดำ) · หลักดินใช้เป็นจุดอ้างอิงดินได้ · Esc = เลิกวัด',
      insul: 'เครื่องวัดฉนวน 500 V: สับเบรกเกอร์ลงก่อน แล้วคลิกขั้วที่ 1 (LINE) และขั้วที่ 2 (EARTH) · Esc = เลิกวัด',
      earth: 'เครื่องวัดดิน: คลิกที่หลักดินเพื่ออ่านค่าความต้านทานดิน · Esc = เลิกวัด',
    }[kind]);
    this.hooks.changed({ solve: false, save: false });
  }
  cancel() {
    const wasProbe = this.mode === 'probe';
    this.mode = 'select'; this.draft = null; this.place = null; this.drag = null; this.probe = null;
    this.svg.classList.remove('placing', 'probing');
    if (wasProbe) this.hooks.changed?.({ solve: false, save: false });
    this.hooks.overlay();
  }

  // ---------- เหตุการณ์ ----------
  bind() {
    const svg = this.svg;
    svg.addEventListener('pointerdown', (e) => this.onDown(e));
    svg.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    svg.addEventListener('dblclick', (e) => this.onDbl(e));
    svg.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    svg.addEventListener('contextmenu', (e) => { e.preventDefault(); if (this.mode !== 'select') this.cancel(); });
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => { if (e.code === 'Space') { this.space = false; svg.classList.remove('panning'); } });
  }

  // เริ่มเลื่อนกระดาน (soft = ลากจากพื้นที่ว่าง: ถือว่าเป็นการเลื่อนเมื่อขยับเกิน 3 px)
  startPan(e, soft = false) {
    const v = this.store.view;
    this.pan = { sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y, soft, moved: !soft };
    if (!soft) this.svg.classList.add('panning');
  }
  // เลื่อนกระดานตามจำนวนพิกเซลบนจอ
  panBy(dx, dy) {
    const v = this.store.view;
    v.x -= dx; v.y -= dy;
    this.hooks.view(true);
  }

  onDown(e) {
    const st = this.store;
    this.mouse = this.toWorld(e);
    if (e.button === 1 || this.space) { this.startPan(e); e.preventDefault(); return; }
    if (e.button !== 0) return;
    const term = this.termFromEvent(e);

    if (this.mode === 'probe') {
      const pr = this.probe;
      const wireEl = e.target.closest('[data-wire]');
      if (pr.kind === 'clamp' && wireEl) { pr.wire = wireEl.dataset.wire; pr.at = [...this.mouse]; }
      else if ((pr.kind === 'volt' || pr.kind === 'insul') && term) {
        if (!pr.a || pr.b) { pr.a = term; pr.b = null; } else pr.b = term;
      } else if (pr.kind === 'earth' && (term || e.target.closest('[data-comp]'))) {
        pr.rod = term ? term.c : e.target.closest('[data-comp]').dataset.comp;
      } else if (!term && !wireEl && !e.target.closest('[data-comp]')) { this.startPan(e, true); return; }
      this.hooks.changed({ solve: false, save: false });
      return;
    }
    if (this.mode === 'place') {
      const [x, y] = this.snapPt(this.mouse);
      st.record();
      const c = st.addComp(this.place.type, x, y, this.place.rot, this.place.props);
      const def = DEFS[c.type];
      if (def.din) this.reportSeat(st.lastSeat);
      st.selection = { kind: 'comp', id: c.id };
      if (!e.shiftKey) this.cancel();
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
      const c = st.comp(compEl.dataset.comp);
      st.selection = { kind: 'comp', id: c.id };
      // กดที่ก้านโยก/ปุ่มกด (data-toggle): ถ้าปล่อยโดยไม่ลากย้าย = สับอุปกรณ์
      const toggle = !!e.target.closest('[data-toggle]');
      this.drag = { id: c.id, ox: this.mouse[0] - c.x, oy: this.mouse[1] - c.y, recorded: false, moved: false, toggle };
      this.hooks.changed({ solve: false });
    } else if (wireEl) {
      st.selection = { kind: 'wire', id: wireEl.dataset.wire };
      this.hooks.changed({ solve: false });
    } else {
      // พื้นที่ว่าง: ยกเลิกการเลือก แล้วลากต่อเพื่อเลื่อนกระดานได้
      st.selection = null;
      this.hooks.changed({ solve: false });
      this.startPan(e, true);
    }
  }

  onMove(e) {
    const st = this.store;
    this.mouse = this.toWorld(e);
    this.hooks.cursor(this.snapPt(this.mouse));
    if (this.pan) {
      const dx = e.clientX - this.pan.sx, dy = e.clientY - this.pan.sy;
      if (!this.pan.moved) {
        if (Math.abs(dx) <= 3 && Math.abs(dy) <= 3) return;
        this.pan.moved = true; this.svg.classList.add('panning');
      }
      st.view.x = this.pan.vx + dx;
      st.view.y = this.pan.vy + dy;
      this.hooks.view(); return;
    }
    if (this.drag) {
      const c = st.comp(this.drag.id); if (!c) return;
      const nx = this.mouse[0] - this.drag.ox, ny = this.mouse[1] - this.drag.oy;
      if (snap(nx) !== c.x || snap(ny) !== c.y) {
        if (!this.drag.recorded) { st.record(); this.drag.recorded = true; }
        if (c.parent) { delete c.parent; delete c.slot; }
        st.moveComp(c, nx, ny);
        this.drag.moved = true;
        this.hooks.changed({ solve: false, save: false });
      }
      return;
    }
    const term = this.termFromEvent(e);
    const prev = this.hoverTerm;
    this.hoverTerm = term;
    if (this.mode !== 'select' || term || prev) this.hooks.overlay();
  }

  onUp() {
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
      const moved = this.drag.moved, toggle = this.drag.toggle;
      this.drag = null;
      if (moved) this.hooks.changed();
      else if (toggle && c) this.hooks.toggle(c);
    }
  }

  onDbl(e) {
    if (this.mode !== 'select') return;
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
