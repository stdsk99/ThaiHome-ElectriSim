// panels.js — แถบอุปกรณ์ (Palette) ด้านซ้าย และแผง Properties ด้านขวา
import { DEFS, PALETTE, WIRE_TYPES, WIRE_SIZES, WIRE_IZ, IZ_NOTE, LOAD_KINDS, termWorld, TEST_NOTE, DIMMER_NOTE, JOINT_R } from './catalog.js';
import { paletteIcon } from './render.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmtA = (I) => (I >= 10 ? I.toFixed(1) : I.toFixed(2));
const TRIP_TXT = { short: 'ลัดวงจร', magnetic: 'กระแสสูงทันที', overload: 'ใช้ไฟเกิน/ความร้อน', leak: 'ไฟรั่ว' };

// ---------- Palette ----------
// opts.solar = true: แสดงอุปกรณ์ของโหมดโซล่าเซลล์ด้วย (โหมดอื่นซ่อน) · เรียกซ้ำได้เมื่อเปลี่ยนโหมด
export function buildPalette(el, onPick, opts = {}) {
  const groups = {};
  PALETTE.forEach((item, i) => {
    if (item.solar && !opts.solar) return;
    const g = DEFS[item.type].group;
    (groups[g] ||= []).push({ item, i });
  });
  el.innerHTML = Object.entries(groups).map(([g, items]) => {
    let lastSub = null;
    return `
    <div class="pal-group"><div class="pal-title">${esc(g)}</div>
      ${items.map(({ item, i }) => {
        const head = item.sub && item.sub !== lastSub ? `<div class="pal-sub">${esc(item.sub)}</div>` : '';
        lastSub = item.sub || null;
        return `${head}<button class="pal-item${item.badge ? ' pal-main' : ''}" data-i="${i}" title="${esc(item.tip || DEFS[item.type].name)}">
        ${paletteIcon(item) || `<span class="pal-dot t-${item.type}"></span>`}<span class="pal-name">${esc(item.label || DEFS[item.type].name)}</span>
        ${item.badge ? `<span class="pal-badge">${esc(item.badge)}</span>` : ''}${DEFS[item.type].din ? `<span class="pal-din">${DEFS[item.type].din}M</span>` : ''}</button>`;
      }).join('')}
    </div>`;
  }).join('');
  el.onclick = (e) => {
    const b = e.target.closest('.pal-item'); if (!b) return;
    const item = PALETTE[Number(b.dataset.i)];
    onPick(item.type, item.preset || {});
  };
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
  if (spec.type === 'text') return `<input data-prop="${k}" type="text" maxlength="24" value="${esc(value)}" placeholder="เช่น แสงสว่าง ชั้น 1">`;
  if (spec.type === 'time') return `<input data-prop="${k}" type="time" step="600" value="${esc(value)}">`;
  if (spec.type === 'select') {
    return `<select data-prop="${k}">${spec.options.map((o) => `<option value="${esc(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
  }
  return `<input data-prop="${k}" type="number" min="${spec.min ?? ''}" max="${spec.max ?? ''}" step="${spec.step ?? 'any'}" value="${esc(value)}">`;
}

// โหมดโซล่าเซลล์: สถานะอินเวอร์เตอร์
const PV_BADGE = (pv) => !pv ? '<span class="badge off">ไม่ทำงาน (ใช้ได้ในโหมดโซล่าเซลล์ ตอนจ่ายไฟ)</span>'
  : pv.status === 'grid' ? `<span class="badge ok">จ่ายไฟ ${(pv.P / 1000).toFixed(2)} kW</span>`
  : pv.status === 'wait' ? '<span class="badge warn">รอต่อกลับ (นับถอยหลัง)</span>'
  : pv.status === 'island' ? '<span class="badge warn">ไฟย้อน! ระบบกันไฟย้อนเสีย</span>'
  : pv.status === 'nosun' ? '<span class="badge off">ไม่มีแดด</span>'
  : pv.swapped ? '<span class="badge warn">ต่อ L/N สลับ</span>'
  : '<span class="badge off">หยุดจ่าย (ไม่เห็นไฟการไฟฟ้า)</span>';

function compPanel(el, store, c, sim, act) {
  const def = DEFS[c.type];
  const info = sim?.comps[c.id] || {};
  const s = c.state || {};
  let status = '';
  if (def.toggle === 'onoff') status = s.tripped ? `<span class="badge warn">ทริป (${TRIP_TXT[s.tripped] || s.tripped})</span>` : s.on ? '<span class="badge ok">ON</span>' : '<span class="badge off">OFF</span>';
  if (def.toggle === 'pos2') status = `<span class="badge">ตำแหน่ง ${s.pos}</span>`;
  if (def.toggle === 'pos4') status = `<span class="badge">ท่า${s.pos === 'cross' ? 'ไขว้' : 'ตรง'}</span>`;
  if (def.timed) status = info.closed ? '<span class="badge ok">ON (หน้าสัมผัสต่อ)</span>' : info.enabled === false && sim?.hasSource ? '<span class="badge warn">ไม่มีไฟเลี้ยง</span>' : '<span class="badge off">OFF</span>';
  if (def.dimmer) status = info.factor > 0 ? `<span class="badge ok">${Math.round(info.factor * 100)}%</span>` : '<span class="badge off">ปิด</span>';
  if (c.type === 'jbox') { const j = info.joint; status = j?.heat === 'hot' ? '<span class="badge warn">จุดต่อร้อนอันตราย</span>' : j?.heat === 'warm' ? '<span class="badge warn">จุดต่อเริ่มร้อน</span>' : ''; }
  if (c.type === 'meter') status = s.blown ? '<span class="badge warn">ฟิวส์การไฟฟ้าขาด</span>' : sim?.hasSource ? '<span class="badge ok">จ่ายไฟ</span>' : '';
  if (def.inverter) status = PV_BADGE(info.pv);
  if (def.loads({ ...c, state: s }).length || def.faults) status += info.on ? ` <span class="badge ok">ทำงาน ${fmtA(info.I)} A</span>` : ' <span class="badge off">ไม่ได้รับไฟ</span>';

  const hideK = store.doc.mode === 'lv9' && c.type === 'jbox' ? ['loose', 'looseLevel'] : []; // ด่านหาจุดเสีย: ซ่อนค่าตั้งโจทย์
  const propsHtml = Object.entries(def.props).filter(([k, spec]) => !hideK.includes(k) && (!spec.show || spec.show(c.props))).map(([k, spec]) => field(spec.label, inputFor(k, spec, c.props[k]))).join('');
  const din = def.din ? `<div class="note">อุปกรณ์ราง DIN ขนาด ${def.din} โมดูล${c.parent ? ` · อยู่ในตู้ ${esc(store.comp(c.parent)?.label)} ช่อง ${c.slot + 1}–${c.slot + def.din}` : ' · ลากไปวางบนแถบรางในตู้เพื่อติดตั้ง'}</div>` : '';
  const bus = info.bus;
  const busRow = bus ? `<div class="kv"><span>บัสบาร์ L</span><b>${bus.fed ? (bus.live ? 'มีไฟ' : 'ไม่มีไฟ') : (c.props.rcdSlot === 'yes' ? 'ยังไม่มีเมนกันดูดในช่องเมนกันดูด' : 'ยังไม่มีเมนในช่องเมน')} · ${fmtA(bus.I)} / ${bus.rating} A · ลูกย่อยแบบเสียบ ${bus.feeds.length} ตัว</b></div>` : '';
  const cuInfo = c.type === 'consumer_unit' ? `${busRow}<div class="note">ช่องลูกย่อยใช้ไป ${store.usedModules(c)} จาก ${c.props.slots} ช่อง · ช่องเมน 2 โมดูลแยกด้านซ้าย${c.props.rcdSlot === 'yes' ? ' · ช่องเมนกันดูด 2 โมดูลถัดจากช่องเมน: ไฟเข้าเมน → เดินสาย L และ N จากเมนไปเมนกันดูด → เมนกันดูดจ่าย L ลงบัสบาร์ให้ลูกย่อยทุกตัว' : ' · เปิด "ช่องเมนกันดูด" ได้ที่ช่องเลือกด้านบน ถ้าต้องการเมน → เมนกันดูด → ลูกย่อย'} · ช่องในตู้ติดตั้งได้เฉพาะเบรกเกอร์ (วางผิดโซนได้แต่โปรแกรมเตือน) · เมนในช่องเมนจ่าย L ลงบัสบาร์ทองแดงเอง ลูกย่อยแบบเสียบรับ L จากบัสบาร์ ส่วนสาย N ต้องเดินเอง · บาร์ N (แนวตั้ง) และบาร์ G (ด้านบน) แยกกัน ต่อจุด N-G เองตามระบบ TN-C-S</div>` : '';
  const mountInfo = (c.type === 'mcb' || c.type === 'rcbo') ? `<div class="note">${c.props.mount === 'bus'
    ? 'แบบเสียบบัสบาร์: ไม่มีขั้ว L เข้าให้ต่อสาย รับไฟ L จากบัสบาร์เมื่ออยู่ในช่องลูกย่อย' + (c.type === 'rcbo' ? ' · ขั้ว N เข้า ต้องเดินสายจากบาร์ N เอง' : '')
    : 'แบบ 2 ขั้ว: ไม่ต่อบัสบาร์อัตโนมัติ ต้องเดินสาย L เข้า (และ N) เอง ใช้ฝึกต่อวงจรภายนอก วางในตู้หรือนอกตู้ก็ได้'}</div>` : '';

  // อุปกรณ์ชุดใหม่: ข้อมูลเฉพาะ
  let extra = '';
  if (c.type === 'switch4') extra = `<div class="note">ต่อคั่นกลางสาย Traveler ระหว่างสวิตช์ 2 ทาง 2 ตัว: T1 และ T2 ของสวิตช์ตัวแรกเข้า A1 และ A2 · B1 และ B2 ไป T1 และ T2 ของสวิตช์ตัวสุดท้าย · ท่าตรง A1–B1, A2–B2 · ท่าไขว้ A1–B2, A2–B1</div>`;
  if (def.dimmer) {
    const names = (info.loads || []).map((id) => store.comp(id)?.label).filter(Boolean);
    extra = `<div class="kv"><span>โหลดปลายทาง</span><b>${names.length ? esc(names.join(', ')) + ` · ${info.totW || 0} / ${c.props.maxW} W` : 'ยังไม่มี'}</b></div>
      <div class="note">ต่อแทนสวิตช์ 1 ทาง: L เข้า จากเบรกเกอร์ · L ออก ไปขั้ว L ของ${c.props.kind === 'fan' ? 'พัดลม' : 'หลอดไฟ'} · ระดับ 0/ปิด = ตัดวงจร</div>
      <div class="note small-note">* ${esc(DIMMER_NOTE)}</div>`;
  }
  if (def.motion) extra = `<div class="note">เซนเซอร์จับความเคลื่อนไหว: คลิกที่เลนส์บนกระดาน (หรือปุ่มด้านล่าง) = มีคนเดินผ่าน หน้าสัมผัสต่อแล้วตัดเองเมื่อครบเวลาที่ตั้ง (นับเป็นวินาทีจริง) · ${c.props.dark === 'yes' ? `ทำงานเฉพาะตอนมืด ${esc(c.props.on)}–${esc(c.props.off)} ตามนาฬิกาจำลอง` : 'ทำงานทั้งวัน'} · ต่อ L เข้า จากเบรกเกอร์, N จากสาย N (เลี้ยงวงจรในตัว), L ออก ไปโหลด · ไม่ต่อ N จะไม่ทำงาน · การตรวจพบคนไม่บันทึกในไฟล์</div>`;
  else if (def.timed) extra = `<div class="note">${c.type === 'photo_sw' ? 'สวิตช์แสงแดดจำลองความมืด/สว่างจากนาฬิกาบนแถบเครื่องมือ' : 'สวิตช์ตั้งเวลาเปิด-ปิดตามนาฬิกาบนแถบเครื่องมือ'} · ต่อ L เข้า จากเบรกเกอร์, N จากสาย N (เลี้ยงวงจรในตัว), L ออก ไปโหลด · ไม่ต่อ N จะไม่ทำงาน</div>`;
  if (c.type === 'jbox') {
    const j = info.joint;
    extra = (j && j.term && !hideK.length ? `<div class="kv"><span>จุดต่อขั้ว ${esc(j.term)}</span><b class="${j.heat === 'hot' ? 'bad-txt' : j.heat === 'warm' ? 'warn-txt2' : ''}">${j.level === 'open' ? 'หลุด ไม่มีกระแสผ่าน' : `${JOINT_R[j.level]} Ω · ${fmtA(j.I)} A · ร้อน ${j.P.toFixed(1)} W · แรงดันตก ${j.Vd.toFixed(1)} V`}</b></div>` : '')
      + `<div class="note">ขั้วในแถวเดียวกันต่อถึงกัน (L1–L4, N1–N4, G1–G4) · ใช้พักสายแยกไปหลายจุด · ${hideK.length ? 'ด่านหาจุดเสีย: ไม่บอกว่าขั้วไหนหลวม ใช้มัลติมิเตอร์โหมด Ω หรือสังเกตความร้อนเมื่อมีโหลด' : 'ตั้ง "ขั้วที่ต่อหลวม" เพื่อตั้งโจทย์'}: จุดต่อหลวมทำให้เกิดความร้อน (I²R) และแรงดันปลายทางตก โดยเบรกเกอร์ไม่ตัด</div>
      <div class="note small-note">* ${esc(TEST_NOTE)}</div>`;
  }
  if (c.type === 'fan' && info.on && info.scale !== undefined) extra = `<div class="kv"><span>รอบพัดลม (จากตัวปรับรอบ)</span><b>${Math.round(info.scale * 100)}%</b></div>`;
  if (c.type === 'earth_rod') extra = `<div class="note">กดปุ่ม "ดิน Ω" (E) แล้วคลิกหลักดินเพื่อวัดค่า · เกณฑ์ในโปรแกรม ≤ 5 Ω</div>`;

  let ctrl = '';
  if (def.toggle === 'onoff') ctrl += `<button data-act="toggle" class="btn ${s.on ? '' : 'primary'}">${s.on ? 'สับลง (OFF)' : s.tripped ? 'รีเซ็ต / สับขึ้น (ON)' : 'สับขึ้น (ON)'}</button>`;
  if (def.toggle === 'pos2') ctrl += `<button data-act="toggle" class="btn">โยกไปตำแหน่ง ${s.pos === 2 ? 1 : 2}</button>`;
  if (def.toggle === 'motion') ctrl += `<button data-act="toggle" class="btn primary">จำลองคนเดินผ่าน</button>`;
  if (def.toggle === 'pos4') ctrl += `<button data-act="toggle" class="btn">สลับเป็นท่า${s.pos === 'cross' ? 'ตรง' : 'ไขว้'}</button>`;
  if (c.type === 'meter' && s.blown) ctrl += `<button data-act="resetMeter" class="btn primary">เปลี่ยนฟิวส์ / รีเซ็ตมิเตอร์</button>`;
  let faults = '';
  if (def.faults) {
    faults = `<div class="sec-title">จำลองความผิดปกติ</div><div class="btn-row">
      <button data-act="fault" data-v="shortLN" class="btn danger ${s.fault === 'shortLN' ? 'active' : ''}">ลัดวงจร L-N</button>
      <button data-act="fault" data-v="shortLG" class="btn danger ${s.fault === 'shortLG' ? 'active' : ''}">ลัดวงจร L-G</button>
      <button data-act="fault" data-v="leak" class="btn danger ${s.fault === 'leak' ? 'active' : ''}">ไฟรั่ว 35 mA ลงโครง</button>
      <button data-act="fault" data-v="" class="btn">ยกเลิก</button></div>`;
  }
  const reading = def.meterKind === 'V' ? `<div class="reading">${info.V || 0} V</div>` : def.meterKind === 'A' ? `<div class="reading">${fmtA(info.I || 0)} A</div>` : '';
  const heat = act.heatOf ? act.heatOf(c.id) : 0;
  const thru = (def.protect || def.toggle ? `<div class="note">กระแสผ่านอุปกรณ์: ${fmtA(info.I || 0)} A</div>` : '')
    + (heat > 0 ? `<div class="heat-row"><span>ความร้อนสะสม (Thermal)</span><div class="heat-track"><div style="width:${Math.round(heat * 100)}%"></div></div><b>${Math.round(heat * 100)}%</b></div>` : '');
  const leakRow = info.leak !== undefined ? `<div class="kv"><span>กระแสรั่วที่ RCD วัดได้</span><b>${(info.leak * 1000).toFixed(1)} mA</b></div>` : '';
  const ck = info.check;
  const checkRow = ck ? `<div class="check ${ck.ok ? 'ok' : 'bad'}"><b>Ib ≤ In ≤ Iz ${ck.ok ? 'ผ่าน' : 'ไม่ผ่าน'}</b>
      <span>Ib (ใช้จริง) ${fmtA(ck.Ib)} A ${ck.Ib <= ck.In ? '≤' : '>'} In ${ck.In} A ${ck.In <= ck.Iz ? '≤' : '>'} Iz สาย ≈ ${ck.Iz} A<span class="star" title="${esc(IZ_NOTE)}">*</span></span></div>` : '';
  const loadRows = info.on && info.V && !def.meterKind ? `<div class="kv"><span>แรงดันที่เครื่อง</span><b>${info.V.toFixed(1)} V</b></div>
      <div class="kv"><span>แรงดันตกจากมิเตอร์</span><b class="${info.vdrop > 5 ? 'bad-txt' : ''}">${info.vdrop.toFixed(2)} %</b></div>
      <div class="kv"><span>กำลังไฟจริง</span><b>${(info.P || 0).toFixed(0)} W</b></div>` : '';
  const touchRow = def.faults && info.touchV > 1 ? `<div class="kv"><span>แรงดันสัมผัสที่โครง</span><b class="${info.touchV > 50 ? 'bad-txt' : ''}">${info.touchV.toFixed(0)} V</b></div>` : '';

  el.innerHTML = `<div class="p-head"><div class="p-type">${esc(def.name)}</div>${status}</div>
    ${field('ชื่อเรียก', `<input data-label value="${esc(c.label)}" maxlength="16">`)}
    ${propsHtml}${reading}${din}${mountInfo}${cuInfo}${extra}${thru}${leakRow}${checkRow}${loadRows}${touchRow}
    ${ctrl ? `<div class="btn-row">${ctrl}</div>` : ''}${faults}
    <div class="btn-row foot">
      ${def.noRotate || def.din ? '' : '<button data-act="rotate" class="btn">หมุน (R)</button>'}
      <button data-act="delete" class="btn danger-outline">ลบ (Delete)</button></div>
    ${def.toggle ? '<div class="hint">ดับเบิลคลิกที่อุปกรณ์บนกระดานเพื่อสับ/โยกได้เลย</div>' : ''}`;

  el.querySelector('[data-label]').addEventListener('change', (e) => act.setLabel(c, e.target.value.trim() || c.label));
  el.querySelectorAll('[data-prop]').forEach((inp) => inp.addEventListener('change', () => {
    const spec = def.props[inp.dataset.prop];
    let v = inp.value;
    if (spec.type === 'text') v = v.trim().slice(0, 24);
    else if (spec.type === 'time') { if (!/^\d{2}:\d{2}$/.test(v)) return; }
    else if (spec.type === 'number') { v = Number(v); if (!Number.isFinite(v)) return; v = Math.min(spec.max ?? v, Math.max(spec.min ?? v, v)); }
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
  const hidden = store.doc.mode === 'lv9'; // ด่านหาจุดเสีย: ไม่บอกความผิดปกติที่ซ่อนไว้
  el.innerHTML = `<div class="p-head"><div class="p-type">สายไฟ</div>
      ${st.live ? '<span class="badge live">มีไฟ (L)</span>' : st.neutral ? '<span class="badge">นิวทรัล</span>' : '<span class="badge off">ไม่มีไฟ</span>'}
      ${st.I > 0 ? `<span class="badge ${st.heat === 'hot' ? 'warn' : 'ok'}">${fmtA(st.I)} A</span>` : ''}</div>
    <div class="note">จาก ${esc(a?.label)} · ${esc(ta?.label)} → ${esc(b?.label)} · ${esc(tb?.label)}</div>
    ${field('ชนิด / สี', `<select data-w="type">${Object.entries(WIRE_TYPES).filter(([k, v]) => !v.dc || ['solar', 'solarws'].includes(store.doc.mode) || k === w.props.type).map(([k, v]) => `<option value="${k}" ${k === w.props.type ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>`)}
    ${field('ขนาดสาย (mm²)', `<select data-w="size">${WIRE_SIZES.map((v) => `<option value="${v}" ${Number(w.props.size) === v ? 'selected' : ''}>${v}</option>`).join('')}</select>`)}
    ${field('ความยาวสาย (m)', `<input data-w="length" type="number" min="0.1" max="500" step="0.5" value="${esc(w.props.length)}">`)}
    ${hidden ? '<div class="note">ด่านหาจุดเสีย: สภาพฉนวนและสายขาดในถูกซ่อนไว้ ใช้เครื่องมือวัดหาเอง แล้วกด "ชี้จุดเสีย" ที่แผงโจทย์</div>' : `${field('ฉนวนสาย (ใช้ตั้งโจทย์)', `<select data-w="insul">${[[0, 'ปกติ (วัดได้ > 200 MΩ)'], [0.5, 'เสื่อม (0.5 MΩ)'], [0.05, 'เสื่อมมาก (0.05 MΩ)']].map(([v, l]) => `<option value="${v}" ${(Number(w.props.insul) || 0) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`)}
    ${field('สภาพสาย (ใช้ตั้งโจทย์)', `<select data-w="cut"><option value="0" ${w.props.cut ? '' : 'selected'}>ปกติ</option><option value="1" ${w.props.cut ? 'selected' : ''}>ขาดใน (ภายนอกดูปกติ)</option></select>`)}`}
    <div class="sec-title">ค่าที่คำนวณได้</div>
    <div class="kv"><span>กระแสในสาย (แคลมป์)</span><b>${fmtA(st.I || 0)} A</b></div>
    <div class="kv"><span>ความต้านทานสาย</span><b>${(st.R || 0).toFixed(3)} Ω</b></div>
    <div class="kv"><span>แรงดันตกในสายเส้นนี้</span><b>${(st.Vd || 0).toFixed(2)} V</b></div>
    <div class="kv"><span>ใช้ไปของพิกัด Iz</span><b class="${st.heat === 'hot' ? 'bad-txt' : st.heat === 'warm' ? 'warn-txt2' : ''}">${((st.ratio || 0) * 100).toFixed(0)} %</b></div>
    <div class="kv"><span>อุณหภูมิสายโดยประมาณ</span><b class="${st.heat === 'hot' ? 'bad-txt' : ''}">${(st.temp || 40).toFixed(0)} °C</b></div>
    <div class="note">Iz ≈ ${iz ? `${iz} A (ตาราง 5-20 กลุ่ม 2)` : '-'} <span class="star" title="${esc(IZ_NOTE)}">*</span> · ฉนวน PVC ทนได้ 70°C</div>
    ${!hidden && w.props.cut ? '<div class="warn-box">สายเส้นนี้ขาดข้างใน — ไม่มีกระแสผ่าน วัดโอห์มได้ OL · แก้โดยเปลี่ยนสายใหม่ (ตั้งเป็น "ปกติ")</div>' : ''}
    ${!hidden && Number(w.props.insul) > 0 ? `<div class="warn-box">ฉนวนสายเส้นนี้เสื่อม (${w.props.insul} MΩ) — วัดด้วยเครื่องวัดฉนวนจะไม่ผ่านเกณฑ์ 1 MΩ · แก้โดยเปลี่ยนสายใหม่ (ตั้งเป็น "ปกติ")</div>` : ''}
    <div class="note small-note">* ${esc(IZ_NOTE)}</div>
    <div class="hint">ย้ายแนวสาย: ลากช่วงสายบนกระดาน · ลากจุดกลม = ย้ายมุม · ดับเบิลคลิกบนสาย = เพิ่มจุด · คลิกขวาที่จุด (นิ้ว: แตะค้าง) = ลบจุด · ลากสี่เหลี่ยมที่ปลายสายไปขั้วอื่น = ย้ายปลายสาย</div>
    <div class="btn-row foot"><button data-act="delete" class="btn danger-outline">ลบสาย (Delete)</button></div>`;
  el.querySelectorAll('[data-w]').forEach((inp) => inp.addEventListener('change', () => {
    let v = inp.value;
    if (inp.dataset.w === 'insul') { v = Number(v); v = v > 0 ? v : null; } // ปกติ = ลบค่าออก (ไฟล์เดิมไม่เปลี่ยน)
    else if (inp.dataset.w === 'cut') v = v === '1' ? true : null;
    else if (inp.dataset.w !== 'type') { v = Number(v); if (!Number.isFinite(v) || v <= 0) return; }
    act.setWireProp(w, inp.dataset.w, v);
  }));
  el.querySelector('[data-act="delete"]').addEventListener('click', () => act.deleteSelection());
}

function boardPanel(el, store, sim) {
  const d = store.doc;
  const loads = d.comps.filter((c) => sim?.comps[c.id]?.on && DEFS[c.type].loads({ ...c, state: c.state }).length);
  el.innerHTML = `<div class="p-head"><div class="p-type">ภาพรวมกระดาน</div>
      ${sim?.hasSource ? '<span class="badge ok">มีไฟเข้า</span>' : sim?.dead ? '<span class="badge off">หยุดจ่ายไฟ</span>' : '<span class="badge off">ไม่มีไฟ</span>'}</div>
    <div class="kv"><span>อุปกรณ์</span><b>${d.comps.length}</b></div>
    <div class="kv"><span>สายไฟ</span><b>${d.wires.length}</b></div>
    <div class="kv"><span>โหลดที่ทำงาน</span><b>${loads.length}</b></div>
    <div class="kv"><span>กำลังไฟรวม</span><b>${(sim?.totalP || 0).toFixed(0)} W</b></div>
    <div class="kv"><span>กระแสรวม (โดยประมาณ)</span><b>${fmtA(sim?.totalI || 0)} A</b></div>
    ${sim?.dead ? `<div class="sec-title">ตรวจก่อนจ่ายไฟ</div>
      <div class="note small-note">ยังไม่จ่ายไฟ: ตรวจเฉพาะการต่อสาย (จุดต่อ N-G สายดิน สีสาย ช่องในตู้ ขนาดสายกับเบรกเกอร์) · กด "▶ จ่ายไฟ" (P) เพื่อทดสอบการทำงานจริง</div>
      ${(sim.warnings || []).length ? '' : '<div class="ok-box">ไม่พบจุดผิดที่ตรวจได้ก่อนจ่ายไฟ</div>'}` : ''}
    ${(sim?.warnings || []).map((w) => `<div class="warn-box ${w.startsWith('อันตราย') ? 'danger' : ''}">${esc(w)}</div>`).join('')}
    ${(sim?.notes || []).map((w) => `<div class="ok-box">${esc(w)}</div>`).join('')}
    <div class="sec-title">วิธีใช้ย่อ</div>
    <ul class="help">
      <li>ปุ่ม "▶ จ่ายไฟ" / "■ หยุดจ่ายไฟ" (P): ต่อสายตอนไม่มีไฟ แล้วกดจ่ายไฟเพื่อทดสอบ · เปิดงานขึ้นมาจะเริ่มที่ไม่มีไฟเสมอ</li>
      <li>คลิกอุปกรณ์ในแถบซ้าย แล้วคลิกบนกระดานเพื่อวาง</li>
      <li>อุปกรณ์ราง DIN ให้วางบนแถบรางในตู้ จะเข้าช่องเอง</li>
      <li>เดินสาย: คลิกขั้ว → คลิกจุดหักมุม → คลิกขั้วปลาย</li>
      <li>แก้แนวสาย: กดบนสายแล้วลาก = ย้ายช่วงสาย · สายที่เลือกมีจุดกลม (ลากย้ายมุม · คลิกขวา = ลบ) และสี่เหลี่ยมที่ปลายสาย (ลากไปขั้วอื่น = ย้ายปลายสาย) · ดับเบิลคลิกบนสาย = เพิ่มจุด</li>
      <li>คลิกที่ก้านเบรกเกอร์หรือปุ่มกดสวิตช์ เพื่อสับหรือโยก (ตัวที่ทริป คลิกครั้งเดียวรีเซ็ต) · คลิกส่วนอื่นเพื่อเลือก/ลากย้าย</li>
      <li>เลื่อนกระดาน: ลากพื้นที่ว่าง · ปุ่มลูกศร (กด Shift ค้าง = ก้าวใหญ่) · Shift + ลูกกลิ้ง = ซ้าย-ขวา</li>
      <li>ซูม: หมุนลูกกลิ้ง (ตรงจุดที่เมาส์ชี้) · ปุ่ม "พอดีจอ" = เห็นงานทั้งหมด</li>
      <li>Ctrl+Z ย้อนกลับ · Ctrl+Y ทำซ้ำ · Delete ลบ · R หมุน</li>
      <li>แคลมป์มิเตอร์ (C): คลิกสายเพื่ออ่านกระแส</li>
      <li>มัลติมิเตอร์ (V): คลิกขั้วที่ 1 แล้วขั้วที่ 2 · เลือก V แรงดัน / Ω โอห์ม / ♪ เสียงต่อเนื่อง ในกล่องผลวัด (Ω และเสียงต่อเนื่องวัดตอนไม่มีไฟ)</li><li>ไขควงเช็คไฟ (T): แตะขั้ว หลอดในด้ามติด = มีไฟ</li>
      <li>เครื่องวัดฉนวน (I): สับเบรกเกอร์ลงก่อน คลิกขั้วสาย L แล้วบาร์ G · ผ่านเมื่อ ≥ 1 MΩ</li>
      <li>เครื่องวัดดิน (E): คลิกที่หลักดิน · ผ่านเมื่อ ≤ 5 Ω</li>
      <li>นาฬิกาบนแถบเครื่องมือ: เลื่อนเวลาเพื่อทดสอบสวิตช์แสงแดดและสวิตช์ตั้งเวลา</li>
      <li>จุดต่อ N-G (TN-C-S): เดินสายจาก N ก่อน RCD ไปบาร์ G 1 จุด</li>
      <li>เมนในช่องเมนจ่าย L ลงบัสบาร์เอง ลูกย่อยแบบเสียบรับ L จากบัสบาร์ ส่วนสาย N ออกของเมนต้องเดินไปบาร์ N เอง</li>
    </ul>
    <div class="note small-note">* ${esc(IZ_NOTE)}</div>`;
}

export { LOAD_KINDS };
