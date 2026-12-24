// solar.js — โหมดโซล่าเซลล์: อินเวอร์เตอร์ออนกริด + แผงโซล่าเซลล์ 1 แผง (เดินสาย DC + − เข้าอินเวอร์เตอร์เอง)
// ไม่คิดไฟฟ้าฝั่ง DC จริง (แรงดันแผง สตริง แบตเตอรี่): ตรวจแค่ว่าสายแผงต่อถูกขั้วหรือไม่
// ไฟล์นี้ไม่ใช้ window/document จึงรัน Unit Test ใน Node.js ได้
//
// แกนจำลองเดิม (solver.js) เรียกไฟล์นี้เฉพาะเมื่อ solve() ได้ opts.solar และบนกระดานมีอินเวอร์เตอร์
// ด่าน 1–9, Sandbox และไฟล์เดิมจึงคำนวณแบบเดิมทุกอย่าง
//
// แบบจำลองอย่างง่าย:
// - ต่อกับไฟการไฟฟ้า (ขั้ว L/N ต่อถึง L/N ของมิเตอร์ และการไฟฟ้ามีไฟ): จ่ายกระแสเข้า L ออกทาง N เท่ากับ ขนาด × แสงแดด ÷ 220 V
//   (แหล่งจ่ายกระแส ไม่คิดมุมเฟส PF = 1) ใช้ไฟในบ้านก่อน ส่วนที่เหลือไหลออกมิเตอร์ = ขายไฟคืน
// - ไฟการไฟฟ้าหาย / ปิดเมน / ปิดเบรกเกอร์ของอินเวอร์เตอร์: ระบบกันไฟย้อน (anti-islanding) สั่งหยุดจ่ายทันที
// - ไฟกลับมา: รอนับถอยหลัง PV_RECONNECT_S วินาทีบนจอก่อนต่อกลับ (ค่าตั้งเพื่อการสอน ไม่ใช่ค่าจริง)
// - ตั้งโจทย์ "ระบบกันไฟย้อนเสีย": ไฟการไฟฟ้าหายแล้วยังจ่าย 220 V ต่อ (เป็นแหล่งจ่ายแรงดัน) จนกว่าโหลดจะเกินกำลังที่ผลิตได้
import { DEFS, V_NOMINAL } from './catalog.js';

export const PV_RECONNECT_S = 10;     // วินาทีบนจอ ก่อนต่อกลับหลังไฟการไฟฟ้ามา (ตั้งเองเพื่อการสอน)
export const SUN_DEFAULT = 70;        // แสงแดดเริ่มต้น (%) · บ้านตัวอย่างใช้ไฟราว 2.2 kW: 70% ยังซื้อไฟเล็กน้อย ปิดแอร์แล้วขายคืน
export const SOLAR_NOTE =
  'โหมดโซล่าเซลล์คิดแบบง่ายเพื่อการเรียน: อินเวอร์เตอร์จ่ายไฟ = ขนาด × แสงแดด เมื่อต่อสายแผงถูกขั้ว · ไม่คิดแรงดัน/กระแสฝั่ง DC อุณหภูมิแผง มุมเฟส และการสูญเสีย · ' +
  'เวลารอต่อกลับ 10 วินาทีบนจอเป็นค่าที่ตั้งเองเพื่อการสอน · ค่าในโหมดนี้ไม่ใช่ข้อกำหนดของ กฟภ./กฟน. ' +
  '(ขนาดที่ขายไฟคืนได้ อัตรารับซื้อ อินเวอร์เตอร์ที่ขึ้นทะเบียน เวลาหยุดจ่าย/ต่อกลับ และป้ายเตือน ต้องตรวจกับประกาศของการไฟฟ้าก่อนใช้สอน)';

export const isInverter = (c) => !!DEFS[c.type]?.inverter;
export const isPanel = (c) => !!DEFS[c.type]?.pvPanel;
export const hasSolar = (circuit) => circuit.comps.some((c) => isInverter(c) || isPanel(c));
export function invKW(c) { return Number(c.props?.kw) === 5 ? 5 : 3; }
export function docSun(doc) { const v = Number(doc?.sun); return Number.isFinite(v) && v >= 0 && v <= 100 ? v : SUN_DEFAULT; }

/**
 * ตรวจสายฝั่ง DC: แผงโซล่าเซลล์ต่อเข้าขั้ว PV+ PV− ของอินเวอร์เตอร์ถูกขั้วหรือไม่ (ดูจากการเชื่อมต่อของสายเท่านั้น)
 * dc ของอินเวอร์เตอร์: 'ok' ถูกขั้ว · 'rev' สลับ + − · 'short' PV+ ต่อถึง PV− · 'mix' สาย DC ไปต่อกับขั้ว AC · 'none' ยังไม่ต่อแผง
 * @returns { inv: {id: {dc, panel}}, panel: {id: {inv, dc}} }
 */
export function pvDcLinks(circuit, g, key) {
  const out = { inv: {}, panel: {} };
  const panels = circuit.comps.filter(isPanel), invs = circuit.comps.filter(isInverter);
  const root = (c, t) => g.dsu.find(key(c, t));
  // ราก (กลุ่มขั้วที่ต่อถึงกัน) ที่มีขั้วชนิดอื่นที่ไม่ใช่ DC ปนอยู่ = สาย DC ไปต่อกับขั้ว AC
  const acRoots = new Set();
  for (const c of circuit.comps) for (const t of DEFS[c.type]?.terms(c.props) || []) {
    if (t.kind === 'DCP' || t.kind === 'DCN') continue;
    const r = root(c.id, t.id); if (r !== null) acRoots.add(r);
  }
  for (const p of panels) out.panel[p.id] = { inv: null, dc: 'none' };
  for (const c of invs) {
    const rP = root(c.id, 'PVP'), rM = root(c.id, 'PVN');
    let dc = 'none', panel = null;
    if ((rP !== null && acRoots.has(rP)) || (rM !== null && acRoots.has(rM))) dc = 'mix';
    else if (rP !== null && rP === rM) dc = 'short';
    // ขั้ว + กับ − ของแผงต่อมาถึงขั้วเดียวกันของอินเวอร์เตอร์ = ลัดวงจรแผง
    else {
      const sp = panels.find((p) => { const a = root(p.id, 'P'); return a !== null && a === root(p.id, 'M') && (a === rP || a === rM); });
      if (sp) { dc = 'short'; panel = sp.id; }
    }
    if (dc === 'none') {
      const ok = panels.find((p) => root(p.id, 'P') === rP && rP !== null && root(p.id, 'M') === rM && rM !== null);
      const rev = !ok && panels.find((p) => root(p.id, 'P') === rM && rM !== null && root(p.id, 'M') === rP && rP !== null);
      if (ok) { dc = 'ok'; panel = ok.id; } else if (rev) { dc = 'rev'; panel = rev.id; }
    }
    out.inv[c.id] = { dc, panel };
    if (panel && out.panel[panel].inv === null) out.panel[panel] = { inv: c.id, dc };
  }
  // แผงที่ขั้ว + ต่อถึงขั้ว − ของตัวเอง (ลัดวงจรฝั่ง DC) หรือต่อเข้าขั้ว AC
  for (const p of panels) {
    const rP = root(p.id, 'P'), rM = root(p.id, 'M');
    if (out.panel[p.id].inv) continue;
    if ((rP !== null && acRoots.has(rP)) || (rM !== null && acRoots.has(rM))) out.panel[p.id].dc = 'mix';
    else if (rP !== null && rP === rM) out.panel[p.id].dc = 'short';
  }
  return out;
}

// คำเตือน/หมายเหตุฝั่ง DC (ใช้ได้ทั้งตอนจ่ายไฟและหยุดจ่ายไฟ เพราะดูจากสายอย่างเดียว)
export function pvDcWarnings(circuit, links, warnings, notes) {
  const label = (id) => circuit.comps.find((x) => x.id === id)?.label || id;
  for (const [id, x] of Object.entries(links.inv)) {
    if (x.dc === 'rev') warnings.push(`${label(id)}: ต่อสายแผงโซล่าเซลล์ ${label(x.panel)} สลับขั้ว + − — อินเวอร์เตอร์ไม่ยอมทำงาน (ของจริงอาจทำให้อินเวอร์เตอร์เสียหาย) ต้องต่อ + เข้า PV+ และ − เข้า PV−`);
    if (x.dc === 'short') warnings.push(`${label(id)}: สายแผงลัดวงจร (ขั้ว + กับ − ต่อถึงกัน ลัดวงจรฝั่ง DC) — อินเวอร์เตอร์ไม่ทำงาน · สาย + ต้องเข้า PV+ และสาย − เข้า PV− อย่างละเส้น`);
    if (x.dc === 'mix') warnings.push(`${label(id)}: สายฝั่ง DC (PV+ / PV−) ไปต่อกับขั้วไฟ AC — ห้ามต่อสายแผงปนกับวงจรไฟบ้าน`);
    if (x.dc === 'none') notes.push(`${label(id)}: ยังไม่ได้ต่อสายจากแผงโซล่าเซลล์เข้าขั้ว PV+ PV− จึงไม่มีไฟจากแผงให้จ่าย`);
  }
  for (const [id, x] of Object.entries(links.panel)) {
    if (x.inv) continue;
    if (x.dc === 'short') warnings.push(`${label(id)}: ขั้ว + กับ − ของแผงต่อถึงกัน (ลัดวงจรฝั่ง DC)`);
    else if (x.dc === 'mix') warnings.push(`${label(id)}: สายจากแผงโซล่าเซลล์ไปต่อกับขั้วไฟ AC — สายแผงต้องเข้าขั้ว PV+ PV− ของอินเวอร์เตอร์เท่านั้น`);
    else if (!Object.keys(links.inv).length) notes.push(`${label(id)}: ยังไม่มีอินเวอร์เตอร์ให้ต่อแผง`);
  }
}

/**
 * แหล่งจ่ายจากอินเวอร์เตอร์สำหรับการคำนวณหนึ่งรอบ (เรียกจาก analyze ใน solver.js)
 * @param o.pv     ctx.pv = { sun: 0–1, gridDown, wait:Set(id ที่กำลังนับถอยหลัง), off:Set(id ที่หยุดเพราะเกินกำลังในรอบนี้) }
 * @param o.graph  () => โครงข่ายการเชื่อมต่อ ณ สถานะนี้ (buildGraph ของ solver)
 * @returns { inject:[{k, I}], fix:[[k, V]], info:{ id: {...} } }
 */
export function pvSources({ circuit, states, meter, pv, gridOk, graph, key }) {
  const out = { inject: [], fix: [], info: {} };
  const invs = circuit.comps.filter(isInverter);
  if (!invs.length) return out;
  const g = graph();
  const dcl = pvDcLinks(circuit, g, key);
  const rL = meter && gridOk ? g.dsu.find(key(meter.id, 'L_out')) : null;
  const rN = meter && gridOk ? g.dsu.find(key(meter.id, 'N_out')) : null;
  for (const c of invs) {
    const kL = key(c.id, 'L'), kN = key(c.id, 'N');
    const Pmax = invKW(c) * 1000, P = Pmax * Math.max(0, Math.min(1, pv.sun));
    const sees = rL !== null && rL !== rN && g.dsu.find(kL) === rL && g.dsu.find(kN) === rN;
    // ขั้ว L/N ของอินเวอร์เตอร์ต่อถึงมิเตอร์แบบสลับขั้ว (มีไฟ แต่ L/N กลับกัน)
    const swapped = rL !== null && rL !== rN && g.dsu.find(kL) === rN && g.dsu.find(kN) === rL;
    const link = dcl.inv[c.id], dcOk = link.dc === 'ok';
    const info = { kw: invKW(c), Pmax, sees, swapped, status: 'stop', P: 0, I: 0, dc: dcOk && P > 0, dcLink: link.dc, panel: link.panel };
    // ต้องต่อสายแผงถูกขั้วก่อน อินเวอร์เตอร์จึงมีไฟ DC ให้แปลง (ไม่จ่ายทั้งต่อกับการไฟฟ้า และกรณีกันไฟย้อนเสีย)
    if (!dcOk) info.status = 'pv-' + link.dc;
    else if (P <= 0) info.status = 'nosun';
    else if (sees && pv.wait?.has(c.id)) info.status = 'wait';
    else if (sees) {
      info.status = 'grid'; info.P = P; info.I = P / V_NOMINAL;
      out.inject.push({ k: kL, I: info.I }, { k: kN, I: -info.I });
    } else if (c.props.anti === 'fail' && !swapped) {
      // ระบบกันไฟย้อนเสีย: ไม่เห็นไฟการไฟฟ้า (ไฟดับ ปิดเมน) แต่ยังทำตัวเป็นแหล่งจ่าย 220 V เอง (ไฟย้อน / ไอส์แลนด์)
      if (pv.off?.has(c.id)) info.status = 'overload';
      else {
        info.status = 'island'; out.fix.push([kL, V_NOMINAL], [kN, 0]);
        // อุปกรณ์อื่นที่ต่อถึงขั้ว L ของอินเวอร์เตอร์ (ได้ไฟย้อน) · เหลือแค่เบรกเกอร์ของตัวเอง 1 ตัว = ปิดเบรกเกอร์แยกแล้ว
        const r = g.dsu.find(kL), others = new Set();
        for (const k of g.dsu.p.keys()) { const cid = k.slice(0, k.lastIndexOf(':')); if (cid !== c.id && g.dsu.find(k) === r) others.add(cid); }
        info.feeds = others.size;
      }
    }
    out.info[c.id] = info;
  }
  return out;
}

// หลังแก้สมการ: คิดกำลังที่อินเวอร์เตอร์ "ไอส์แลนด์" จ่ายจริง ถ้าเกินกำลังที่ผลิตได้ (แดดน้อย/โหลดมาก) ให้หยุดจ่าย
// คืน id ที่ต้องหยุด (solver จะคำนวณใหม่อีกรอบ) หรือ null
export function pvIslandCheck(pvOut, elems, volt, pv, key, circuit) {
  for (const [id, info] of Object.entries(pvOut.info)) {
    if (info.status !== 'island') continue;
    const kL = key(id, 'L');
    let I = 0;
    for (const e of elems) { if (e.a === kL) I += e.I; else if (e.b === kL) I -= e.I; }
    const c = circuit.comps.find((x) => x.id === id);
    const cap = invKW(c) * 1000 * Math.max(0, Math.min(1, pv.sun));
    info.I = Math.abs(I); info.P = info.I * V_NOMINAL;
    if (info.P > cap * 1.05 + 1) return id;
  }
  return null;
}

// สรุปของโหมดนี้: ผลิต / ใช้ในบ้าน / ซื้อ-ขายที่มิเตอร์ (W) + คำเตือน
// ซื้อ-ขาย = ใช้ในบ้าน − ผลิต (กำลังไฟจริง W ให้ตัวเลข 3 ช่องรวมกันลงตัว ไม่คิดการสูญเสียในสาย)
// netI = กระแสที่ขั้ว L ออกของมิเตอร์แบบมีทิศ (+ = ไฟไหลเข้าบ้าน) เก็บไว้ดูประกอบ
export function pvSummary(circuit, res, pv, netI) {
  const invs = circuit.comps.filter(isInverter);
  const gen = invs.reduce((s, c) => s + (res.comps[c.id]?.pv?.P || 0), 0);
  const grid = res.hasSource ? res.totalP - gen : 0;
  const sum = { gen, use: res.totalP, grid, netI, buy: grid > 1 ? grid : 0, sell: grid < -1 ? -grid : 0, gridDown: !!pv?.gridDown, sun: pv ? pv.sun : 0 };
  for (const c of invs) {
    const info = res.comps[c.id]?.pv;
    if (!info) continue;
    if (info.status === 'island' && info.feeds <= 1) res.notes.push(`${c.label}: ระบบกันไฟย้อนเสีย แต่ปิดเบรกเกอร์ของอินเวอร์เตอร์แล้ว บ้านจึงไม่ได้รับไฟย้อน (ขั้ว L ออกของเบรกเกอร์ตัวนี้และสายไปอินเวอร์เตอร์ยังมีไฟ)`);
    if (info.status === 'island' && info.feeds > 1) res.warnings.push(`อันตราย: ${c.label} ระบบกันไฟย้อนเสีย — ไฟการไฟฟ้าหายแล้วยังจ่ายไฟ 220 V ต่อ วงจรในบ้านยังมีไฟแม้ปิดเมน ต้องปิดเบรกเกอร์ของอินเวอร์เตอร์ก่อนทำงาน`);
    if (info.status === 'overload') res.warnings.push(`${c.label}: ระบบกันไฟย้อนเสียและจ่ายไฟเอง แต่โหลดมากกว่ากำลังที่ผลิตได้ จึงหยุดจ่าย`);
    if (info.swapped) res.warnings.push(`${c.label}: ต่อขั้ว L/N ของอินเวอร์เตอร์สลับกัน — อินเวอร์เตอร์ไม่ยอมจ่ายไฟ`);
    if (info.dc) res.notes.push(`${c.label}: สายจากแผงโซล่าเซลล์ (ฝั่ง DC) ยังมีไฟตลอดที่มีแดด แม้ปิดเบรกเกอร์ฝั่ง AC แล้ว (โปรแกรมนี้ไม่คิดแรงดันฝั่ง DC)`);
  }
  return sum;
}
