// panels.js — แถบอุปกรณ์ (Palette) ด้านซ้าย และแผง Properties ด้านขวา
import { DEFS, PALETTE, WIRE_TYPES, WIRE_SIZES, WIRE_IZ, IZ_NOTE, LOAD_KINDS, termWorld } from './catalog.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmtA = (I) => (I >= 10 ? I.toFixed(1) : I.toFixed(2));

// ---------- Palette ----------
export function buildPalette(el, onPick) {
  const groups = {};
  PALETTE.forEach((item, i) => {
    const g = DEFS[item.type].group;
    (groups[g] ||= []).push({ item, i });
  });
  el.innerHTML = Object.entries(groups).map(([g, items]) => `
    <div class="pal-group"><div class="pal-title">${esc(g)}</div>
      ${items.map(({ item, i }) => `<button class="pal-item" data-i="${i}" title="${esc(DEFS[item.type].name)}">
        <span class="pal-dot t-${item.type}"></span>${esc(item.label || DEFS[item.type].name)}
        ${DEFS[item.type].din ? `<span class="pal-din">${DEFS[item.type].din}M</span>` : ''}</button>`).join('')}
    </div>`).join('');
  el.addEventListener('click', (e) => {
    const b = e.target.closest('.pal-item'); if (!b) return;
    const item = PALETTE[Number(b.dataset.i)];
    onPick(item.type, item.preset || {});
  });
}

// ---------- Properties ----------
export function renderProperties(el, store, sim, act) {
  const s = store.selection;
  if (s?.kind === 'comp') { const c = store.comp(s.id); if (c) return compPanel(el, store, c, sim, act); }
  if (s?.kind === 'wire') { const w = store.wire(s.id); if (w) return wirePanel(el, store, w, sim, act); }
  return boardPanel(el, store, sim);
}

function field(label, inner) { return `<label class="fld"><span>${esc(label)}</span>${inner}</label>`; }

function inputFor(k, spec, value) {
  if (spec.type === 'select') {
    return `<select data-prop="${k}">${spec.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  }
  return `<input data-prop="${k}" type="number" min="${spec.min ?? ''}" max="${spec.max ?? ''}" step="${spec.step ?? 'any'}" value="${esc(value)}">`;
}

function compPanel(el, store, c, sim, act) {
  const def = DEFS[c.type];
  const info = sim?.comps[c.id] || {};
  const s = c.state || {};
  let status = '';
  if (def.toggle === 'onoff') status = s.tripped ? `<span class="badge warn">ทริป (ลัดวงจร)</span>` : s.on ? '<span class="badge ok">ON</span>' : '<span class="badge off">OFF</span>';
  if (def.toggle === 'pos2') status = `<span class="badge">ตำแหน่ง ${s.pos}</span>`;
  if (c.type === 'meter') status = s.blown ? '<span class="badge warn">ฟิวส์การไฟฟ้าขาด</span>' : sim?.hasSource ? '<span class="badge ok">จ่ายไฟ</span>' : '';
  if (def.loads({ ...c, state: s }).length || def.faults) status += info.on ? ` <span class="badge ok">ทำงาน ${fmtA(info.I)} A</span>` : ' <span class="badge off">ไม่ได้รับไฟ</span>';

  const propsHtml = Object.entries(def.props).map(([k, spec]) => field(spec.label, inputFor(k, spec, c.props[k]))).join('');
  const din = def.din ? `<div class="note">อุปกรณ์ราง DIN ขนาด ${def.din} โมดูล${c.parent ? ` · อยู่ในตู้ ${esc(store.comp(c.parent)?.label)} ช่อง ${c.slot + 1}–${c.slot + def.din}` : ' · ลากไปวางบนแถบรางในตู้เพื่อติดตั้ง'}</div>` : '';
  const cuInfo = c.type === 'consumer_unit' ? `<div class="note">ใช้ไป ${store.usedModules(c)} จาก ${c.props.slots} ช่อง · บาร์ N และบาร์ G แยกกัน (ต่อจุด N-G เองตามระบบ TN-C-S)</div>` : '';

  let ctrl = '';
  if (def.toggle === 'onoff') ctrl += `<button data-act="toggle" class="btn ${s.on ? '' : 'primary'}">${s.on ? 'สับลง (OFF)' : s.tripped ? 'รีเซ็ต / สับขึ้น (ON)' : 'สับขึ้น (ON)'}</button>`;
  if (def.toggle === 'pos2') ctrl += `<button data-act="toggle" class="btn">โยกไปตำแหน่ง ${s.pos === 2 ? 1 : 2}</button>`;
  if (c.type === 'meter' && s.blown) ctrl += `<button data-act="resetMeter" class="btn primary">เปลี่ยนฟิวส์ / รีเซ็ตมิเตอร์</button>`;
  let faults = '';
  if (def.faults) {
    faults = `<div class="sec-title">จำลองความผิดปกติ</div><div class="btn-row">
      <button data-act="fault" data-v="shortLN" class="btn danger ${s.fault === 'shortLN' ? 'active' : ''}">ลัดวงจร L-N</button>
      <button data-act="fault" data-v="shortLG" class="btn danger ${s.fault === 'shortLG' ? 'active' : ''}">ลัดวงจร L-G</button>
      <button class="btn" disabled title="เปิดใช้ในช่วง 2">ไฟรั่ว 35 mA (ช่วง 2)</button>
      <button data-act="fault" data-v="" class="btn">ยกเลิก</button></div>`;
  }
  const reading = def.meterKind === 'V' ? `<div class="reading">${info.V || 0} V</div>` : def.meterKind === 'A' ? `<div class="reading">${fmtA(info.I || 0)} A</div>` : '';
  const thru = def.protect || def.toggle ? `<div class="note">กระแสผ่านอุปกรณ์: ${fmtA(info.I || 0)} A</div>` : '';

  el.innerHTML = `<div class="p-head"><div class="p-type">${esc(def.name)}</div>${status}</div>
    ${field('ชื่อเรียก', `<input data-label value="${esc(c.label)}" maxlength="16">`)}
    ${propsHtml}${reading}${din}${cuInfo}${thru}
    ${ctrl ? `<div class="btn-row">${ctrl}</div>` : ''}${faults}
    <div class="btn-row foot">
      ${def.noRotate || def.din ? '' : '<button data-act="rotate" class="btn">หมุน (R)</button>'}
      <button data-act="delete" class="btn danger-outline">ลบ (Delete)</button></div>
    ${def.toggle ? '<div class="hint">ดับเบิลคลิกที่อุปกรณ์บนกระดานเพื่อสับ/โยกได้เลย</div>' : ''}`;

  el.querySelector('[data-label]').addEventListener('change', (e) => act.setLabel(c, e.target.value.trim() || c.label));
  el.querySelectorAll('[data-prop]').forEach((inp) => inp.addEventListener('change', () => {
    const spec = def.props[inp.dataset.prop];
    let v = inp.value;
    if (spec.type === 'number') { v = Number(v); if (!Number.isFinite(v)) return; v = Math.min(spec.max ?? v, Math.max(spec.min ?? v, v)); }
    else if (spec.options.every((o) => typeof o.value === 'number')) v = Number(v);
    act.setProp(c, inp.dataset.prop, v);
  }));
  el.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (a === 'toggle') act.toggle(c);
    if (a === 'resetMeter') act.setState(c, { blown: false });
    if (a === 'fault') act.setState(c, { fault: b.dataset.v || null });
    if (a === 'rotate') act.rotate(c);
    if (a === 'delete') act.deleteSelection();
  }));
}

function wirePanel(el, store, w, sim, act) {
  const st = sim?.wires[w.id] || {};
  const a = store.comp(w.from.c), b = store.comp(w.to.c);
  const ta = termWorld(a, w.from.t), tb = termWorld(b, w.to.t);
  const iz = WIRE_IZ[w.props.size];
  el.innerHTML = `<div class="p-head"><div class="p-type">สายไฟ</div>
      ${st.live ? '<span class="badge live">มีไฟ (L)</span>' : st.neutral ? '<span class="badge">นิวทรัล</span>' : '<span class="badge off">ไม่มีไฟ</span>'}
      ${st.I > 0 ? `<span class="badge ok">${fmtA(st.I)} A</span>` : ''}</div>
    <div class="note">จาก ${esc(a?.label)} · ${esc(ta?.label)} → ${esc(b?.label)} · ${esc(tb?.label)}</div>
    ${field('ชนิด / สี', `<select data-w="type">${Object.entries(WIRE_TYPES).map(([k, v]) => `<option value="${k}" ${k === w.props.type ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>`)}
    ${field('ขนาดสาย (mm²)', `<select data-w="size">${WIRE_SIZES.map((v) => `<option value="${v}" ${Number(w.props.size) === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
    ${field('ความยาวสาย (m)', `<input data-w="length" type="number" min="0.1" max="500" step="0.5" value="${esc(w.props.length)}">`)}
    <div class="note">Iz โดยประมาณ ≈ ${iz ? `${iz[0]}–${iz[1]} A` : '-'} <span class="star" title="${esc(IZ_NOTE)}">*</span></div>
    <div class="note small-note">* ${esc(IZ_NOTE)}</div>
    <div class="hint">การตรวจ Ib ≤ In ≤ Iz, สายร้อน และแรงดันตก จะเปิดใช้ในช่วง 2</div>
    <div class="btn-row foot"><button data-act="delete" class="btn danger-outline">ลบสาย (Delete)</button></div>`;
  el.querySelectorAll('[data-w]').forEach((inp) => inp.addEventListener('change', () => {
    let v = inp.value;
    if (inp.dataset.w !== 'type') { v = Number(v); if (!Number.isFinite(v) || v <= 0) return; }
    act.setWireProp(w, inp.dataset.w, v);
  }));
  el.querySelector('[data-act="delete"]').addEventListener('click', () => act.deleteSelection());
}

function boardPanel(el, store, sim) {
  const d = store.doc;
  const loads = d.comps.filter((c) => sim?.comps[c.id]?.on && DEFS[c.type].loads({ ...c, state: c.state }).length);
  el.innerHTML = `<div class="p-head"><div class="p-type">ภาพรวมกระดาน</div>
      ${sim?.hasSource ? '<span class="badge ok">มีไฟเข้า</span>' : '<span class="badge off">ไม่มีไฟ</span>'}</div>
    <div class="kv"><span>อุปกรณ์</span><b>${d.comps.length}</b></div>
    <div class="kv"><span>สายไฟ</span><b>${d.wires.length}</b></div>
    <div class="kv"><span>โหลดที่ทำงาน</span><b>${loads.length}</b></div>
    <div class="kv"><span>กำลังไฟรวม</span><b>${(sim?.totalP || 0).toFixed(0)} W</b></div>
    <div class="kv"><span>กระแสรวม (โดยประมาณ)</span><b>${fmtA(sim?.totalI || 0)} A</b></div>
    ${(sim?.warnings || []).map((w) => `<div class="warn-box">${esc(w)}</div>`).join('')}
    <div class="sec-title">วิธีใช้ย่อ</div>
    <ul class="help">
      <li>คลิกอุปกรณ์ในแถบซ้าย แล้วคลิกบนกระดานเพื่อวาง</li>
      <li>อุปกรณ์ราง DIN ให้วางบนแถบรางในตู้ จะเข้าช่องเอง</li>
      <li>เดินสาย: คลิกขั้ว → คลิกจุดหักมุม → คลิกขั้วปลาย</li>
      <li>ดับเบิลคลิกเบรกเกอร์/สวิตช์ เพื่อสับหรือโยก</li>
      <li>Space + ลาก = เลื่อนกระดาน · Scroll = ซูม</li>
      <li>Ctrl+Z ย้อนกลับ · Ctrl+Y ทำซ้ำ · Delete ลบ · R หมุน</li>
    </ul>
    <div class="note small-note">* ${esc(IZ_NOTE)}</div>`;
}

export { LOAD_KINDS };
