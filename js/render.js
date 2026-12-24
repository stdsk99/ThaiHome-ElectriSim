// render.js — วาดกระดาน CAD ด้วย SVG (อุปกรณ์ สายไฟ ขั้วต่อ และสิ่งที่กำลังวาด)
import { DEFS, WIRE_TYPES, CU, MOD, termWorld, rotatePt, LOAD_KINDS, cuSlots, cuWidth, cuHeight, cuBarCount, cuLayout, isPlugOn, busRating, dimFactor, JB_ROW_X0, jbTermX } from './catalog.js';
import { key } from './solver.js';
import { invKW } from './solar.js';
import { orthoRoute, dedupe } from './wireedit.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmtA = (I) => (I >= 10 ? I.toFixed(1) : I.toFixed(2));

// เส้นหักฉาก 90° (ย้ายไปอยู่ใน wireedit.js เพื่อใช้ร่วมกับการแก้แนวสาย)
export { orthoRoute };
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
  return `<g data-toggle="1" class="toggle-hit"><title>คลิกเพื่อสับ${tripped ? ' (รีเซ็ตจากทริป)' : on ? 'ลง (OFF)' : 'ขึ้น (ON)'}</title><rect x="${x - 7}" y="-19" width="14" height="36" rx="3" class="lever-slot"/>
    <rect x="${x - 6}" y="${y}" width="12" height="15" rx="2" fill="${col}"/></g>`;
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
    case 'meter': {
      // โหมดโซล่าเซลล์ (ui.pvSum): มิเตอร์ 2 ทิศทาง บอกซื้อไฟ / ขายไฟคืน
      const pv = ui?.pvSum, two = !!ui?.solar;
      const lcd = !pv ? (two ? '0.00 kW' : 'kWh 0 0 1 2 3')
        : pv.gridDown ? 'การไฟฟ้าไฟดับ' : pv.sell > 0 ? `ขายคืน ${(pv.sell / 1000).toFixed(2)} kW` : pv.buy > 0 ? `ซื้อไฟ ${(pv.buy / 1000).toFixed(2)} kW` : '0.00 kW';
      const dir = !pv || pv.gridDown ? '' : pv.sell > 0 ? '<text x="0" y="16" class="small b pv-sell-txt">◀ ไฟออกไปการไฟฟ้า</text>' : pv.buy > 0 ? '<text x="0" y="16" class="small b pv-buy-txt">ไฟเข้าบ้าน ▶</text>' : '';
      return `<rect x="-60" y="-70" width="120" height="140" rx="10" class="body meter"/>
        <rect x="-44" y="-52" width="88" height="34" rx="3" class="lcd${pv?.sell > 0 ? ' lcd-sell' : ''}"/>
        <text x="0" y="-30" class="lcd-txt">${esc(lcd)}</text>
        ${two ? dir : '<circle cx="0" cy="10" r="16" class="dial"/><line x1="-14" y1="10" x2="14" y2="10" class="dial-line"/>'}
        <text x="0" y="45" class="small b">${two ? 'มิเตอร์ 2 ทิศทาง' : 'มิเตอร์ 1 เฟส'}</text><text x="0" y="60" class="small">${esc(p.rating)}</text>
        ${s.blown ? '<line x1="-56" y1="-66" x2="56" y2="66" class="blown"/><line x1="56" y1="-66" x2="-56" y2="66" class="blown"/><text x="0" y="-60" class="small blown-txt">ฟิวส์การไฟฟ้าขาด</text>' : ''}`;
    }
    case 'earth_rod':
      return `<line x1="0" y1="-30" x2="0" y2="22" class="rod"/>
        <line x1="-24" y1="22" x2="24" y2="22" class="rod"/><line x1="-16" y1="30" x2="16" y2="30" class="rod"/><line x1="-8" y1="38" x2="8" y2="38" class="rod"/>
        <text x="30" y="0" class="small" text-anchor="start">หลักดิน</text>`;
    case 'consumer_unit': {
      const n = cuSlots(p.slots), L = cuLayout(p), W = cuWidth(n, p), H = cuHeight(n), k = cuBarCount(n);
      const subW = n * MOD, gx0 = W - 60 - 20 * (k - 1), sx0 = L.subX0;
      let ticks = '';
      for (let i = 0; i < n; i++) {
        const x = sx0 + i * MOD;
        ticks += `<text x="${x + 20}" y="${CU.top - 6}" class="tiny muted">${i + 1}</text>`;
        if (i) ticks += `<line x1="${x}" y1="${CU.top}" x2="${x}" y2="${CU.bottom}" class="slot-line"/>`;
      }
      const used = ui.usedModules(c);
      const bus = info?.bus, bx0 = (L.rcd ? L.rcdX0 : CU.mainX0) + MOD, bx1 = sx0 + subW - 4;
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
        ${L.rcd ? `<rect x="${L.rcdX0 - 4}" y="${CU.top}" width="${CU.rcdMods * MOD + 8}" height="${CU.bottom - CU.top}" class="rail-zone main-zone rcd-zone"/>
        <text x="${L.rcdX0 + MOD}" y="${CU.top - 6}" class="tiny b">เมนกันดูด</text>
        <line x1="${L.rcdDivX}" y1="${CU.top - 16}" x2="${L.rcdDivX}" y2="${CU.bottom + 16}" class="cu-divider"/>` : ''}
        <rect x="${sx0}" y="${CU.top}" width="${subW}" height="${CU.bottom - CU.top}" class="rail-zone"/>
        <rect x="${CU.mainX0 - 8}" y="${CU.yCenter - 8}" width="${sx0 + subW + 8 - CU.mainX0 + 8}" height="16" class="rail"/>
        <g class="busbar ${bus?.live ? 'live' : ''} ${bus && bus.I > bus.rating ? 'over' : ''}">
          <rect x="${bx0}" y="${CU.busY - 5}" width="${bx1 - bx0}" height="10" rx="2" class="bus-cu"/>
          ${Array.from({ length: n }, (_, i) => `<rect x="${sx0 + i * MOD + 16}" y="${CU.busY - 9}" width="8" height="18" rx="1" class="bus-fin"/>`).join('')}
        </g>
        ${ticks}
        <rect x="${CU.mainX0 - 4}" y="${CU.stripY}" width="${sx0 + subW - CU.mainX0 + 4}" height="22" rx="3" class="label-strip"/>
        <text x="40" y="${H - 16}" class="small b" text-anchor="start">ตู้ Consumer Unit · ${L.rcd ? 'มีช่องเมนกันดูด · ' : ''}ลูกย่อย ${n} ช่อง · <tspan class="${bus?.live ? 'bus-live-txt' : 'muted'} ${bus && bus.I > bus.rating ? 'warn-txt' : ''}">${busTxt}</tspan></text>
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
      return switchArt(1, { on: s.on }, true);
    case 'switch2':
      return switchArt(2, { pos: s.pos }, true);
    case 'switch4':
      return switchArt(4, { pos: s.pos }, true);
    case 'dimmer':
      return dimmerArt(p, true, c.rot || 0);
    case 'photo_sw':
    case 'timer_sw':
      return timedArt(c.type, p, info, true);
    case 'motion_sw':
      return motionArt(p, info, true, ui?.motion?.get(c.id));
    case 'jbox':
      return jboxArt(p, info?.joint, true, !!ui?.hideFaults);
    case 'fan': {
      const on = !!info?.on, k = info?.scale ?? 1;
      const cap = `${esc(p.W)}W` + (on ? ` · ${fmtA(info.I)} A${k < 1 ? ` · ${Math.round(k * 100)}%` : ''}` : '');
      return `<rect x="-80" y="-50" width="160" height="120" rx="8" class="load-hit"/>
        <g transform="translate(0 6) scale(1.35)">${fanArt(on, k)}</g>
        <text x="0" y="64" class="small load-cap ${on ? 'on-txt' : ''}">${cap}</text>
        ${faultBadge(s)}`;
    }
    case 'socket':
      return `<g transform="scale(1.5)">${socketArt(!!info?.live)}
        ${Number(p.plugW) > 0 ? `<text x="0" y="-16" class="tiny ${info?.on ? 'on-txt' : ''}">${esc(p.plugW)}W</text>` : ''}</g>
        ${faultBadge(s)}`;
    case 'lamp': {
      // หลอดไฟแบบเหมือนจริง: ขั้วเกลียด (ด้านบน ต่อสาย) + กระเปาะแก้ว + ไส้หลอด · สว่างเมื่อได้รับไฟ
      // อยู่ปลายดิมเมอร์ (k < 1): สีกระเปาะ/ไส้หลอด/วงแสง เปลี่ยนตามระดับ ขั้วหลอดไม่จางตาม (เปลี่ยนแค่ภาพ ไม่แตะการคำนวณ)
      const lit = info?.on, k = info?.scale ?? 1;
      const dim = lit && k < 1 ? lampDimStyle(k) : null;
      return `<g class="bulb ${lit ? 'lit' : ''}${dim ? ' dimmed' : ''}" transform="translate(0 -1) scale(1.5)">
        ${lit ? `<circle cx="0" cy="14" r="${dim ? dim.haloR : 34}" class="bulb-halo"${dim ? ` style="opacity:${dim.haloOp}"` : ''}/>` : ''}
        <path d="M-9 -12 C-9 -4 -22 0 -22 14 A22 22 0 1 0 22 14 C22 0 9 -4 9 -12 Z" class="bulb-glass"${dim ? ` style="fill:${dim.glass};stroke:${dim.rim}"` : ''}/>
        <path d="M-5 -10 L-4 8 M5 -10 L4 8" class="bulb-wire"/>
        <path d="M-4 8 Q-2 3 0 8 Q2 13 4 8" class="bulb-filament"${dim ? ` style="stroke:${dim.fil};stroke-width:${dim.filW}"` : ''}/>
        <rect x="-11" y="-34" width="22" height="22" rx="3" class="bulb-base"/>
        <path d="M-11 -29 L11 -27 M-11 -23 L11 -21 M-11 -17 L11 -15" class="bulb-thread"/>
        <rect x="-14" y="-38" width="28" height="6" rx="2" class="bulb-cap"/>
        <text x="26" y="30" class="tiny" text-anchor="start">${esc(p.watt)}W${lit && k < 1 ? ` · ${Math.round(k * 100)}%` : ''}</text></g>`;
    }
    case 'load': {
      const on = !!info?.on;
      const cap = `${esc(p.W)}W` + (on ? ` · ${fmtA(info.I)} A` : '');
      return `<rect x="-90" y="-56" width="180" height="132" rx="8" class="load-hit"/>
        <g transform="scale(1.8)">${loadArt(p.kind, on)}</g>
        <text x="0" y="70" class="small load-cap ${on ? 'on-txt' : ''}">${cap}</text>
        ${faultBadge(s)}`;
    }
    case 'inverter': {
      // อินเวอร์เตอร์ออนกริด · ไฟสถานะ + จอ · ขั้ว AC (L N G) ด้านบน · ขั้ว DC (PV+ PV−) ด้านขวา รับสายจากแผงโซล่าเซลล์
      const pv = info?.pv, dcl = pv?.dcLink || info?.pvDcLink;
      const left = ui?.pvWait?.get(c.id);
      const DCST = { 'pv-none': ['off', 'ยังไม่ต่อแผง'], 'pv-rev': ['bad', 'แผงสลับขั้ว'], 'pv-short': ['bad', 'DC ลัดวงจร'], 'pv-mix': ['bad', 'สาย DC ผิด'] };
      const st = !pv ? ['off', ui?.solar ? 'ยังไม่จ่ายไฟ' : 'ใช้ในโหมดโซล่า'] : DCST[pv.status] ? DCST[pv.status] : pv.status === 'grid' ? ['ok', `จ่ายไฟ ${(pv.P / 1000).toFixed(2)} kW`]
        : pv.status === 'wait' ? ['wait', `รอต่อกลับ ${Math.ceil(left ?? 0)} วิ`] : pv.status === 'island' ? ['bad', 'ไฟย้อน!']
        : pv.status === 'nosun' ? ['off', 'ไม่มีแดด'] : pv.swapped ? ['bad', 'L/N สลับ'] : pv.status === 'overload' ? ['bad', 'เกินกำลัง หยุด'] : ['off', 'หยุดจ่าย'];
      const dcTxt = dcl === 'ok' ? ['pv-dc-on', 'DC จากแผง: ต่อถูกขั้ว'] : dcl === 'rev' ? ['pv-dc-bad', 'DC จากแผง: สลับขั้ว'] : dcl === 'short' || dcl === 'mix' ? ['pv-dc-bad', 'DC จากแผง: ต่อผิด'] : ['muted', 'DC จากแผง: ยังไม่ต่อ'];
      return `<rect x="-70" y="-50" width="140" height="130" rx="8" class="body inverter"/>
        <text x="0" y="-32" class="small b">อินเวอร์เตอร์ ${invKW(c)} kW</text>
        <rect x="-52" y="-22" width="104" height="26" rx="3" class="lcd pv-lcd-${st[0]}"/>
        <text x="0" y="-4" class="lcd-txt">${esc(st[1])}</text>
        <circle cx="-48" cy="20" r="6" class="pv-led pv-led-${st[0]}"/><text x="-38" y="24" class="tiny" text-anchor="start">AC ออก (บน)</text>
        <text x="62" y="24" class="tiny" text-anchor="end">PV+</text><text x="62" y="54" class="tiny" text-anchor="end">PV−</text>
        <text x="-62" y="70" class="tiny ${dcTxt[0]}" text-anchor="start">${dcTxt[1]}</text>`;
    }
    case 'pv_panel': {
      // แผงโซล่าเซลล์บนหลังคา · สว่างตามแถบแสงแดด · ขั้ว + − ด้านล่าง (นักศึกษาเดินสายเข้า PV+ PV− ของอินเวอร์เตอร์เอง)
      const sun = ui?.solar ? ui.pvSun || 0 : 0, pp = info?.pvPanel;
      const cells = [];
      for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) cells.push(`<rect x="${-100 + i * 50}" y="${-46 + r * 42}" width="46" height="38" class="pv-glass"/>`);
      const shine = `<path d="M-100 -46 L-30 -46 L-90 32 L-100 32 Z" class="pv-shine" opacity="${(0.05 + sun * 0.3).toFixed(2)}"/>`;
      const kw = (w) => (w / 1000).toFixed(2);
      const txt = !pp ? ['', `แดด ${Math.round(sun * 100)}%`]
        : pp.dc === 'ok' ? [pp.P > 0 ? 'on' : '', `แดด ${Math.round(sun * 100)}% · ผลิตได้ ${kw(pp.avail)} kW${pp.P > 0 ? ` · ส่งให้ ${pp.invLabel}` : ''}`]
        : pp.dc === 'rev' ? ['', `แดด ${Math.round(sun * 100)}% · ต่อเข้า ${pp.invLabel} สลับขั้ว`]
        : pp.dc === 'short' || pp.dc === 'mix' ? ['', `แดด ${Math.round(sun * 100)}% · ต่อสายผิด`]
        : ['', `แดด ${Math.round(sun * 100)}% · ยังไม่ต่อเข้าอินเวอร์เตอร์`];
      return `<g class="pv-panel ${sun > 0.05 ? 'pv-lit' : ''}">
        <line x1="-130" y1="58" x2="130" y2="58" class="pv-roof"/>
        <rect x="-110" y="-56" width="220" height="100" rx="4" class="pv-frame"/>
        ${cells.join('')}${shine}
        <rect x="-34" y="44" width="68" height="14" rx="2" class="pv-jbox"/>
        <text x="-20" y="55" class="tiny" fill="#fff">+</text><text x="20" y="55" class="tiny" fill="#fff">−</text>
        <text x="0" y="-84" class="tiny pv-txt ${txt[0]}">แผงโซล่าเซลล์ · ${esc(txt[1])}</text></g>`;
    }
    default: return `<rect x="-20" y="-20" width="40" height="40" class="body"/>`;
  }
}
// สีหลอดไฟตามระดับดิมเมอร์ k (0–1): 100% เหลืองสว่าง → ~55% ส้มอ่อน → 10% เกือบเทา (คล้ายหลอดไส้ที่หรี่จริง)
// ไส้หลอด ส้มสด → ส้มแดง → แดงหม่น · วงแสงเล็กและจางลงตามระดับ ที่ 10% แทบไม่มี
const LAMP_STOPS = [
  // k,    กระเปาะ,   ขอบแก้ว,   ไส้หลอด
  [0.10, '#e4dfd9', '#a39d97', '#9c4a30'],
  [0.55, '#ffd08f', '#e08a2e', '#e8621a'],
  [1.00, '#fff3a6', '#e1a700', '#ff8c00'],
];
function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return '#' + pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
export function lampDimStyle(kRaw) {
  const k = Math.min(1, Math.max(0.1, Number(kRaw) || 0));
  const i = k <= LAMP_STOPS[1][0] ? 0 : 1;
  const [k0, ...c0] = LAMP_STOPS[i], [k1, ...c1] = LAMP_STOPS[i + 1];
  const t = (k - k0) / (k1 - k0);
  const [glass, rim, fil] = c0.map((c, j) => mixHex(c, c1[j], t));
  const kk = Math.min(1, Math.max(0, Number(kRaw) || 0));
  return {
    glass, rim, fil,
    filW: (1.4 + 0.6 * kk).toFixed(2),
    haloR: (8 + 26 * kk).toFixed(0),
    haloOp: Math.pow(kk, 1.6).toFixed(2),
  };
}
// ภาพเครื่องใช้ไฟฟ้าแบบเหมือนจริง (ใช้ทั้งบนกระดานและไอคอนในแถบอุปกรณ์) · on = กำลังทำงาน
// พื้นที่วาด x −50…50, y −30…30 (ขั้วต่ออยู่เหนือภาพที่ y −40)
export function loadArt(kind, on) {
  const run = on ? 'run' : '';
  switch (kind) {
    case 'air': // แอร์ติดผนัง (แฟนคอยล์) + ลมเย็นออกด้านล่าง
      return `<g class="ac ${run}">
        <rect x="-48" y="-26" width="96" height="34" rx="9" class="ac-body"/>
        <rect x="-42" y="-21" width="84" height="3" rx="1.5" class="ac-grill"/><rect x="-42" y="-15" width="84" height="3" rx="1.5" class="ac-grill"/>
        <path d="M-40 2 Q0 10 40 2" class="ac-flap"/>
        <circle cx="34" cy="-6" r="2.4" class="ac-led"/><text x="20" y="-3" class="ac-temp">${on ? '25°' : ''}</text>
        <text x="-30" y="-3" class="ac-brand">AIR</text>
        ${on ? `<path d="M-26 12 q-4 4 0 8 q4 4 0 8 M0 12 q-4 4 0 8 q4 4 0 8 M26 12 q-4 4 0 8 q4 4 0 8" class="ac-wind"/>` : ''}</g>`;
    case 'heater': // เครื่องทำน้ำอุ่นติดผนัง + สายฝักบัว
      return `<g class="wh ${run}">
        ${on ? '<rect x="-30" y="-29" width="48" height="52" rx="10" class="wh-halo"/>' : ''}
        <rect x="-26" y="-27" width="40" height="48" rx="7" class="wh-body"/>
        <rect x="-19" y="-20" width="26" height="12" rx="2" class="wh-lcd"/><text x="-6" y="-11" class="wh-lcd-txt">${on ? '45°C' : '--'}</text>
        <circle cx="-14" cy="4" r="5" class="wh-knob"/><circle cx="2" cy="4" r="5" class="wh-knob"/>
        <circle cx="-6" cy="15" r="2" class="wh-led"/>
        <path d="M-12 21 L-12 25 M0 21 L0 25" class="wh-pipe"/>
        <path d="M14 8 C34 8 30 26 40 22" class="wh-hose"/>
        <path d="M38 14 l10 -6 l3 6 l-10 6 Z" class="wh-shower"/>
        ${on ? '<path d="M42 22 l-2 6 M46 20 l-1 6 M50 18 l0 6" class="wh-water"/>' : ''}</g>`;
    case 'pump': // ปั๊มน้ำ: มอเตอร์ (ครีบระบายความร้อน) + หัวปั๊ม + ท่อ
      return `<g class="pump ${run}">
        <rect x="-44" y="16" width="70" height="6" rx="2" class="pump-base"/>
        <rect x="-42" y="-18" width="42" height="34" rx="6" class="pump-motor"/>
        <path d="M-36 -18 V16 M-29 -18 V16 M-22 -18 V16 M-15 -18 V16 M-8 -18 V16" class="pump-fin"/>
        <rect x="-4" y="-12" width="8" height="22" class="pump-neck"/>
        <circle cx="16" cy="-1" r="15" class="pump-head"/>
        <g class="pump-imp"><path d="M16 -11 L16 9 M6 -1 L26 -1 M9 -8 L23 6 M23 -8 L9 6" class="pump-blade"/></g>
        <circle cx="16" cy="-1" r="3" class="pump-hub"/>
        <rect x="12" y="-26" width="8" height="10" class="pump-pipe"/><rect x="30" y="-5" width="14" height="8" class="pump-pipe"/>
        ${on ? '<path d="M46 -1 q4 -3 0 -6 M46 3 q4 3 0 6" class="pump-water"/>' : ''}</g>`;
    default: // โหลดทั่วไป: เครื่องใช้ไฟฟ้าทั่วไป (ปลั๊กพ่วง + ไฟสถานะ)
      return `<g class="gen ${run}">
        <rect x="-40" y="-24" width="80" height="42" rx="8" class="gen-body"/>
        <circle cx="-20" cy="-3" r="10" class="gen-power"/><path d="M-20 -10 V-3 M-26 -7 A8 8 0 1 0 -14 -7" class="gen-sym"/>
        <rect x="-2" y="-14" width="34" height="10" rx="2" class="gen-panel"/><rect x="-2" y="0" width="34" height="10" rx="2" class="gen-panel"/>
        <circle cx="30" cy="-18" r="2.4" class="gen-led"/></g>`;
  }
}
// ไอคอนในแถบอุปกรณ์ (ภาพเดียวกับบนกระดาน แบบย่อ)
// สวิตช์ติดผนังแบบเหมือนจริง: หน้ากากขาว + ขอบ + สกรู + ปุ่มกดที่เอียงตามสถานะ
// kind 1 = สวิตช์ 1 ทาง (กรอบ 40×60), kind 2 = สวิตช์ 2 ทาง (กรอบ 60×60, เห็นหน้าสัมผัสที่โยกไป 1 หรือ 2)
export function switchArt(kind, st, labels) {
  if (kind === 1) {
    const on = !!st.on;
    return `<g class="wsw ${on ? 'on' : ''}">
      <rect x="-20" y="-30" width="40" height="60" rx="5" class="body sw-plate"/>
      <rect x="-15" y="-25" width="30" height="50" rx="3" class="sw-frame"/>
      <circle cx="0" cy="-27.5" r="1.6" class="sw-screw"/><circle cx="0" cy="27.5" r="1.6" class="sw-screw"/>
      <g data-toggle="1" class="toggle-hit">${labels ? `<title>คลิกเพื่อ${on ? 'ปิด' : 'เปิด'}สวิตช์</title>` : ''}
      <rect x="-10" y="-19" width="20" height="38" rx="3" class="sw-rocker"/>
      <rect x="-10" y="${on ? -19 : 0}" width="20" height="19" rx="3" class="sw-press"/>
      <rect x="-6" y="${on ? -15 : 11}" width="12" height="3" rx="1.5" class="sw-led"/>
      ${labels ? `<text x="0" y="${on ? 13 : -6}" class="tiny b sw-txt">${on ? 'ON' : 'OFF'}</text>` : ''}</g>
    </g>`;
  }
  if (kind === 4) {
    const cross = st.pos === 'cross';
    return `<g class="wsw2 wsw4">
    <rect x="-30" y="-30" width="60" height="60" rx="5" class="body sw-plate"/>
    <rect x="-25" y="-25" width="50" height="50" rx="3" class="sw-frame"/>
    <circle cx="-27.5" cy="0" r="1.6" class="sw-screw"/><circle cx="27.5" cy="0" r="1.6" class="sw-screw"/>
    <g data-toggle="1" class="toggle-hit">${labels ? `<title>คลิกเพื่อสลับเป็นท่า${cross ? 'ตรง' : 'ไขว้'}</title>` : ''}
    <rect x="-20" y="-22" width="40" height="44" rx="3" class="sw-rocker"/>
    <rect x="-20" y="${cross ? 0 : -22}" width="40" height="22" rx="3" class="sw-press"/>
    <circle cx="-12" cy="-15" r="2.6" class="dot"/><circle cx="12" cy="-15" r="2.6" class="dot"/><circle cx="-12" cy="15" r="2.6" class="dot"/><circle cx="12" cy="15" r="2.6" class="dot"/>
    ${cross ? '<line x1="-12" y1="-15" x2="12" y2="15" class="sw-blade"/><line x1="12" y1="-15" x2="-12" y2="15" class="sw-blade"/>'
      : '<line x1="-12" y1="-15" x2="-12" y2="15" class="sw-blade"/><line x1="12" y1="-15" x2="12" y2="15" class="sw-blade"/>'}
    ${labels ? `<text x="0" y="4" class="tiny b sw4-txt">${cross ? 'ไขว้' : 'ตรง'}</text>` : ''}</g>
  </g>`;
  }
  const p2 = st.pos === 2, tx = p2 ? 20 : -20;
  return `<g class="wsw2">
    <rect x="-30" y="-30" width="60" height="60" rx="5" class="body sw-plate"/>
    <rect x="-25" y="-25" width="50" height="50" rx="3" class="sw-frame"/>
    <circle cx="-27.5" cy="0" r="1.6" class="sw-screw"/><circle cx="27.5" cy="0" r="1.6" class="sw-screw"/>
    <g data-toggle="1" class="toggle-hit">${labels ? `<title>คลิกเพื่อโยกไปตำแหน่ง ${p2 ? 1 : 2}</title>` : ''}
    <rect x="-20" y="-22" width="40" height="44" rx="3" class="sw-rocker"/>
    <rect x="${p2 ? 0 : -20}" y="-22" width="20" height="44" rx="3" class="sw-press"/>
    <circle cx="0" cy="-15" r="2.6" class="dot"/><circle cx="-12" cy="15" r="2.6" class="dot"/><circle cx="12" cy="15" r="2.6" class="dot"/>
    <line x1="0" y1="-15" x2="${tx * 0.6}" y2="15" class="sw-blade"/>
    ${labels ? '<text x="-12" y="4" class="tiny b">1</text><text x="12" y="4" class="tiny b">2</text>' : '<path d="M-17 -18 l3 -3 l3 3 M11 18 l3 3 l3 -3" class="sw-arrow"/>'}</g>
  </g>`;
}
// ดิมเมอร์ / ตัวปรับรอบพัดลม: หน้ากาก 40×60 + ลูกบิด (ขีดชี้ตามระดับ)
export function dimmerArt(p, labels, rot = 0) {
  const f = dimFactor({ props: p }), fan = p.kind === 'fan';
  const unit = fan ? '1 ระดับ' : '10%';
  // บนกระดาน: ปุ่มหมุนแบ่งครึ่ง ซ้าย = ลด ขวา = เพิ่ม (หมุนกลับตามมุมอุปกรณ์ ให้ซ้าย/ขวาตรงกับจอเสมอ)
  const knob = labels ? `<g class="knob-hit" transform="rotate(${-rot} 0 -4)">
      <path data-knob="-1" d="M0 -16 A12 12 0 0 0 0 8 Z" class="knob-half"><title>คลิกเพื่อลด ${unit}</title></path>
      <path data-knob="1" d="M0 -16 A12 12 0 0 1 0 8 Z" class="knob-half"><title>คลิกเพื่อเพิ่ม ${unit}</title></path>
      <text x="-6.5" y="-0.5" class="knob-sign">−</text><text x="6.5" y="-0.5" class="knob-sign">+</text>
    </g>` : '';
  const ang = -135 + 270 * f;
  const txt = fan ? (Number(p.speed) ? 'ระดับ ' + p.speed : 'ปิด') : (Number(p.pct) ? p.pct + '%' : 'ปิด');
  return `<g class="wdim ${f > 0 ? 'on' : ''}">
    <rect x="-20" y="-30" width="40" height="60" rx="5" class="body sw-plate"/>
    <rect x="-15" y="-25" width="30" height="50" rx="3" class="sw-frame"/>
    <circle cx="0" cy="-27.5" r="1.6" class="sw-screw"/><circle cx="0" cy="27.5" r="1.6" class="sw-screw"/>
    <circle cx="0" cy="-4" r="11" class="dim-knob"/>
    <line x1="0" y1="-4" x2="0" y2="-13" class="dim-mark" transform="rotate(${ang.toFixed(0)} 0 -4)"/>
    ${fan ? '<path d="M-3 -4 l-6 -3 a3 3 0 0 1 4 -4 Z M3 -4 l6 3 a3 3 0 0 1 -4 4 Z" class="dim-fan"/>' : '<circle cx="0" cy="-4" r="3" class="dim-sun"/>'}
    ${labels ? `<text x="0" y="17" class="tiny b dim-txt">${esc(txt)}</text>` : ''}
    ${knob}
  </g>`;
}
// สวิตช์แสงแดด (ตาแมว) / สวิตช์ตั้งเวลา (หน้าปัดนาฬิกา): กล่อง 60×60 · ON/OFF ตามหน้าสัมผัส
export function timedArt(type, p, info, labels) {
  const on = !!info?.closed, photo = type === 'photo_sw';
  const face = photo
    ? `<circle cx="0" cy="-6" r="13" class="ps-dome"/><circle cx="0" cy="-6" r="6" class="ps-eye"/>`
    : `<circle cx="0" cy="-6" r="14" class="ts-dial"/><line x1="0" y1="-6" x2="0" y2="-16" class="ts-hand"/><line x1="0" y1="-6" x2="7" y2="-6" class="ts-hand"/>`;
  return `<g class="wtimed ${on ? 'on' : ''} ${info && !info.enabled ? 'nopower' : ''}">
    <rect x="-30" y="-30" width="60" height="60" rx="6" class="body ts-box"/>
    ${face}
    ${labels ? `<text x="0" y="16" class="tiny b ts-state">${on ? 'ON' : 'OFF'}</text>
    <text x="0" y="26" class="tiny ts-time">${esc(p.on)}–${esc(p.off)}</text>` : ''}
  </g>`;
}
// เซนเซอร์จับความเคลื่อนไหว: กล่อง 60×60 มีเลนส์โดม · คลิกที่เลนส์ = มีคนเดินผ่าน (data-toggle) · remain = วินาทีที่เหลือ
export function motionArt(p, info, labels, remain) {
  const on = !!info?.closed, seen = remain > 0;
  const state = on ? 'ON' : seen ? (info && !info.enabled ? 'ไม่มีไฟเลี้ยง' : p.dark === 'yes' ? 'ยังสว่าง' : 'OFF') : 'OFF';
  return `<g class="wmotion ${on ? 'on' : ''} ${seen ? 'seen' : ''} ${info && !info.enabled ? 'nopower' : ''}">
    <rect x="-30" y="-30" width="60" height="60" rx="6" class="body ts-box"/>
    ${seen ? '<path d="M-24 -26 A30 30 0 0 1 24 -26 M-17 -32 A22 22 0 0 1 17 -32" class="ms-wave"/>' : ''}
    <g data-toggle="1" class="toggle-hit">${labels ? `<title>คลิก = มีคนเดินผ่าน${p.dark === 'yes' ? ' (ทำงานเฉพาะตอนมืด)' : ''}</title>` : ''}
      <circle cx="0" cy="-6" r="15" class="ms-hit"/>
      <path d="M-13 -6 A13 13 0 0 1 13 -6 Z" class="ms-dome"/><path d="M-6.5 -6 L-4 -17 M0 -6 V-19 M6.5 -6 L4 -17" class="ms-facet"/>
      <rect x="-13" y="-6" width="26" height="4" class="ms-base"/>
    </g>
    ${labels ? `<text x="0" y="13" class="tiny b ts-state">${state}</text>
    <text x="0" y="24" class="tiny ts-time">${seen ? `ตรวจพบ ${Math.ceil(remain)} วิ` : `คลิก = คนผ่าน`}</text>` : ''}
  </g>`;
}
// กล่องพักสาย: แถว L (น้ำตาล) N (ฟ้า) G (เขียว) แถวละ 4 ขั้ว · จุดต่อหลวมขึ้นกรอบส้ม · ร้อน = กล่องเปลี่ยนสี มีควัน
export function jboxArt(p, j, labels, hideMark = false) { // hideMark: ด่านหาจุดเสีย ไม่วงขั้วที่หลวม
  const heat = j?.heat || '';
  const loose = p.loose && p.loose !== 'none' ? p.loose : null;
  // แถบเทอร์มินัล 3 แถว (L น้ำตาล, N ฟ้า, G เขียว) เรียงซ้าย→ขวา แถวละ 4 ขั้ว + สกรูใต้ขั้ว
  const row = (r) => { const x0 = JB_ROW_X0[r]; return `<rect x="${x0 - 14}" y="-11" width="88" height="22" rx="4" class="jb-row jb-${r}"/>
    ${[0, 1, 2, 3].map((i) => `<rect x="${x0 + i * 20 - 6}" y="9" width="12" height="7" rx="1.5" class="jb-screw"/>`).join('')}
    <text x="${x0 + 30}" y="-16" class="tiny b">แถว ${r}</text>`; };
  const marks = loose && labels && !hideMark ? `<circle cx="${jbTermX(loose)}" cy="0" r="10" class="jb-loose ${heat}"/>` : '';
  return `<g class="jbox ${heat}">
    ${heat === 'hot' ? '<rect x="-146" y="-36" width="312" height="82" rx="12" class="jb-halo"/>' : ''}
    <rect x="-140" y="-30" width="300" height="70" rx="8" class="body jb-body"/>
    ${row('L')}${row('N')}${row('G')}
    ${marks}
    ${labels ? `<text x="10" y="32" class="tiny muted">กล่องพักสาย${j && j.P >= 0.5 ? ` · จุดต่อ ${j.P.toFixed(j.P >= 10 ? 0 : 1)} W` : ''}</text>` : ''}
    ${heat === 'hot' ? `<path d="M${jbTermX(loose) - 12} -34 q-6 -8 0 -16 q6 -8 0 -16 M${jbTermX(loose) + 8} -34 q-6 -8 0 -16 q6 -8 0 -16" class="jb-smoke"/>` : ''}
  </g>`;
}
// พัดลมเพดาน: ก้านแขวน + มอเตอร์ + ใบพัด 3 ใบ หมุนเร็ว/ช้าตามระดับ
export function fanArt(on, k = 1) {
  const dur = on && k > 0 ? (0.25 / Math.max(0.2, k)).toFixed(2) : 0;
  const blade = (a) => `<path d="M0 0 C 10 -6, 44 -10, 58 -4 C 60 2, 46 6, 10 6 Z" class="fan-blade" transform="rotate(${a})"/>`;
  return `<g class="cfan ${on ? 'run' : ''}">
    <rect x="-3" y="-44" width="6" height="22" class="fan-rod"/>
    <rect x="-12" y="-48" width="24" height="6" rx="2" class="fan-cap"/>
    <g transform="translate(0 6) scale(1 0.42)"><g class="fan-rotor" ${dur ? `style="animation-duration:${dur}s"` : ''}><circle r="60" class="fan-span"/>${blade(0)}${blade(120)}${blade(240)}</g></g>
    <ellipse cx="0" cy="0" rx="16" ry="12" class="fan-motor"/>
    <rect x="-9" y="10" width="18" height="8" rx="3" class="fan-light"/>
  </g>`;
}
// เต้ารับมีกราวด์ 3 ขาแบบเหมือนจริง (กรอบ 60×60 ก่อนขยาย): ขาแบน 2 รู + รูกราวด์กลม · รูเรืองแสงเมื่อมีไฟ
export function socketArt(live) {
  return `<g class="wsock ${live ? 'live' : ''}">
    <rect x="-30" y="-30" width="60" height="60" rx="8" class="body socket"/>
    <rect x="-25" y="-25" width="50" height="50" rx="6" class="sock-frame"/>
    <circle cx="0" cy="-27" r="1.6" class="sw-screw"/><circle cx="0" cy="27" r="1.6" class="sw-screw"/>
    <rect x="-20" y="-18" width="40" height="38" rx="9" class="sock-face"/>
    <rect x="-16" y="-8" width="6" height="14" rx="2" class="hole"/><rect x="10" y="-8" width="6" height="14" rx="2" class="hole"/>
    <circle cx="0" cy="13" r="4" class="hole"/>
  </g>`;
}

export function paletteIcon(item) {
  if (item.type === 'switch1') return `<svg class="pal-ico" viewBox="-34 -32 68 64">${switchArt(1, { on: true }, false)}</svg>`;
  if (item.type === 'switch2') return `<svg class="pal-ico" viewBox="-34 -32 68 64">${switchArt(2, { pos: 1 }, false)}</svg>`;
  if (item.type === 'socket') return `<svg class="pal-ico" viewBox="-34 -32 68 64">${socketArt(false)}</svg>`;
  if (item.type === 'switch4') return `<svg class="pal-ico" viewBox="-34 -32 68 64">${switchArt(4, { pos: 'cross' }, false)}</svg>`;
  if (item.type === 'dimmer') return `<svg class="pal-ico" viewBox="-34 -32 68 64">${dimmerArt({ kind: item.preset?.kind || 'lamp', pct: 60, speed: 3 }, false)}</svg>`;
  if (item.type === 'motion_sw') return `<svg class="pal-ico" viewBox="-34 -32 68 64">${motionArt({}, { closed: true, enabled: true }, false, 1)}</svg>`;
  if (item.type === 'photo_sw' || item.type === 'timer_sw') return `<svg class="pal-ico" viewBox="-34 -32 68 64">${timedArt(item.type, {}, { closed: true, enabled: true }, false)}</svg>`;
  if (item.type === 'jbox') return `<svg class="pal-ico" viewBox="-146 -40 312 86">${jboxArt({ loose: 'none' }, null, false)}</svg>`;
  if (item.type === 'fan') return `<svg class="pal-ico" viewBox="-62 -50 124 76"><g class="art">${fanArt(false)}</g></svg>`;
  if (item.type === 'load') return `<svg class="pal-ico" viewBox="-52 -34 106 66"><g class="art">${loadArt(item.preset?.kind || 'general', true)}</g></svg>`;
  if (item.type === 'lamp') return `<svg class="pal-ico" viewBox="-30 -40 60 76"><g class="bulb lit"><path d="M-9 -12 C-9 -4 -22 0 -22 14 A22 22 0 1 0 22 14 C22 0 9 -4 9 -12 Z" class="bulb-glass"/><path d="M-4 8 Q-2 3 0 8 Q2 13 4 8" class="bulb-filament"/><rect x="-11" y="-34" width="22" height="22" rx="3" class="bulb-base"/></g></svg>`;
  return null;
}
function faultBadge(s) {
  if (!s.fault) return '';
  const t = { shortLN: 'ช็อต L-N', shortLG: 'ช็อต L-G', leak: 'รั่ว 35mA' }[s.fault] || s.fault;
  return `<rect x="-34" y="-88" width="68" height="16" rx="4" class="fault-badge"/><text x="0" y="-76" class="tiny fault-badge-txt">${t}</text>`;
}

// ---------- วาดทั้งกระดาน ----------
export function renderBoard(layers, store, sim, ui) {
  const { doc } = store;
  const sel = store.selection;
  const fault = ui.fault || { wires: new Set(), comps: new Set() };
  const hl = ui.hlSet; // ด่าน 9: วงจรที่เน้น (ส่วนอื่นจางลง)
  layers.comps.ownerSVGElement?.classList.toggle('hl-on', !!hl);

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
    html += `<g class="comp ${selected ? 'selected' : ''} ${fault.comps.has(c.id) ? 'faulted' : ''}${hl?.comps.has(c.id) ? ' hl' : ''}" data-comp="${esc(c.id)}" transform="translate(${c.x} ${c.y}) rotate(${c.rot || 0})">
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
      // ชื่อวงจร: ป้ายใต้ตู้ ตรงกับลูกย่อย มีเส้นชี้จากขอบตู้ (เอียงเพื่อไม่ทับป้ายของช่องข้างเคียง)
      if (name) {
        const y0 = cu.y + H, ty = y0 + 18;
        html += `<g class="circuit-tag"><line x1="${k.x}" y1="${y0}" x2="${k.x}" y2="${y0 + 10}" class="circuit-tick"/>
          <text x="${k.x + 2}" y="${ty}" transform="rotate(40 ${k.x + 2} ${ty})" class="circuit-txt" text-anchor="start">${esc(name)}</text></g>`;
      }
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
    const cls = ['wire', st.live ? 'live' : '', st.I > 0.001 ? 'flow' : '', st.heat || '', fault.wires.has(w.id) ? 'fault' : '', selected ? 'selected' : '', ui.probeWire === w.id ? 'probed' : '', hl?.wires.has(w.id) ? 'hl' : ''].join(' ');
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
      html += `<circle cx="${c.x + rx}" cy="${c.y + ry}" r="5.5" class="term k-${t.kind} p-${pot}${hl?.comps.has(c.id) ? ' hl' : ''}" data-term="${esc(c.id)}|${esc(t.id)}"><title>${esc(c.label)} · ${esc(t.label)}</title></circle>`;
    }
  }
  // โหมดสอน: วงกลมกะพริบรอบจุดที่ลูกศรชี้ (ขนาดบนจอคงที่ไม่ขึ้นกับการซูม)
  if (ui.tutMark) {
    const k = 1 / (store.view?.zoom || 1);
    html += `<g class="tut-ring" pointer-events="none"><circle cx="${ui.tutMark[0]}" cy="${ui.tutMark[1]}" r="${16 * k}" style="stroke-width:${3 * k}"/></g>`;
  }
  layers.terms.innerHTML = html;
}

// ไขควงเช็คไฟ: ปลายแตะที่ (x, y) ด้ามเฉียงขึ้นขวา หลอดนีออนในด้ามเรืองส้มเมื่อมีไฟ
export function testerArt(x, y, lit) {
  return `<g class="tester ${lit ? 'lit' : ''}" transform="translate(${x} ${y}) rotate(-35)" pointer-events="none">
    <rect x="-1.5" y="-30" width="3" height="28" class="t-shaft"/>
    <rect x="-7" y="-92" width="14" height="64" rx="5" class="t-body"/>
    <rect x="-3.5" y="-80" width="7" height="22" rx="3" class="t-neon"/>
    ${lit ? '<circle cx="0" cy="-69" r="14" class="t-glow"/>' : ''}
    <circle cx="0" cy="-90" r="4" class="t-cap"/>
  </g>`;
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
    const [gx, gy] = ed.snapPt(ed.mouse, ed.place.type);
    const c = { id: '__ghost', type: ed.place.type, props, state: { ...(def.state || {}) }, x: gx, y: gy, rot: ed.place.rot };
    html += `<g class="ghost" transform="translate(${c.x} ${c.y}) rotate(${c.rot})">${drawShape(c, null, { usedModules: () => 0 })}</g>`;
  }
  // เครื่องมือวัด: ห่วงแคลมป์บนสาย / ปลายสายวัดแดง-ดำ
  const pr = ed.probe;
  if (ed.mode === 'probe' && pr) {
    if (pr.kind === 'clamp' && pr.at) html += `<circle cx="${pr.at[0]}" cy="${pr.at[1]}" r="13" class="clamp-ring"/><text x="${pr.at[0]}" y="${pr.at[1] - 18}" class="small probe-lbl">${esc(pr.text || '')}</text>`;
    const dot = (t, cls, lbl) => { const p = t && termWorld(store.comp(t.c), t.t); return p ? `<circle cx="${p.x}" cy="${p.y}" r="9" class="probe-dot ${cls}"/><text x="${p.x}" y="${p.y - 13}" class="tiny probe-lbl">${lbl}</text>` : ''; };
    if (pr.kind === 'volt') {
      // มัลติมิเตอร์: ตัวเครื่องลอยเหนือจุดวัด มีสายวัดแดง-ดำโค้งลงไปที่ปลายวัด
      const pa = pr.a && termWorld(store.comp(pr.a.c), pr.a.t), pb = pr.b && termWorld(store.comp(pr.b.c), pr.b.t);
      if (pa) {
        const mx = pb ? (pa.x + pb.x) / 2 : pa.x + 40, my = Math.min(pa.y, pb ? pb.y : pa.y) - 120;
        const lead = (p, dx, cls) => `<path d="M${mx + dx} ${my + 36} Q${mx + dx} ${(my + 36 + p.y) / 2 + 30} ${p.x} ${p.y}" class="mm-lead ${cls}"/>`;
        html += `<g pointer-events="none">${lead(pa, -12, 'red')}${pb ? lead(pb, 12, 'black') : ''}
          <rect x="${mx - 34}" y="${my - 40}" width="68" height="76" rx="8" class="mm-body ${pr.beep ? 'beep' : ''}"/>
          <rect x="${mx - 27}" y="${my - 33}" width="54" height="22" rx="3" class="mm-lcd"/>
          <text x="${mx + 24}" y="${my - 17}" text-anchor="end" class="mm-txt">${esc(pr.text || '')}</text>
          <circle cx="${mx}" cy="${my + 10}" r="11" class="mm-knob"/>
          <circle cx="${mx - 12}" cy="${my + 30}" r="3.5" class="mm-jack red"/><circle cx="${mx + 12}" cy="${my + 30}" r="3.5" class="mm-jack black"/></g>`;
      }
      html += dot(pr.a, 'red', 'แดง') + dot(pr.b, 'black', 'ดำ');
    }
    if (pr.kind === 'insul') html += dot(pr.a, 'megger', 'LINE') + dot(pr.b, 'megger', 'EARTH');
    if (pr.kind === 'tester' && pr.a) {
      const p = termWorld(store.comp(pr.a.c), pr.a.t);
      if (p) html += testerArt(p.x, p.y, !!pr.lit);
    }
    if (pr.kind === 'earth' && pr.rod) { const r = store.comp(pr.rod); if (r) html += `<circle cx="${r.x}" cy="${r.y}" r="34" class="probe-dot earth"/><text x="${r.x}" y="${r.y - 40}" class="tiny probe-lbl">${esc(pr.text || '')}</text>`; }
  }
  // สายที่เลือก: จุดจับสำหรับแก้แนวสาย (วงกลม = จุดหักมุม, สี่เหลี่ยม = ปลายสาย) ขนาดบนจอคงที่ไม่ขึ้นกับการซูม
  const sw = ed.mode === 'select' && store.selection?.kind === 'wire' ? store.wire(store.selection.id) : null;
  if (sw) {
    const z = store.view.zoom || 1, k = (ed.touchUI ? 1.5 : 1) / z;
    const we = ed.wedit && ed.wedit.id === sw.id && ed.wedit.moved ? ed.wedit : null;
    let poly = dedupe(wirePoints(store, sw) || []);
    if (we?.kind === 'end' && poly.length) {
      // กำลังลากปลายสาย: เส้นประจากปลายที่ไม่ขยับ ผ่านจุดหักมุมเดิม ไปยังเมาส์/ขั้วที่จะต่อ
      const hv = ed.hoverTerm && termWorld(store.comp(ed.hoverTerm.c), ed.hoverTerm.t);
      const tip = hv ? [hv.x, hv.y] : [Math.round(ed.mouse[0]), Math.round(ed.mouse[1])];
      const other = we.side === 'from' ? poly[poly.length - 1] : poly[0];
      const route = we.side === 'from' ? orthoRoute([tip, ...sw.pts, other]) : orthoRoute([other, ...sw.pts, tip]);
      const t = WIRE_TYPES[sw.props.type] || WIRE_TYPES.L;
      html += `<path d="${pathD(route)}" class="draft" stroke="${t.color}"/>`;
      html += `<rect x="${tip[0] - 6 * k}" y="${tip[1] - 6 * k}" width="${12 * k}" height="${12 * k}" class="w-end active" style="stroke-width:${2 * k}"/>`;
      poly = poly.filter((_, i) => (we.side === 'from' ? i > 0 : i < poly.length - 1));
    }
    poly.forEach((p, i) => {
      const end = !we || we.kind !== 'end' ? i === 0 || i === poly.length - 1 : (we.side === 'from' ? i === poly.length - 1 : i === 0);
      if (end) html += `<rect x="${p[0] - 5 * k}" y="${p[1] - 5 * k}" width="${10 * k}" height="${10 * k}" class="w-end" style="stroke-width:${1.6 * k}"/>`;
      else html += `<circle cx="${p[0]}" cy="${p[1]}" r="${5 * k}" class="w-handle" style="stroke-width:${1.8 * k}"/>`;
    });
  }
  if (ed.hoverTerm) {
    const p = termWorld(store.comp(ed.hoverTerm.c), ed.hoverTerm.t);
    if (p) html += `<circle cx="${p.x}" cy="${p.y}" r="10" class="term-hover"/>`;
  }
  layer.innerHTML = html;
}
