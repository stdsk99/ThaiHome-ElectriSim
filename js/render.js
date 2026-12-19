// render.js — วาดกระดาน CAD ด้วย SVG (อุปกรณ์ สายไฟ ขั้วต่อ และสิ่งที่กำลังวาด)
import { DEFS, WIRE_TYPES, CU, MOD, termWorld, rotatePt, LOAD_KINDS, cuSlots, cuWidth, cuHeight, cuBarCount, isPlugOn, busRating } from './catalog.js';
import { key } from './solver.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmtA = (I) => (I >= 10 ? I.toFixed(1) : I.toFixed(2));

// เส้นหักฉาก 90°: ถ้าจุดถัดไปไม่อยู่แนวเดียวกัน จะเติมจุดหักมุมให้ (แนวนอนก่อน)
export function orthoRoute(points) {
  const out = [];
  for (const p of points) {
    const q = out[out.length - 1];
    if (q && q[0] !== p[0] && q[1] !== p[1]) out.push([p[0], q[1]]);
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push([p[0], p[1]]);
  }
  return out;
}
const pathD = (pts) => pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + p[1]).join(' ');

export function wirePoints(store, w) {
  const a = termWorld(store.comp(w.from.c), w.from.t);
  const b = termWorld(store.comp(w.to.c), w.to.t);
  if (!a || !b) return null;
  return orthoRoute([[a.x, a.y], ...w.pts, [b.x, b.y]]);
}

// ---------- รูปอุปกรณ์ (พิกัดภายในอุปกรณ์ ก่อนหมุน) ----------
// คันโยกเบรกเกอร์: ขึ้น = ON (เขียว), ลง = OFF (แดง), กลาง = TRIP (ส้ม)
function lever(on, tripped, x = 0) {
  const col = tripped ? '#f39c12' : on ? '#27ae60' : '#c0392b';
  const y = tripped ? -8 : on ? -17 : 1;
  return `<rect x="${x - 7}" y="-19" width="14" height="36" rx="3" class="lever-slot"/>
    <rect x="${x - 6}" y="${y}" width="12" height="15" rx="2" fill="${col}"/>`;
}
// หน้าอุปกรณ์ราง DIN แบบเหมือนจริง: บล็อกขั้วสกรูบน/ล่าง ป้ายพิกัด ป้ายชื่อด้านใน (ไม่ทับขั้ว)
function dinBody(w, title, sub, c, opts = {}) {
  const xs = opts.screws || (w >= 80 ? [-20, 20] : [0]);
  const screw = (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" class="screw"/><line x1="${x - 2.5}" y1="${y}" x2="${x + 2.5}" y2="${y}" class="screw-slot"/>`;
  const screws = (y) => xs.map((x) => screw(x, y)).join('');
  const bottomScrews = opts.noBottom ? '' : `<rect x="${-w / 2 + 2}" y="38" width="${w - 4}" height="11" rx="2" class="din-term"/>${screws(44)}`;
  const trip = c.state?.tripped;
  // แบบเสียบบัสบาร์: ด้าน L บนเป็นปากคีบทองแดงเสียบบัสบาร์ (ไม่มีสกรูให้ต่อสาย)
  const busX = opts.busX;
  const topScrews = xs.filter((x) => x !== busX).map((x) => screw(x, -44)).join('');
  const clip = busX === undefined ? '' : `<rect x="${busX - 8}" y="-49" width="16" height="11" rx="2" class="bus-clip"/><text x="${busX}" y="-41" class="bus-clip-txt">BUS</text>`;
  return `<rect x="${-w / 2}" y="-50" width="${w}" height="100" rx="5" class="din ${busX === undefined ? '' : 'plug-on'}"/>
    <rect x="${-w / 2 + 2}" y="-49" width="${w - 4}" height="11" rx="2" class="din-term"/>${topScrews}${clip}${bottomScrews}
    <text x="0" y="-26" class="tiny b">${esc(title)}</text>
    <text x="0" y="27" class="tiny ${trip ? 'trip-txt' : ''}">${esc(trip ? 'TRIP' : sub)}</text>
    <text x="0" y="36" class="tiny b label-in">${esc(c.label)}</text>
    ${opts.heat > 0 ? `<rect x="${w / 2 - 6}" y="${16 - 34 * Math.min(1, opts.heat)}" width="4" height="${34 * Math.min(1, opts.heat)}" class="heat-bar"/>` : ''}`;
}

function drawShape(c, info, ui) {
  const def = DEFS[c.type], p = c.props, s = c.state || {};
  switch (c.type) {
    case 'meter':
      return `<rect x="-60" y="-70" width="120" height="140" rx="10" class="body meter"/>
        <rect x="-44" y="-52" width="88" height="34" rx="3" class="lcd"/>
        <text x="0" y="-30" class="lcd-txt">kWh 0 0 1 2 3</text>
        <circle cx="0" cy="10" r="16" class="dial"/><line x1="-14" y1="10" x2="14" y2="10" class="dial-line"/>
        <text x="0" y="45" class="small b">มิเตอร์ 1 เฟส</text><text x="0" y="60" class="small">${esc(p.rating)}</text>
        ${s.blown ? '<line x1="-56" y1="-66" x2="56" y2="66" class="blown"/><line x1="56" y1="-66" x2="-56" y2="66" class="blown"/><text x="0" y="-60" class="small blown-txt">ฟิวส์การไฟฟ้าขาด</text>' : ''}`;
    case 'earth_rod':
      return `<line x1="0" y1="-30" x2="0" y2="22" class="rod"/>
        <line x1="-24" y1="22" x2="24" y2="22" class="rod"/><line x1="-16" y1="30" x2="16" y2="30" class="rod"/><line x1="-8" y1="38" x2="8" y2="38" class="rod"/>
        <text x="30" y="0" class="small" text-anchor="start">หลักดิน</text>`;
    case 'consumer_unit': {
      const n = cuSlots(p.slots), W = cuWidth(n), H = cuHeight(n), k = cuBarCount(n);
      const subW = n * MOD, gx0 = W - 60 - 20 * (k - 1);
      let ticks = '';
      for (let i = 0; i < n; i++) {
        const x = CU.subX0 + i * MOD;
        ticks += `<text x="${x + 20}" y="${CU.top - 6}" class="tiny muted">${i + 1}</text>`;
        if (i) ticks += `<line x1="${x}" y1="${CU.top}" x2="${x}" y2="${CU.bottom}" class="slot-line"/>`;
      }
      const used = ui.usedModules(c);
      const bus = info?.bus, bx0 = CU.mainX0 + MOD, bx1 = CU.subX0 + subW - 4;
      const busTxt = `บัสบาร์ L ${busRating(c)}A` + (bus?.I ? ` · ${fmtA(bus.I)} A` : '');
      const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="6" class="cu-hole"/>`;
      return `<rect x="0" y="0" width="${W}" height="${H}" rx="14" class="cu"/>
        ${hole(22, 22)}${hole(W - 22, 22)}${hole(22, H - 22)}${hole(W - 22, H - 22)}
        <text x="84" y="30" class="tiny muted" text-anchor="start">↓ สายเมนเข้า L/N</text>
        <rect x="${gx0 - 12}" y="${CU.gBarY - 8}" width="${W - 48 - gx0 + 12}" height="16" rx="3" class="bar-g"/>
        <text x="${gx0 - 20}" y="${CU.gBarY + 4}" class="small b" text-anchor="end">G</text>
        <line x1="${W - 48}" y1="${CU.gBarY}" x2="${W - 6}" y2="${CU.gBarY}" class="g-exit"/>
        <text x="${W - 8}" y="${CU.gBarY - 10}" class="tiny muted" text-anchor="end">→ หลักดิน</text>
        <rect x="${CU.nBarX - 8}" y="${CU.nBarY0 - 12}" width="16" height="${20 * (k - 1) + 24}" rx="3" class="bar-n"/>
        <text x="${CU.nBarX}" y="${CU.nBarY0 - 18}" class="small b">N</text>
        <rect x="${CU.mainX0 - 4}" y="${CU.top}" width="${CU.mainMods * MOD + 8}" height="${CU.bottom - CU.top}" class="rail-zone main-zone"/>
        <text x="${CU.mainX0 + MOD}" y="${CU.top - 6}" class="tiny b">เมน</text>
        <line x1="${CU.divX}" y1="${CU.top - 16}" x2="${CU.divX}" y2="${CU.bottom + 16}" class="cu-divider"/>
        <rect x="${CU.subX0}" y="${CU.top}" width="${subW}" height="${CU.bottom - CU.top}" class="rail-zone"/>
        <rect x="${CU.mainX0 - 8}" y="${CU.yCenter - 8}" width="${CU.subX0 + subW + 8 - CU.mainX0 + 8}" height="16" class="rail"/>
        <g class="busbar ${bus?.live ? 'live' : ''} ${bus && bus.I > bus.rating ? 'over' : ''}">
          <rect x="${bx0}" y="${CU.busY - 5}" width="${bx1 - bx0}" height="10" rx="2" class="bus-cu"/>
          ${Array.from({ length: n }, (_, i) => `<rect x="${CU.subX0 + i * MOD + 16}" y="${CU.busY - 9}" width="8" height="18" rx="1" class="bus-fin"/>`).join('')}
        </g>
        ${ticks}
        <rect x="${CU.mainX0 - 4}" y="${CU.stripY}" width="${CU.subX0 + subW - CU.mainX0 + 4}" height="22" rx="3" class="label-strip"/>
        <text x="40" y="${H - 16}" class="small b" text-anchor="start">ตู้ Consumer Unit · ลูกย่อย ${n} ช่อง · <tspan class="${bus?.live ? 'bus-live-txt' : 'muted'} ${bus && bus.I > bus.rating ? 'warn-txt' : ''}">${busTxt}</tspan></text>
        <text x="${W - 40}" y="${H - 16}" class="small ${used > n ? 'warn-txt' : 'muted'}" text-anchor="end">ใช้ ${used}/${n} ช่อง</text>`;
    }
    case 'junction': {
      const w = Number(p.ways) * 20 + 20;
      return `<rect x="${-w / 2}" y="-14" width="${w}" height="28" rx="5" class="body wago"/>
        <text x="0" y="28" class="tiny muted">Wago ${p.ways}</text>`;
    }
    case 'main_breaker':
      return dinBody(80, `MAIN ${p.rating}A`, '2P', c, { heat: ui.heat?.[c.id] }) + lever(s.on, s.tripped, -12) + lever(s.on, s.tripped, 12) + `<rect x="-6" y="-6" width="12" height="4" class="lever-tie"/>`;
    case 'rcd_main':
      return dinBody(80, `${p.kind} ${p.rating}A`, `${p.sens}mA 2P`, c, { heat: ui.heat?.[c.id] }) + `<rect x="12" y="-14" width="18" height="12" rx="2" class="test-btn"/><text x="21" y="-5" class="tiny">T</text>` + lever(s.on, s.tripped, -14);
    case 'mcb':
      return dinBody(40, `${p.curve}${p.rating}`, 'MCB', c, { heat: ui.heat?.[c.id], busX: isPlugOn(c) ? 0 : undefined }) + lever(s.on, s.tripped);
    case 'rcbo':
      return dinBody(80, `RCBO ${p.rating}A`, `${p.sens}mA 1P+N`, c, { heat: ui.heat?.[c.id], busX: isPlugOn(c) ? -20 : undefined }) + `<rect x="12" y="-14" width="18" height="12" rx="2" class="test-btn"/><text x="21" y="-5" class="tiny">T</text>` + lever(s.on, s.tripped, -14);
    case 'spd':
      return dinBody(80, 'SPD', '1P+N', c, { screws: [-20, 20], noBottom: false }) + `<rect x="-22" y="-14" width="44" height="28" rx="3" class="spd-win"/><text x="0" y="5" class="tiny b">OK</text>`;
    case 'voltmeter':
      return dinBody(80, 'VOLT', 'V', c) + `<rect x="-32" y="-18" width="64" height="30" rx="3" class="lcd"/><text x="0" y="3" class="lcd-big">${info ? info.V.toFixed(0) : '0'}V</text>`;
    case 'ammeter':
      return dinBody(80, 'AMP', 'A', c) + `<rect x="-32" y="-18" width="64" height="30" rx="3" class="lcd"/><text x="0" y="3" class="lcd-big">${info ? fmtA(info.I) : '0.00'}A</text>`;
    case 'switch1':
      return `<rect x="-20" y="-30" width="40" height="60" rx="6" class="body sw"/>
        <rect x="-11" y="-20" width="22" height="40" rx="4" class="rocker ${s.on ? 'on' : ''}"/>
        <text x="0" y="${s.on ? -6 : 14}" class="tiny b">${s.on ? 'ON' : 'OFF'}</text>`;
    case 'switch2': {
      const tx = s.pos === 2 ? 20 : -20;
      return `<rect x="-30" y="-30" width="60" height="60" rx="6" class="body sw"/>
        <circle cx="0" cy="-18" r="3" class="dot"/><circle cx="-20" cy="18" r="3" class="dot"/><circle cx="20" cy="18" r="3" class="dot"/>
        <line x1="0" y1="-18" x2="${tx}" y2="18" class="sw-blade"/>
        <text x="-20" y="5" class="tiny">1</text><text x="20" y="5" class="tiny">2</text>`;
    }
    case 'socket':
      return `<rect x="-30" y="-30" width="60" height="60" rx="8" class="body socket"/>
        <rect x="-16" y="-8" width="6" height="14" rx="2" class="hole"/><rect x="10" y="-8" width="6" height="14" rx="2" class="hole"/>
        <circle cx="0" cy="14" r="4" class="hole"/>
        ${Number(p.plugW) > 0 ? `<text x="0" y="-16" class="tiny ${info?.on ? 'on-txt' : ''}">${esc(p.plugW)}W</text>` : ''}
        ${faultBadge(s)}`;
    case 'lamp': {
      // หลอดไฟแบบเหมือนจริง: ขั้วเกลียด (ด้านบน ต่อสาย) + กระเปาะแก้ว + ไส้หลอด · สว่างเมื่อได้รับไฟ
      const lit = info?.on;
      return `<g class="bulb ${lit ? 'lit' : ''}">
        ${lit ? '<circle cx="0" cy="14" r="34" class="bulb-halo"/>' : ''}
        <path d="M-9 -12 C-9 -4 -22 0 -22 14 A22 22 0 1 0 22 14 C22 0 9 -4 9 -12 Z" class="bulb-glass"/>
        <path d="M-5 -10 L-4 8 M5 -10 L4 8" class="bulb-wire"/>
        <path d="M-4 8 Q-2 3 0 8 Q2 13 4 8" class="bulb-filament"/>
        <rect x="-11" y="-34" width="22" height="22" rx="3" class="bulb-base"/>
        <path d="M-11 -29 L11 -27 M-11 -23 L11 -21 M-11 -17 L11 -15" class="bulb-thread"/>
        <rect x="-14" y="-38" width="28" height="6" rx="2" class="bulb-cap"/>
        <text x="26" y="30" class="tiny" text-anchor="start">${esc(p.watt)}W</text></g>`;
    }
    case 'load': {
      const k = LOAD_KINDS[p.kind] || LOAD_KINDS.general;
      return `<rect x="-50" y="-30" width="100" height="60" rx="6" class="body load ${info?.on ? 'running' : ''}"/>
        <text x="0" y="-6" class="small b">${esc(k.label)}</text>
        <text x="0" y="12" class="tiny">${esc(p.W)}W PF${esc(p.PF)}</text>
        ${info?.on ? `<text x="0" y="26" class="tiny on-txt">${fmtA(info.I)} A</text>` : ''}
        ${faultBadge(s)}`;
    }
    default: return `<rect x="-20" y="-20" width="40" height="40" class="body"/>`;
  }
}
function faultBadge(s) {
  if (!s.fault) return '';
  const t = { shortLN: 'ช็อต L-N', shortLG: 'ช็อต L-G', leak: 'รั่ว 35mA' }[s.fault] || s.fault;
  return `<rect x="-34" y="-50" width="68" height="16" rx="4" class="fault-badge"/><text x="0" y="-38" class="tiny fault-badge-txt">${t}</text>`;
}

// ---------- วาดทั้งกระดาน ----------
export function renderBoard(layers, store, sim, ui) {
  const { doc } = store;
  const sel = store.selection;
  const fault = ui.fault || { wires: new Set(), comps: new Set() };

  // อุปกรณ์ (ตู้วาดก่อนเพื่อให้อุปกรณ์ในตู้อยู่ด้านบน)
  const comps = [...doc.comps].sort((a, b) => (a.type === 'consumer_unit' ? -1 : 0) - (b.type === 'consumer_unit' ? -1 : 0));
  let html = '';
  for (const c of comps) {
    const def = DEFS[c.type]; if (!def) continue;
    const info = sim?.comps[c.id];
    const b = def.box(c.props);
    const selected = sel?.kind === 'comp' && sel.id === c.id;
    // ตำแหน่งป้ายชื่อ: ไม่ให้ทับขั้ว — ขั้วอยู่บนอย่างเดียว → ป้ายใต้รูป, ขั้วบนและล่าง → ป้ายด้านขวา, อื่น ๆ → เหนือรูป
    const ty = def.terms(c.props).map((t) => t.y); // พิกัดภายในอุปกรณ์ (ป้ายหมุนตามอุปกรณ์ แต่ตัวอักษรตั้งตรง)
    const top = ty.some((y) => y < b.y + 1), bot = ty.some((y) => y > b.y + b.h - 1);
    const lp = c.type === 'consumer_unit' ? null : top && bot ? { x: b.x + b.w + 8, y: 4, a: 'start' } : top ? { x: b.x + b.w / 2, y: b.y + b.h + 16, a: 'middle' } : { x: b.x + b.w / 2, y: b.y - 8, a: 'middle' };
    html += `<g class="comp ${selected ? 'selected' : ''} ${fault.comps.has(c.id) ? 'faulted' : ''}" data-comp="${esc(c.id)}" transform="translate(${c.x} ${c.y}) rotate(${c.rot || 0})">
      <rect x="${b.x - 4}" y="${b.y - 4}" width="${b.w + 8}" height="${b.h + 8}" rx="6" class="sel-box"/>
      ${drawShape(c, info, ui)}
      ${lp && !def.din ? `<text x="${lp.x}" y="${lp.y}" text-anchor="${lp.a}" class="small label" transform="rotate(${-(c.rot || 0)} ${lp.x} ${lp.y})">${esc(c.label)}</text>` : ''}
    </g>`;
  }
  // ป้ายวงจร: ชื่อเบรกเกอร์บนแถบป้ายในตู้ และชื่อวงจรใต้ตู้
  for (const cu of doc.comps.filter((k) => k.type === 'consumer_unit')) {
    const H = cuHeight(cu.props.slots);
    for (const k of doc.comps.filter((x) => x.parent === cu.id)) {
      html += `<text x="${k.x}" y="${cu.y + CU.stripY + 15}" class="tiny b strip-txt">${esc(k.label)}</text>`;
      const name = k.props.circuit;
      if (name) html += `<text x="${k.x}" y="${cu.y + H + 14}" transform="rotate(35 ${k.x} ${cu.y + H + 14})" class="tiny circuit-txt" text-anchor="start">${esc(name)}</text>`;
    }
  }
  layers.comps.innerHTML = html;

  // สายไฟ
  html = '';
  for (const w of doc.wires) {
    const pts = wirePoints(store, w); if (!pts) continue;
    const d = pathD(pts);
    const t = WIRE_TYPES[w.props.type] || WIRE_TYPES.L;
    const st = sim?.wires[w.id] || {};
    const width = 2.5 + Math.log2(Number(w.props.size) || 1.5) * 0.9;
    const selected = sel?.kind === 'wire' && sel.id === w.id;
    const cls = ['wire', st.live ? 'live' : '', st.I > 0.001 ? 'flow' : '', st.heat || '', fault.wires.has(w.id) ? 'fault' : '', selected ? 'selected' : '', ui.probeWire === w.id ? 'probed' : ''].join(' ');
    html += `<g class="${cls}" data-wire="${esc(w.id)}">
      <path d="${d}" class="wire-sel"/>
      <path d="${d}" class="wire-glow"/>
      <path d="${d}" stroke="${t.color}" stroke-width="${width}" class="wire-core"/>
      ${t.stripe ? `<path d="${d}" stroke="${t.stripe}" stroke-width="${width}" stroke-dasharray="8 8" class="wire-core"/>` : ''}
      ${st.I > 0.001 ? `<path d="${d}" stroke-width="${Math.max(1.5, width - 2)}" class="wire-flow"/>` : ''}
      <path d="${d}" class="wire-hit"/>
    </g>`;
  }
  layers.wires.innerHTML = html;

  // ขั้วต่อ
  html = '';
  for (const c of doc.comps) {
    const def = DEFS[c.type]; if (!def) continue;
    for (const t of def.terms(c.props)) {
      if (t.internal) continue; // ขั้วภายใน (L เข้าของลูกย่อยแบบเสียบ) ไม่มีจุดให้ต่อสาย
      const [rx, ry] = rotatePt(t.x, t.y, c.rot || 0);
      const pot = sim?.terminals[key(c.id, t.id)] || '';
      html += `<circle cx="${c.x + rx}" cy="${c.y + ry}" r="5.5" class="term k-${t.kind} p-${pot}" data-term="${esc(c.id)}|${esc(t.id)}"><title>${esc(c.label)} · ${esc(t.label)}</title></circle>`;
    }
  }
  layers.terms.innerHTML = html;
}

// ---------- ชั้นบนสุด: สายที่กำลังลาก / เงาอุปกรณ์ที่กำลังวาง ----------
export function renderOverlay(layer, store, ed) {
  let html = '';
  if (ed.mode === 'wire' && ed.draft) {
    const a = termWorld(store.comp(ed.draft.from.c), ed.draft.from.t);
    if (a) {
      const pts = [[a.x, a.y], ...ed.draft.pts];
      const last = pts[pts.length - 1];
      const hover = ed.hoverTerm ? termWorld(store.comp(ed.hoverTerm.c), ed.hoverTerm.t) : null;
      const tail = hover ? [hover.x, hover.y] : ed.constrain(last, ed.mouse);
      const t = WIRE_TYPES[ed.draft.type] || WIRE_TYPES.L;
      html += `<path d="${pathD(orthoRoute([...pts, tail]))}" class="draft" stroke="${t.color}"/>`;
      for (const p of ed.draft.pts) html += `<circle cx="${p[0]}" cy="${p[1]}" r="3.5" class="corner"/>`;
    }
  }
  if (ed.mode === 'place' && ed.place) {
    const def = DEFS[ed.place.type];
    const props = { ...ed.place.props };
    const c = { id: '__ghost', type: ed.place.type, props, state: { ...(def.state || {}) }, x: ed.snapPt(ed.mouse)[0], y: ed.snapPt(ed.mouse)[1], rot: ed.place.rot };
    html += `<g class="ghost" transform="translate(${c.x} ${c.y}) rotate(${c.rot})">${drawShape(c, null, { usedModules: () => 0 })}</g>`;
  }
  // เครื่องมือวัด: ห่วงแคลมป์บนสาย / ปลายสายวัดแดง-ดำ
  const pr = ed.probe;
  if (ed.mode === 'probe' && pr) {
    if (pr.kind === 'clamp' && pr.at) html += `<circle cx="${pr.at[0]}" cy="${pr.at[1]}" r="13" class="clamp-ring"/><text x="${pr.at[0]}" y="${pr.at[1] - 18}" class="small probe-lbl">${esc(pr.text || '')}</text>`;
    const dot = (t, cls, lbl) => { const p = t && termWorld(store.comp(t.c), t.t); return p ? `<circle cx="${p.x}" cy="${p.y}" r="9" class="probe-dot ${cls}"/><text x="${p.x}" y="${p.y - 13}" class="tiny probe-lbl">${lbl}</text>` : ''; };
    if (pr.kind === 'volt') html += dot(pr.a, 'red', 'แดง') + dot(pr.b, 'black', 'ดำ');
  }
  if (ed.hoverTerm) {
    const p = termWorld(store.comp(ed.hoverTerm.c), ed.hoverTerm.t);
    if (p) html += `<circle cx="${p.x}" cy="${p.y}" r="10" class="term-hover"/>`;
  }
  layer.innerHTML = html;
}
