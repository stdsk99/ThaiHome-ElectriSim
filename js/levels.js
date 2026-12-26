// levels.js — โหมดฝึกหัด: Sandbox + ด่าน 1–9 (ด่าน 9 สุ่มจุดเสียจากเลขโจทย์) + โหมดโซล่าเซลล์ (อิสระ) + ใบงานโซล่าเซลล์ (ตรวจคำตอบ)
// ทุกด่าน "ตรวจผ่านจากพฤติกรรมไฟฟ้า" ไม่บังคับตำแหน่งวาง:
// โปรแกรมลองสับสวิตช์/เบรกเกอร์ จำลองไฟรั่ว/ลัดวงจรบนสำเนาของแบบงาน แล้วดูผลจากแกนจำลอง (solver.js)
// ไฟล์นี้ไม่ใช้ window/document จึงรัน Unit Test ใน Node.js ได้
import { emptyDoc } from './model.js';
import { DEFS, CU, termWorld, cuWidth, cuHeight, cuBarCount, INSUL_PASS_MOHM, V_NOMINAL } from './catalog.js';
import { SUN_DEFAULT } from './solar.js';
import { WS_ROWS, WS_MC, WS_TOL_KW, WS_DIRS, WS_SIZES, wsRowText, wsNum, emptyWs, cleanWs } from './solarws.js';
import { solve, circuitsOf, isConnected, probeVoltage, insulationTest, key, TRUE_EARTH } from './solver.js';

export const MODES = [
  { id: 'sandbox', name: 'Sandbox อิสระ', ready: true },
  {
    id: 'lv1', name: 'ด่าน 1: สายเมน & TN-C-S + หลักดิน', ready: true,
    brief: [
      'เดินสาย L และ N จากมิเตอร์เข้าเมนเบรกเกอร์ ด้วยสายที่รับกระแสได้ไม่น้อยกว่าพิกัดเมน',
      'เมนในช่องเมนจ่ายไฟ L ลงบัสบาร์ในตู้เอง ไม่ต้องเดินสาย L ออก แต่ต้องเดินสาย N ออกของเมนเข้าบาร์ N เอง',
      'ต่อจุด N-G 1 จุดก่อนเข้า RCD (เช่น จากขั้ว N เข้าของเมนไปบาร์ G)',
      'ต่อบาร์ G ลงหลักดิน',
    ],
  },
  {
    id: 'lv2', name: 'ด่าน 2: วงจรแสงสว่าง (1 ทาง / บันได 2 ทาง)', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว ลูกย่อย MCB 10A แบบเสียบรับไฟ L จากบัสบาร์แล้ว',
      'ต่อหลอด H1 ให้สวิตช์ 1 ทาง S1 เปิด-ปิดได้',
      'ต่อหลอด H2 แบบวงจรบันได ให้สวิตช์ 2 ทาง S2A และ S2B เปิด-ปิดได้จากทั้ง 2 จุด',
      'สวิตช์ต้องตัดสาย L (ใช้สายเทา/ดำเป็นสาย SW และ Traveler)',
    ],
  },
  {
    id: 'lv3', name: 'ด่าน 3: เต้ารับมีกราวด์ + RCBO', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว RCBO 16A 30mA แบบเสียบรับไฟ L จากบัสบาร์แล้ว แต่ขั้ว N เข้าต้องเดินสายจากบาร์ N เอง',
      'ต่อเต้ารับ P1 และ P2 ผ่าน RCBO ทั้งสาย L และ N',
      'ต่อขา G ของเต้ารับทุกตัวลงบาร์ G',
      'ระวัง: ถ้าต่อ N ของเต้ารับตรงจากบาร์ N (ข้าม RCBO) เสียบเครื่องแล้ว RCBO จะตัดเอง',
    ],
  },
  {
    id: 'lv4', name: 'ด่าน 4: โหลดหนัก จับคู่สายกับเบรกเกอร์', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว มีลูกย่อยแบบเสียบ MCB 2 ตัว และ RCBO 1 ตัว รับไฟ L จากบัสบาร์ (ปรับพิกัดได้ · RCBO ต้องเดินสาย N จากบาร์ N เอง)',
      'ต่อเครื่องทำน้ำอุ่น 4500W และแอร์ 1200W แยกคนละวงจร',
      'เลือกพิกัดเบรกเกอร์และขนาดสายให้ผ่าน Ib ≤ In ≤ Iz (Ib คิดจากพิกัดเครื่อง: กำลังไฟ ÷ (220 × PF))',
      'สายไปเครื่องทำน้ำอุ่นยาว 25 m (กรอกความยาวที่แผง Properties) แรงดันตกต้องไม่เกิน 5%',
      'เครื่องทำน้ำอุ่นต้องมีเครื่องตัดไฟรั่ว ≤ 30 mA และทุกเครื่องต้องต่อสายดิน',
    ],
  },
  {
    id: 'lv5', name: 'ด่าน 5: บ้าน 2 ชั้น 11 วงจร (ไล่เช็ก/ซ่อม)', ready: true,
    brief: [
      'ตู้บ้าน 2 ชั้น 11 วงจรนี้มีจุดผิด 5 จุด หาให้เจอแล้วซ่อม',
      'ใช้โวลต์มิเตอร์ (V) แคลมป์มิเตอร์ (C) และคำเตือนในแผงด้านขวาช่วยไล่เช็ก',
      'เมื่อซ่อมครบ กด "ตรวจคำตอบ" ทุกข้อต้องผ่าน',
    ],
  },
  {
    id: 'lv6', name: 'ด่าน 6: ไฟโถงบันได 3 จุด (2 ทาง + 4 ทาง + 2 ทาง)', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว ลูกย่อย MCB 10A แบบเสียบรับไฟ L จากบัสบาร์แล้ว',
      'ต่อหลอด H1 ให้เปิด-ปิดได้จาก 3 จุด: S2A (ชั้นล่าง) S4 (ชานพัก สวิตช์ 4 ทาง) และ S2B (ชั้นบน)',
      'แนวทาง: L จาก MCB เข้า COM ของ S2A · T1 และ T2 ของ S2A ไป A1 และ A2 ของ S4 · B1 และ B2 ของ S4 ไป T1 และ T2 ของ S2B · COM ของ S2B ไปขั้ว L ของหลอด · N จากบาร์ N ไปหลอด',
      'สวิตช์ต้องตัดสาย L (ใช้สายเทา/ดำเป็นสาย Traveler) และโยกสวิตช์ตัวไหนก็ได้ ไฟต้องเปลี่ยนสถานะ',
    ],
  },
  {
    id: 'lv7', name: 'ด่าน 7: กล่องพักสาย หาจุดต่อหลวม + วัดฉนวนก่อนจ่ายไฟ', ready: true,
    brief: [
      'วงจรเต้ารับนี้เดินสายผ่านกล่องพักสาย JB1 ไว้แล้ว MCB สับลงอยู่ มีสาย L เส้นหนึ่งฉนวนเสื่อม และมีจุดต่อหลวม 1 จุดในกล่องพักสาย',
      'ก่อนจ่ายไฟ: ใช้เครื่องวัดฉนวน (I) วัดระหว่างขั้ว L ออกของ MCB กับบาร์ G ถ้าต่ำกว่า 1 MΩ ให้ไล่หาสายที่ฉนวนเสื่อม แล้วเปลี่ยนสาย (ตั้งฉนวนเป็น "ปกติ")',
      'จ่ายไฟ: สับ MCB ขึ้น ตั้งเครื่องที่เสียบ P1 และ P2 เป็น 1500 W สังเกตกล่องพักสายและคำเตือน หาจุดต่อที่ร้อน แล้วขันให้แน่น (ตั้ง "ขั้วที่ต่อหลวม" เป็นไม่มี)',
      'เต้ารับทั้งสองต้องทำงานพร้อมกันได้ แรงดันตกไม่เกิน 5% และต่อสายดินครบ',
    ],
  },
  {
    id: 'lv8', name: 'ด่าน 8: พัดลมเพดาน + ตัวปรับรอบ และไฟหน้าบ้านใช้สวิตช์แสงแดด', ready: true,
    brief: [
      'ระบบเมนต่อไว้ให้แล้ว มีลูกย่อยแบบเสียบ 2 ตัว: วงจรพัดลมเพดาน และวงจรไฟหน้าบ้าน',
      'ต่อพัดลมเพดาน F1 ผ่านตัวปรับรอบ DM1 (DM1 ตั้งชนิดไว้ผิด ให้เลือกชนิดให้ถูกที่ Properties) และต่อสายดินที่พัดลม',
      'ต่อไฟหน้าบ้าน H1 ผ่านสวิตช์แสงแดด PS1 (ต้องต่อขั้ว N ของ PS1 ด้วย ไม่งั้นจะไม่ทำงาน)',
      'ทดลองเลื่อนนาฬิกาบนแถบเครื่องมือ: กลางวันไฟหน้าบ้านดับ กลางคืนไฟติด · อุปกรณ์ควบคุมทุกตัวต้องตัดสาย L',
    ],
  },
  {
    id: 'lv9', name: 'ด่าน 9: หาจุดเสีย (สุ่มโจทย์)', ready: true,
    brief: [
      'คุณคือช่างไฟที่รับงานซ่อมบ้านหลังนี้ บ้านมี 4 วงจร: ไฟ H1 (สวิตช์ S1), เต้ารับ P1 P2 (ผ่านกล่องพักสาย JB1), น้ำอุ่น WH1 และแอร์ AC1',
      'อ่านอาการใน "ใบแจ้งซ่อม" ด้านล่าง แล้วหาจุดเสียให้ครบตามตัวนับ (สายเดินไว้ครบแล้ว ไม่ต้องเดินสายใหม่)',
      'เจอแล้วกด "ชี้จุดเสีย" แล้วคลิกสายหรืออุปกรณ์ที่เสีย ถ้าถูก โปรแกรมจะซ่อมให้ · ชี้ผิดและขอคำใบ้จะนับไว้',
      'หาครบแล้วกด "ตรวจคำตอบ" · ครูใส่ "เลขโจทย์" เดียวกันให้ทั้งห้องได้',
    ],
  },
  {
    // โหมดอิสระ ไม่มีปุ่มตรวจคำตอบ · การคำนวณโซล่าอยู่ใน solar.js (ทำงานเฉพาะโหมดนี้)
    id: 'solar', name: 'โหมดโซล่าเซลล์ (อิสระ)', ready: true, free: true,
    brief: [
      'วางอุปกรณ์ไว้ให้แล้ว ยังไม่ได้เดินสาย: เดินสายมิเตอร์ → เมน, สาย N ออกของเมน → บาร์ N, จุด N-G และบาร์ G → หลักดิน',
      'ต่อหลอดไฟ H1 (ผ่านสวิตช์ S1) เต้ารับ P1 และแอร์ AC1 เข้าลูกย่อย C1 C2 C3',
      'ต่ออินเวอร์เตอร์ INV1 (ฝั่ง AC: L N G) เข้าลูกย่อยของมันเอง C4 และบาร์ N/G',
      'เดินสายจากแผงโซล่าเซลล์ PV1 บนหลังคา: ขั้ว + (สายแดง) เข้า PV+ และขั้ว − (สายดำ) เข้า PV− ของ INV1',
      'กด "▶ จ่ายไฟ" แล้วดูมิเตอร์ว่ากำลังซื้อไฟหรือขายไฟคืน · ติดตรงไหน กด "ดูเฉลย"',
    ],
  },
  {
    // ใบงานโซล่าเซลล์: บ้านหลังเดียวกับโหมดอิสระ (วางอุปกรณ์ไว้ ยังไม่เดินสาย) แต่มีตารางบันทึกค่า ข้อเลือกตอบ และปุ่มตรวจคำตอบ
    // ไม่มีปุ่ม "ดูเฉลย" (ดูเฉลยได้ในโหมดอิสระ) · ส่งงานและรวมผลได้เหมือนด่าน 1–9 · เนื้อหาใบงานอยู่ใน solarws.js
    id: 'solarws', name: 'ใบงานโซล่าเซลล์ (ตรวจคำตอบ)', ready: true,
    brief: [
      'ใบงานมี 4 ส่วน: ก เดินสาย · ข การทำงาน · ค ตารางบันทึกค่า · ง เลือกตอบ (ตรวจรวม 13 ข้อ) · อย่าเปลี่ยนชื่อและขนาดอุปกรณ์ (H1 18 W, AC1 1200 W, INV1 3 kW)',
      'ส่วน ก: มิเตอร์ → เมน MB1, N ออกของเมน → บาร์ N, จุด N-G และบาร์ G → หลักดิน · H1 (ผ่าน S1) เข้า C1, P1 เข้า C2, AC1 เข้า C3 · INV1 (L N G) เข้า C4 ตัวเดียว · แผง PV1 ขั้ว + เข้า PV+ และ − เข้า PV−',
      'ส่วน ข: กด "▶ จ่ายไฟ" ดูอินเวอร์เตอร์จ่ายไฟ แล้วลองกด "ทำให้ไฟการไฟฟ้าดับ" (ตอนตรวจ ระบบกันไฟย้อนของ INV1 ต้องตั้งเป็นปกติ)',
      'ส่วน ค: ตั้งแดดและสับ C3 ตามแต่ละแถวของตาราง เปิดไฟ H1 ไว้ รออินเวอร์เตอร์ต่อกลับ แล้วอ่านค่าที่แผงนี้ พิมพ์เป็น kW ทศนิยม 2 ตำแหน่ง',
      'ส่วน ง: เลือกคำตอบ แล้วกด "ตรวจคำตอบ" (กดซ้ำได้) · เสร็จแล้วกด "ส่งออก" เพื่อส่งงานให้อาจารย์',
    ],
  },
];
// โหมดที่ใช้การคำนวณโซล่าเซลล์ (แสงแดด ไฟการไฟฟ้าดับ อินเวอร์เตอร์ในแถบอุปกรณ์)
export const isSolarMode = (id) => id === 'solar' || id === 'solarws';
export const modeById = (id) => MODES.find((m) => m.id === id) || MODES[0];

// ---------- ตัวช่วยสร้างแบบงาน ----------
function builder(store) {
  const add = (type, x, y, props = {}, extra = {}) => {
    const c = store.addComp(type, x, y, 0, props);
    if (extra.label) c.label = extra.label;
    if (extra.state) c.state = { ...c.state, ...extra.state };
    return c;
  };
  const seat = (c, cu, u) => store.placeInSlot(c, cu, u);
  const T = (c, t) => termWorld(c, t);
  const wire = (a, ta, b, tb, props = {}, pts = []) => {
    const def = { L: 2.5, N: 2.5, G: 2.5, SWG: 1.5, SWB: 1.5 };
    const type = props.type || 'L';
    return store.addWire({ c: a.id, t: ta }, { c: b.id, t: tb }, pts, { type, size: def[type], length: 10, ...props });
  };
  return { add, seat, T, wire };
}

// ระบบเมนมาตรฐาน: มิเตอร์ → เมน (ช่องเมน) → บาร์ N · จุดต่อ N-G ที่ขั้ว N เข้าของเมน → บาร์ G → หลักดิน
function buildBase(store, { slots = 6, cuX = 420, cuY = 200, mainType = 'main_breaker', mainProps = { rating: 50 }, meter = '15(45)A', wired = true } = {}) {
  const b = builder(store);
  const cu = b.add('consumer_unit', cuX, cuY, { slots });
  const W = cuWidth(slots);
  const m = b.add('meter', cuX - 140, cuY - 140, { rating: meter });
  const rod = b.add('earth_rod', cuX + W + 80, cuY + 220, { R: 5 });
  const mb = b.add(mainType, cuX - 400, cuY + 600, mainProps);
  b.seat(mb, cu, 0);
  if (wired) {
    const big = { size: 16, length: 5 };
    const Lin = b.T(mb, 'L_in'), Nin = b.T(mb, 'N_in'), Nout = b.T(mb, 'N_out');
    const mL = b.T(m, 'L_out'), mN = b.T(m, 'N_out');
    b.wire(m, 'L_out', mb, 'L_in', { type: 'L', ...big }, [[mL.x, cuY + 20], [Lin.x, cuY + 20]]);
    b.wire(m, 'N_out', mb, 'N_in', { type: 'N', ...big }, [[mN.x, cuY + 40], [Nin.x, cuY + 40]]);
    b.wire(mb, 'N_out', cu, 'N1', { type: 'N', size: 16, length: 0.5 }, [[Nout.x, cuY + 280], [cuX + 60, cuY + 280], [cuX + 60, cuY + CU.nBarY0]]);
    const g1 = b.T(cu, 'G1');
    b.wire(mb, 'N_in', cu, 'G1', { type: 'G', size: 16, length: 0.5 }, [[Nin.x, cuY + 100], [g1.x, cuY + 100]]);
    const gk = 'G' + cuBarCount(slots), gp = b.T(cu, gk);
    b.wire(cu, gk, rod, 'E', { type: 'G', size: 10, length: 5 }, [[cuX + W + 80, gp.y]]);
  }
  return { b, cu, m, rod, mb, W, H: cuHeight(slots) };
}

// สายจากเบรกเกอร์ในตู้ไปอุปกรณ์ใต้ตู้ ผ่านช่องทางเดินสาย (lane) แนวนอน
function laneWire(b, from, ft, to, tt, laneY, props) {
  const a = b.T(from, ft), z = b.T(to, tt);
  return b.wire(from, ft, to, tt, props, [[a.x, laneY], [z.x, laneY]]);
}
export function newSandbox(store) {
  store.replaceDoc(emptyDoc('Sandbox อิสระ', 'sandbox'));
  store.addComp('consumer_unit', 400, 200, 0, { slots: 8 });
  store.view = { x: 40, y: 20, zoom: 1 };
}

// ---------- ตั้งกระดานเริ่มต้นของแต่ละโหมด ----------
export function setupMode(store, id, opts = {}) {
  const mode = modeById(id);
  if (mode.id === 'sandbox') return newSandbox(store);
  store.replaceDoc(emptyDoc(mode.name, mode.id));
  SETUPS[mode.id](store, opts);
  store.view = { x: 20, y: 10, zoom: mode.id === 'lv5' ? 0.45 : mode.id === 'lv9' || isSolarMode(mode.id) ? 0.6 : 0.8 };
}

const SETUPS = {
  lv1(store) {
    buildBase(store, { slots: 4, mainProps: { rating: 40 }, wired: false });
  },
  lv2(store) {
    const { b, cu } = buildBase(store, { slots: 4, mainProps: { rating: 40 } });
    const cb = b.add('mcb', 0, 1200, { mount: 'bus', rating: 10, curve: 'B', circuit: 'แสงสว่าง' }); b.seat(cb, cu, 2);
    const y0 = cu.y + cuHeight(4) + 200;
    b.add('switch1', cu.x + 140, y0, {}, { label: 'S1' });
    b.add('lamp', cu.x + 140, y0 + 180, { watt: 18 }, { label: 'H1' });
    b.add('switch2', cu.x + 360, y0, {}, { label: 'S2A' });
    b.add('switch2', cu.x + 600, y0, {}, { label: 'S2B' });
    b.add('lamp', cu.x + 480, y0 + 180, { watt: 18 }, { label: 'H2' });
  },
  lv3(store) {
    const { b, cu } = buildBase(store, { slots: 4, mainProps: { rating: 40 } });
    const rb = b.add('rcbo', 0, 1200, { mount: 'bus', rating: 16, sens: 30, circuit: 'เต้ารับ' }); b.seat(rb, cu, 2);
    const y0 = cu.y + cuHeight(4) + 220;
    b.add('socket', cu.x + 200, y0, { plugW: 0 }, { label: 'P1' });
    b.add('socket', cu.x + 440, y0, { plugW: 0 }, { label: 'P2' });
  },
  lv4(store) {
    const { b, cu } = buildBase(store, { slots: 6, mainProps: { rating: 50 } });
    const c1 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 16, curve: 'C' }); b.seat(c1, cu, 2);
    const c2 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 16, curve: 'C' }); b.seat(c2, cu, 3);
    const r1 = b.add('rcbo', 0, 1200, { mount: 'bus', rating: 16, sens: 30 }); b.seat(r1, cu, 4);
    const y0 = cu.y + cuHeight(6) + 240;
    b.add('load', cu.x + 180, y0, { kind: 'heater', W: 4500, PF: 1 }, { label: 'WH1' });
    b.add('load', cu.x + 480, y0, { kind: 'air', W: 1200, PF: 0.9 }, { label: 'AC1' });
  },
  lv5(store) { buildHouse(store); },
  lv6(store) {
    const { b, cu } = buildBase(store, { slots: 4, mainProps: { rating: 40 } });
    const cb = b.add('mcb', 0, 1200, { mount: 'bus', rating: 10, curve: 'B', circuit: 'ไฟโถงบันได' }); b.seat(cb, cu, 2);
    const y0 = cu.y + cuHeight(4) + 200;
    b.add('switch2', cu.x + 120, y0, {}, { label: 'S2A' });
    b.add('switch4', cu.x + 360, y0, {}, { label: 'S4' });
    b.add('switch2', cu.x + 600, y0, {}, { label: 'S2B' });
    b.add('lamp', cu.x + 360, y0 + 220, { watt: 18 }, { label: 'H1' });
  },
  lv7(store) {
    const { b, cu, W } = buildBase(store, { slots: 4, mainProps: { rating: 40 } });
    const cb = b.add('mcb', 0, 1200, { mount: 'bus', rating: 16, curve: 'C', circuit: 'เต้ารับห้องนั่งเล่น' }, { state: { on: false } }); b.seat(cb, cu, 2);
    const y0 = cu.y + cuHeight(4) + 240;
    const jb = b.add('jbox', cu.x + 260, y0, { loose: 'L3', looseLevel: 'heavy' }, { label: 'JB1' });
    const p1 = b.add('socket', cu.x + 120, y0 + 300, { plugW: 0 }, { label: 'P1' });
    const p2 = b.add('socket', cu.x + 420, y0 + 300, { plugW: 0 }, { label: 'P2' });
    const run = { size: 2.5, length: 15 }, br = { size: 2.5, length: 8 };
    const lane = cu.y + cuHeight(4) + 60;
    // สายเข้ากล่อง: L จาก MCB, N จากบาร์ N, G จากบาร์ G (อ้อมขวาตู้)
    laneWire(b, cb, 'L_out', jb, 'L1', lane, { type: 'L', ...run });
    const nP = b.T(cu, 'N3'), n1 = b.T(jb, 'N1');
    b.wire(cu, 'N3', jb, 'N1', { type: 'N', ...run }, [[cu.x + 10, nP.y], [cu.x + 10, lane + 20], [n1.x, lane + 20]]);
    const gP = b.T(cu, 'G5'), g1 = b.T(jb, 'G1');
    b.wire(cu, 'G5', jb, 'G1', { type: 'G', ...run }, [[gP.x, cu.y - 20], [cu.x + W + 40, cu.y - 20], [cu.x + W + 40, lane + 40], [g1.x, lane + 40]]);
    // สายออกจากกล่องไปเต้ารับ (สาย L ไป P1 ฉนวนเสื่อม — ใช้ตั้งโจทย์)
    for (const [p, i, dy] of [[p1, 2, 60], [p2, 3, 140]]) {
      const ly = y0 + dy;
      laneWire(b, jb, 'L' + i, p, 'L', ly, { type: 'L', ...br, ...(i === 2 ? { insul: 0.05 } : {}) });
      laneWire(b, jb, 'N' + i, p, 'N', ly + 20, { type: 'N', ...br });
      laneWire(b, jb, 'G' + i, p, 'G', ly + 40, { type: 'G', ...br });
    }
  },
  // level: 1 ง่าย / 2 ปานกลาง / 3 ยาก (ไม่ใส่ = 1) · level: null = แบบเดิมสุ่ม 2–3 จุด (โจทย์ที่บันทึกก่อนมีระดับ) · tutorial = โหมดสอน
  lv9(store, opts) { buildFaultHouse(store, opts.seed, { level: 'level' in opts ? opts.level : 1, tutorial: !!opts.tutorial }); },
  solar(store, opts) { buildSolarHouse(store, { wired: !!opts.answer }); },
  solarws(store) { buildSolarHouse(store); store.doc.solarWs = emptyWs(); },
  lv8(store) {
    const { b, cu } = buildBase(store, { slots: 4, mainProps: { rating: 40 } });
    const c1 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 10, curve: 'B', circuit: 'พัดลมเพดาน' }); b.seat(c1, cu, 2);
    const c2 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 10, curve: 'B', circuit: 'ไฟหน้าบ้าน' }); b.seat(c2, cu, 3);
    const y0 = cu.y + cuHeight(4) + 200;
    b.add('dimmer', cu.x + 100, y0, { kind: 'lamp', pct: 100 }, { label: 'DM1' });
    b.add('fan', cu.x + 100, y0 + 240, { W: 70, PF: 0.9 }, { label: 'F1' });
    b.add('photo_sw', cu.x + 440, y0, {}, { label: 'PS1' });
    b.add('lamp', cu.x + 440, y0 + 220, { watt: 18 }, { label: 'H1' });
  },
};

// ---------- ด่าน 5: บ้าน 2 ชั้น 11 วงจร (มีจุดผิดฝังไว้ 5 จุด) ----------
// จุดผิด: (1) N-G จุดที่ 2 หลังเมนกันดูด (2) สวิตช์แสงสว่างชั้น 2 ตัดสาย N
//        (3) เต้ารับชั้น 2 ไม่ต่อสายดิน (4) แอร์ 18000 BTU ใช้ MCB 10A (5) น้ำอุ่น 1 ใช้ MCB 32A กับสาย 2.5 mm²
export const HOUSE_CIRCUITS = [
  { name: 'แสงสว่าง ชั้น 1', In: 10, curve: 'B', size: 1.5, len: 20, dev: 'lamp', W: 18, sw: true },
  { name: 'แสงสว่าง ชั้น 2', In: 10, curve: 'B', size: 1.5, len: 25, dev: 'lamp', W: 18, sw: true, swOnN: true },
  { name: 'เต้ารับ โถง/โรงรถ', In: 16, size: 2.5, len: 20, dev: 'socket', W: 300 },
  { name: 'เต้ารับ ห้องครัว', In: 20, size: 2.5, len: 15, dev: 'socket', W: 1500 },
  { name: 'เต้ารับ ชั้น 2', In: 16, size: 2.5, len: 25, dev: 'socket', W: 300, noEarth: true },
  { name: 'แอร์ ห้องนอน 1', In: 16, size: 2.5, len: 15, dev: 'load', kind: 'air', W: 1200, PF: 0.9 },
  { name: 'แอร์ ห้องนอน 2', In: 10, size: 2.5, len: 15, dev: 'load', kind: 'air', W: 2400, PF: 0.9 },
  { name: 'แอร์ ห้องนอน 3', In: 16, size: 2.5, len: 20, dev: 'load', kind: 'air', W: 1200, PF: 0.9 },
  { name: 'ปั๊มน้ำ', In: 16, size: 2.5, len: 10, dev: 'load', kind: 'pump', W: 750, PF: 0.8 },
  { name: 'น้ำอุ่น ห้องน้ำ 1', In: 32, size: 2.5, len: 15, dev: 'load', kind: 'heater', W: 4500, PF: 1 },
  { name: 'น้ำอุ่น ห้องน้ำ 2', In: 20, size: 2.5, len: 15, dev: 'load', kind: 'heater', W: 3500, PF: 1, sw: true },
];

function buildHouse(store) {
  const slots = 12;
  const { b, cu, mb, W, H } = buildBase(store, {
    slots, cuX: 460, cuY: 220, mainType: 'rcd_main', mainProps: { kind: 'RCBO', rating: 63, sens: 30 }, meter: '30(100)A',
  });
  const bottom = cu.y + H;
  HOUSE_CIRCUITS.forEach((ci, i) => {
    const cb = b.add('mcb', 0, 3000, { mount: 'bus', rating: ci.In, curve: ci.curve || 'C', circuit: ci.name });
    cb.label = 'C' + (i + 1);
    b.seat(cb, cu, 2 + i);

    const dx = cu.x + 120 + i * 210, dy = bottom + 580;
    const p = { type: 'L', size: ci.size, length: ci.len };
    const laneL = bottom + 60 + i * 10, laneN = bottom + 200 + i * 10, laneG = bottom + 340 + i * 10;
    let dev;
    if (ci.dev === 'lamp') dev = b.add('lamp', dx, dy, { watt: ci.W }, { label: 'H' + (i + 1) });
    else if (ci.dev === 'socket') dev = b.add('socket', dx, dy, { plugW: ci.W }, { label: 'P' + (i + 1) });
    else dev = b.add('load', dx, dy, { kind: ci.kind, W: ci.W, PF: ci.PF }, { label: { air: 'AC', pump: 'PM', heater: 'WH' }[ci.kind] + (i + 1) });
    const nTerm = 'N' + (i + 3);
    const nP = b.T(cu, nTerm), nx = cu.x - 20 - i * 10;
    const nWire = (to, tt) => {
      const fz = b.T(to, tt);
      return b.wire(cu, nTerm, to, tt, { type: 'N', size: ci.size, length: ci.len }, [[nx, nP.y], [nx, laneN], [fz.x, laneN]]);
    };
    if (ci.sw) {
      const sw = b.add('switch1', dx, dy - 150, {}, { label: 'S' + (i + 1), state: { on: ci.dev === 'lamp' } });
      if (ci.swOnN) {
        // จุดผิด: สวิตช์อยู่ฝั่ง N — สาย L จาก MCB เข้าหลอดตรง
        laneWire(b, cb, 'L_out', dev, 'L', laneL, p);
        const dn = b.T(dev, 'N'), si = b.T(sw, 'L_in');
        b.wire(dev, 'N', sw, 'L_in', { type: 'SWG', size: ci.size, length: 3 }, [[dn.x, dy - 70], [si.x + 30, dy - 70], [si.x + 30, si.y - 20], [si.x, si.y - 20]]);
        nWire(sw, 'L_out');
      } else {
        laneWire(b, cb, 'L_out', sw, 'L_in', laneL, p);
        b.wire(sw, 'L_out', dev, 'L', { type: 'SWG', size: ci.size, length: 3 });
        nWire(dev, 'N');
      }
    } else {
      laneWire(b, cb, 'L_out', dev, 'L', laneL, p);
      nWire(dev, 'N');
    }
    if (DEFS[dev.type].faults && !ci.noEarth) {
      const gT = 'G' + (i + 2), gp = b.T(cu, gT), gx = cu.x + W + 30 + i * 10, gy = cu.y - 20 - i * 10;
      const dz = b.T(dev, 'G');
      b.wire(cu, gT, dev, 'G', { type: 'G', size: ci.size, length: ci.len }, [[gp.x, gy], [gx, gy], [gx, laneG], [dz.x, laneG]]);
    }
  });
  // จุดผิด: N-G จุดที่ 2 ที่บาร์ N (หลังเมนกันดูด)
  const n2 = b.T(cu, 'N2'), g13 = b.T(cu, 'G13');
  b.wire(cu, 'N2', cu, 'G13', { type: 'G', size: 2.5, length: 0.5 }, [[n2.x + 20, n2.y], [n2.x + 20, cu.y + 110], [g13.x, cu.y + 110]]);
}

// ---------- ด่าน 9: บ้าน 4 วงจร สุ่มจุดเสีย 2–3 จุดจากเลขโจทย์ ----------
// doc.lv9 = { seed, faults: [{ id, type, text, accept: { comps, wires }, fix }], found: [fault id], wrong }
// fix = { props: [{ c|w, k, v }], swap: { L, N, comp }, rewire: { remove: [wire id], add: [{ from, to, props }] } }
export const LV9_TYPES = ['loose', 'cut', 'swapLN', 'swOnN', 'earthOff', 'insul'];
export const LV9_SEED_MAX = 9999;
export function rng32(seed) { // mulberry32: ได้ลำดับสุ่มเดิมทุกครั้งจากเลขโจทย์เดียวกัน
  let a = (Number(seed) >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// ระดับความยาก (จำนวนจุดเสีย) · ระดับง่ายใช้เฉพาะจุดเสียที่มีอาการให้เห็นชัด
export const LV9_LEVELS = { 1: 'ง่าย (1 จุด)', 2: 'ปานกลาง (2 จุด)', 3: 'ยาก (3 จุด)' };
export const lv9Level = (v) => { const n = Number(v); return v !== null && v !== '' && [1, 2, 3].includes(n) ? n : null; };
// อุปกรณ์ของแต่ละวงจร (ใช้เน้นวงจรบนกระดานเมื่อแตะข้อในใบแจ้งซ่อม)
export const LV9_PARTS = { light: ['C1', 'S1', 'H1'], sock: ['C2', 'JB1', 'P1', 'P2'], heat: ['C3', 'WH1'], air: ['C4', 'AC1'] };
// ชื่อวงจรสำหรับคำใบ้ (บอกวงจร ไม่บอกสาย)
export const LV9_CIRCUITS = { light: 'วงจรแสงสว่าง (C1 → S1 → H1)', sock: 'วงจรเต้ารับ (C2 → JB1 → P1, P2)', heat: 'วงจรน้ำอุ่น (C3 → WH1)', air: 'วงจรแอร์ (C4 → AC1)' };
// งานตรวจก่อนส่งมอบที่อยู่ในใบแจ้งซ่อมทุกโจทย์ (สายดินขาด/ฉนวนเสื่อมไม่มีอาการให้เห็น จึงอยู่ในข้อนี้)
export const LV9_HANDOVER = 'ก่อนส่งมอบบ้าน: ตรวจว่าเต้ารับและเครื่องใช้ที่มีขา G ต่อสายดินถึงตู้ครบ และวัดฉนวนทุกวงจรได้ไม่น้อยกว่า 1 MΩ';
export function lv9Seed(v) { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 && n <= LV9_SEED_MAX ? n : null; }

// ---------- โหมดโซล่าเซลล์: บ้าน 4 วงจร (ไฟ เต้ารับ แอร์ อินเวอร์เตอร์) ----------
// wired = false: วางอุปกรณ์และเบรกเกอร์ในตู้ไว้ ยังไม่เดินสายเลย (ให้นักศึกษาเดินเอง)
// wired = true : เฉลย ต่อสายครบทุกเส้น
export function buildSolarHouse(store, { wired = false } = {}) {
  store.doc.sun = SUN_DEFAULT;
  const slots = 6;
  const { b, cu, W } = buildBase(store, { slots, mainProps: { rating: 50 }, wired });
  const c1 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 10, curve: 'B', circuit: 'แสงสว่าง' }, { label: 'C1' }); b.seat(c1, cu, 2);
  const c2 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 16, curve: 'C', circuit: 'เต้ารับ' }, { label: 'C2' }); b.seat(c2, cu, 3);
  const c3 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 16, curve: 'C', circuit: 'แอร์' }, { label: 'C3' }); b.seat(c3, cu, 4);
  const c4 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 20, curve: 'C', circuit: 'โซล่าเซลล์' }, { label: 'C4' }); b.seat(c4, cu, 5);
  const bottom = cu.y + cuHeight(slots), y0 = bottom + 260;
  const s1 = b.add('switch1', cu.x + 80, y0, {}, { label: 'S1', state: { on: true } });
  const h1 = b.add('lamp', cu.x + 80, y0 + 240, { watt: 18 }, { label: 'H1' });
  const p1 = b.add('socket', cu.x + 340, y0 + 160, { plugW: 1000 }, { label: 'P1' });
  const ac = b.add('load', cu.x + 620, y0 + 160, { kind: 'air', W: 1200, PF: 0.9 }, { label: 'AC1' });
  const inv = b.add('inverter', cu.x + 920, y0 + 160, { kw: 3 }, { label: 'INV1' });
  // แผงโซล่าเซลล์ วางสูงไว้ด้านขวาเหมือนอยู่บนหลังคา (ไม่ต่อสายไว้ให้ นักศึกษาเดินสาย + − เข้าอินเวอร์เตอร์เอง)
  const pv = b.add('pv_panel', inv.x + 300, cu.y + 40, {}, { label: 'PV1' });
  if (!wired) return;
  const pvP = b.T(pv, 'P'), pvM = b.T(pv, 'M'), iP = b.T(inv, 'PVP'), iM = b.T(inv, 'PVN');
  b.wire(pv, 'P', inv, 'PVP', { type: 'DCP', size: 4, length: 10 }, [[pvP.x, iP.y]]);
  b.wire(pv, 'M', inv, 'PVN', { type: 'DCN', size: 4, length: 10 }, [[pvM.x, iM.y]]);
  const lane = (i) => bottom + 50 + i * 60;
  const nRoute = (nt, i, to, tt, props) => {
    const nP = b.T(cu, nt), z = b.T(to, tt), x = cu.x - 20 - i * 12, y = lane(i) + 20;
    return b.wire(cu, nt, to, tt, { type: 'N', ...props }, [[x, nP.y], [x, y], [z.x, y]]);
  };
  const gRoute = (gt, i, to, tt, props) => {
    const gP = b.T(cu, gt), z = b.T(to, tt), x = cu.x + W + 40 + i * 12, yTop = cu.y - 20 - i * 12, y = lane(i) + 40;
    return b.wire(cu, gt, to, tt, { type: 'G', ...props }, [[gP.x, yTop], [x, yTop], [x, y], [z.x, y]]);
  };
  const L15 = { size: 1.5, length: 15 }, L25 = { size: 2.5, length: 15 };
  laneWire(b, c1, 'L_out', s1, 'L_in', lane(0), { type: 'L', ...L15 });
  b.wire(s1, 'L_out', h1, 'L', { type: 'SWG', size: 1.5, length: 3 });
  nRoute('N3', 0, h1, 'N', L15);
  laneWire(b, c2, 'L_out', p1, 'L', lane(1), { type: 'L', ...L25 });
  nRoute('N4', 1, p1, 'N', L25);
  gRoute('G2', 1, p1, 'G', L25);
  laneWire(b, c3, 'L_out', ac, 'L', lane(2), { type: 'L', ...L25 });
  nRoute('N5', 2, ac, 'N', L25);
  gRoute('G3', 2, ac, 'G', L25);
  laneWire(b, c4, 'L_out', inv, 'L', lane(3), { type: 'L', ...L25 });
  nRoute('N6', 3, inv, 'N', L25);
  gRoute('G4', 3, inv, 'G', L25);
}

function buildFaultHouse(store, seedIn, o = {}) {
  const level = o.tutorial ? 1 : lv9Level(o.level);
  const seed = o.tutorial ? 1 : lv9Seed(seedIn) || 1 + Math.floor(Math.random() * LV9_SEED_MAX);
  const rnd = rng32(seed), pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // เลือกชนิดจุดเสีย (ไม่ซ้ำวงจร) ก่อนสร้าง เพราะ "สวิตช์ตัดสาย N" ต้องเดินสายต่างจากแบบปกติ
  // แบบเดิม (level = null): สุ่ม 2–3 จุด ลำดับการสุ่มต้องเหมือนเดิมทุกตัว เพื่อให้เลขโจทย์เก่าได้จุดเสียเดิม
  const want = level === null ? (rnd() < 0.5 ? 2 : 3) : level;
  const OPTS = {
    loose: ['sock'], cut: ['light', 'sock', 'heat', 'air'], swapLN: ['sock'], swOnN: ['light'],
    earthOff: ['sock', 'heat', 'air'], insul: ['light', 'sock', 'heat', 'air'],
  };
  const SEEN = ['loose', 'cut', 'swapLN', 'swOnN']; // มีอาการให้เห็นตอนใช้งาน
  const types = level === 1 ? ['loose', 'cut', 'swOnN'] : LV9_TYPES;
  let plan = [];
  for (let tries = 0; tries < 30; tries++) {
    plan = []; const used = new Set();
    for (const t of shuffle(types)) {
      if (plan.length >= want) break;
      const free = OPTS[t].filter((g) => !used.has(g));
      if (!free.length) continue;
      const g = pick(free); used.add(g); plan.push({ type: t, tag: g });
    }
    // ระดับใหม่: ต้องมีอย่างน้อย 1 จุดที่มีอาการในใบแจ้งซ่อม (แบบเดิมไม่บังคับ)
    if (level === null || plan.some((f) => SEEN.includes(f.type))) break;
  }
  if (o.tutorial) plan = [{ type: 'cut', tag: 'sock' }]; // โหมดสอน: สาย L จาก JB1 ไป P1 ขาด
  const swOnN = plan.some((f) => f.type === 'swOnN');

  const slots = 6;
  const { b, cu, W } = buildBase(store, { slots, mainProps: { rating: 50 } });
  const c1 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 10, curve: 'B', circuit: 'แสงสว่าง' }, { label: 'C1' }); b.seat(c1, cu, 2);
  const c2 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 16, curve: 'C', circuit: 'เต้ารับ' }, { label: 'C2' }); b.seat(c2, cu, 3);
  const c3 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 25, curve: 'C', circuit: 'น้ำอุ่น' }, { label: 'C3' }); b.seat(c3, cu, 4);
  const c4 = b.add('mcb', 0, 1200, { mount: 'bus', rating: 16, curve: 'C', circuit: 'แอร์' }, { label: 'C4' }); b.seat(c4, cu, 5);
  const bottom = cu.y + cuHeight(slots), y0 = bottom + 260;
  const s1 = b.add('switch1', cu.x + 80, y0, {}, { label: 'S1', state: { on: true } });
  const h1 = b.add('lamp', cu.x + 80, y0 + 240, { watt: 18 }, { label: 'H1' });
  const jb = b.add('jbox', cu.x + 420, y0, {}, { label: 'JB1' });
  const p1 = b.add('socket', cu.x + 300, y0 + 300, { plugW: 1000 }, { label: 'P1' });
  const p2 = b.add('socket', cu.x + 560, y0 + 300, { plugW: 1000 }, { label: 'P2' });
  const wh = b.add('load', cu.x + 820, y0 + 260, { kind: 'heater', W: 4500, PF: 1 }, { label: 'WH1' });
  const ac = b.add('load', cu.x + 1080, y0 + 260, { kind: 'air', W: 1200, PF: 0.9 }, { label: 'AC1' });
  const lane = (i) => bottom + 50 + i * 60;
  const nRoute = (nt, i, to, tt, props) => { // สาย N จากบาร์ N อ้อมซ้ายตู้ลงช่องทางเดินสาย
    const nP = b.T(cu, nt), z = b.T(to, tt), x = cu.x - 20 - i * 12, y = lane(i) + 20;
    return b.wire(cu, nt, to, tt, { type: 'N', ...props }, [[x, nP.y], [x, y], [z.x, y]]);
  };
  const gRoute = (gt, i, to, tt, props) => { // สายดินจากบาร์ G อ้อมขวาตู้
    const gP = b.T(cu, gt), z = b.T(to, tt), x = cu.x + W + 40 + i * 12, yTop = cu.y - 20 - i * 12, y = lane(i) + 40;
    return b.wire(cu, gt, to, tt, { type: 'G', ...props }, [[gP.x, yTop], [x, yTop], [x, y], [z.x, y]]);
  };
  const L15 = { size: 1.5, length: 15 }, L25 = { size: 2.5, length: 15 }, L4 = { size: 4, length: 12 }, br = { size: 2.5, length: 8 };
  // วงจร 1 แสงสว่าง
  let wLight, wS1H1, wNH1, lightWires;
  if (swOnN) {
    wLight = laneWire(b, c1, 'L_out', h1, 'L', lane(0), { type: 'L', ...L15 });
    const hn = b.T(h1, 'N'), si = b.T(s1, 'L_in');
    wS1H1 = b.wire(h1, 'N', s1, 'L_in', { type: 'SWG', size: 1.5, length: 3 }, [[hn.x, hn.y - 30], [si.x + 40, hn.y - 30], [si.x + 40, si.y - 20], [si.x, si.y - 20]]);
    const so = b.T(s1, 'L_out');
    wNH1 = b.wire(cu, 'N3', s1, 'L_out', { type: 'N', ...L15 }, [[cu.x - 20, b.T(cu, 'N3').y], [cu.x - 20, lane(0) + 20], [so.x - 40, lane(0) + 20], [so.x - 40, so.y + 20], [so.x, so.y + 20]]);
    lightWires = [wLight, wS1H1, wNH1];
  } else {
    wLight = laneWire(b, c1, 'L_out', s1, 'L_in', lane(0), { type: 'L', ...L15 });
    wS1H1 = b.wire(s1, 'L_out', h1, 'L', { type: 'SWG', size: 1.5, length: 3 });
    wNH1 = nRoute('N3', 0, h1, 'N', L15);
  }
  // วงจร 2 เต้ารับผ่านกล่องพักสาย
  const wJbL = laneWire(b, c2, 'L_out', jb, 'L1', lane(1), { type: 'L', ...L25 });
  nRoute('N4', 1, jb, 'N1', L25);
  gRoute('G2', 1, jb, 'G1', L25);
  const sock = {};
  for (const [p, i, dy] of [[p1, 2, 70], [p2, 3, 150]]) {
    const ly = y0 + dy;
    sock[p.label] = {
      L: laneWire(b, jb, 'L' + i, p, 'L', ly, { type: 'L', ...br }),
      N: laneWire(b, jb, 'N' + i, p, 'N', ly + 20, { type: 'N', ...br }),
      G: laneWire(b, jb, 'G' + i, p, 'G', ly + 40, { type: 'G', ...br }),
    };
  }
  // วงจร 3 น้ำอุ่น และ 4 แอร์
  const wWhL = laneWire(b, c3, 'L_out', wh, 'L', lane(2), { type: 'L', ...L4 });
  const wWhN = nRoute('N5', 2, wh, 'N', L4);
  const wWhG = gRoute('G3', 2, wh, 'G', L4);
  const wAcL = laneWire(b, c4, 'L_out', ac, 'L', lane(3), { type: 'L', ...L25 });
  const wAcN = nRoute('N6', 3, ac, 'N', L25);
  const wAcG = gRoute('G4', 3, ac, 'G', L25);

  // ใส่จุดเสียตามแผน
  const faults = [];
  const add = (f) => faults.push({ id: 'F' + (faults.length + 1), ...f });
  for (const { type, tag } of plan) {
    if (type === 'loose') {
      const term = pick(['L2', 'L3', 'N2', 'N3']), lvl0 = pick(['heavy', 'open']);
      const lvl = level === 1 ? 'open' : lvl0; // ระดับง่าย: ขั้วหลุด (เห็นอาการทันที) · แบบอื่นเหมือนเดิม
      jb.props.loose = term; jb.props.looseLevel = lvl;
      const sp = term.endsWith('2') ? 'P1' : 'P2';
      add({ type, text: `จุดต่อขั้ว ${term} ในกล่องพักสาย JB1 ${lvl === 'open' ? 'หลุด' : 'หลวมมาก'}`,
        symptom: lvl === 'open' ? `เต้ารับ ${sp} ใช้ไม่ได้ เสียบเครื่องแล้วไม่ทำงาน` : `ใช้เครื่องที่เสียบเต้ารับ ${sp} ไปสักพัก แล้วกล่องพักสายร้อนและมีกลิ่นไหม้`, accept: { comps: [jb.id], wires: [] }, fix: { props: [{ c: jb.id, k: 'loose', v: 'none' }] } });
    } else if (type === 'cut') {
      const opt = {
        light: [[wS1H1, `สายจาก ${swOnN ? 'H1 ไป S1' : 'S1 ไป H1'}`, 'ไฟ H1 ไม่ติด (เปิดสวิตช์ S1 แล้ว และเปลี่ยนหลอดใหม่แล้วก็ยังไม่ติด)'], [wNH1, 'สาย N ของวงจรแสงสว่าง', 'ไฟ H1 ไม่ติด (เปิดสวิตช์ S1 แล้ว และเปลี่ยนหลอดใหม่แล้วก็ยังไม่ติด)']],
        sock: [[sock.P1.L, 'สาย L จาก JB1 ไป P1', 'เต้ารับ P1 ใช้ไม่ได้ เสียบเครื่องแล้วไม่ทำงาน'], [sock.P2.N, 'สาย N จาก JB1 ไป P2', 'เต้ารับ P2 ใช้ไม่ได้ เสียบเครื่องแล้วไม่ทำงาน']],
        heat: [[wWhL, 'สาย L จาก C3 ไป WH1', 'เครื่องทำน้ำอุ่น WH1 ไม่ทำงาน'], [wWhN, 'สาย N ของ WH1', 'เครื่องทำน้ำอุ่น WH1 ไม่ทำงาน']],
        air: [[wAcL, 'สาย L จาก C4 ไป AC1', 'แอร์ AC1 ไม่ทำงาน'], [wAcN, 'สาย N ของ AC1', 'แอร์ AC1 ไม่ทำงาน']],
      }[tag];
      const [w, nm, sym] = o.tutorial ? opt[0] : pick(opt);
      w.props.cut = true;
      add({ type, text: `${nm} ขาดข้างใน`, symptom: sym, accept: { comps: [], wires: [w.id] }, fix: { props: [{ w: w.id, k: 'cut', v: null }] } });
    } else if (type === 'swapLN') {
      const p = pick([p1, p2]), s = sock[p.label];
      s.L.to.t = 'N'; s.N.to.t = 'L';
      add({ type, text: `สาย L กับ N สลับกันที่เต้ารับ ${p.label}`, symptom: `เต้ารับ ${p.label} เสียบเครื่องแล้วใช้ได้ แต่ช่างที่มาดูก่อนหน้าบอกว่าเต้ารับนี้ต่อสายผิดขั้ว ขอให้ตรวจและแก้`, accept: { comps: [p.id], wires: [s.L.id, s.N.id] }, fix: { swap: { comp: p.id, L: s.L.id, N: s.N.id } } });
    } else if (type === 'swOnN') {
      add({ type, text: 'สวิตช์ S1 ตัดสาย N แทนสาย L (หลอด H1 ยังมีไฟค้างตอนปิดสวิตช์)', symptom: 'ไฟ H1 เปิด-ปิดได้ปกติ แต่ปิดสวิตช์ S1 แล้วขึ้นไปเปลี่ยนหลอด H1 ยังโดนไฟดูด', accept: { comps: [s1.id], wires: lightWires.map((w) => w.id) },
        fix: { rewire: { remove: lightWires.map((w) => w.id), add: [
          { from: { c: c1.id, t: 'L_out' }, to: { c: s1.id, t: 'L_in' }, props: { type: 'L', ...L15 } },
          { from: { c: s1.id, t: 'L_out' }, to: { c: h1.id, t: 'L' }, props: { type: 'SWG', size: 1.5, length: 3 } },
          { from: { c: cu.id, t: 'N3' }, to: { c: h1.id, t: 'N' }, props: { type: 'N', ...L15 } },
        ] } } });
    } else if (type === 'earthOff') {
      const [w, dev] = { sock: [sock.P2.G, p2], heat: [wWhG, wh], air: [wAcG, ac] }[tag];
      w.props.cut = true;
      add({ type, text: `สายดินของ ${dev.label} ขาด (โครงเครื่อง/ขา G ไม่ต่อถึงบาร์ G)`, accept: { comps: [dev.id], wires: [w.id] }, fix: { props: [{ w: w.id, k: 'cut', v: null }] } });
    } else if (type === 'insul') {
      const [w, nm] = { light: [wLight, 'สาย L จาก C1'], sock: [wJbL, 'สาย L จาก C2 ไป JB1'], heat: [wWhL, 'สาย L จาก C3 ไป WH1'], air: [wAcL, 'สาย L จาก C4 ไป AC1'] }[tag];
      w.props.insul = 0.05;
      add({ type, text: `${nm} ฉนวนเสื่อมมาก (0.05 MΩ)`, accept: { comps: [], wires: [w.id] }, fix: { props: [{ w: w.id, k: 'insul', v: null }] } });
    }
    const last = faults[faults.length - 1];
    if (last && !last.circuit) last.circuit = tag; // วงจรที่จุดเสียอยู่ (ใช้ทำคำใบ้)
  }
  store.doc.lv9 = { seed, faults, found: [], wrong: 0, hints: 0, hinted: [] };
  if (level !== null) store.doc.lv9.level = level;
  if (o.tutorial) { store.doc.lv9.tutorial = true; store.doc.lv9.tutStep = 0; }
}

// โจทย์ด่าน 9 ที่สร้างก่อนมีใบแจ้งซ่อม: สร้างโจทย์เลขเดิมใหม่ แล้วคัดอาการและวงจรมาใส่ (เลขเดิม = จุดเสียเดิม) · คืน true ถ้าเติมได้
export function lv9Upgrade(doc, StoreCls) {
  const L = doc?.lv9;
  if (!L || !Array.isArray(L.faults) || L.faults.every((f) => f.circuit)) return false;
  const s = new StoreCls(emptyDoc()); buildFaultHouse(s, L.seed, { level: L.level ?? null, tutorial: !!L.tutorial });
  const fresh = s.doc.lv9.faults;
  if (fresh.length !== L.faults.length || fresh.some((f, i) => f.type !== L.faults[i].type || f.text !== L.faults[i].text)) return false;
  L.faults.forEach((f, i) => { f.circuit = fresh[i].circuit; if (fresh[i].symptom) f.symptom = fresh[i].symptom; });
  L.hints ??= 0; L.hinted ??= [];
  return true;
}

// ขอคำใบ้: จุดเสียที่ยังไม่เจอและยังไม่เคยใบ้ (ผู้เรียก นับ hints และเก็บ hinted เอง) · null = ไม่มีคำใบ้ใหม่
export function lv9NextHint(doc) {
  const L = doc.lv9; if (!L) return null;
  const hinted = L.hinted || [];
  return L.faults.find((f) => !L.found.includes(f.id) && !hinted.includes(f.id) && f.circuit) || null;
}

// ชี้จุดเสีย: target = { wire } หรือ { comp } → คืนจุดเสียที่ตรง (ยังไม่เจอ) หรือ null
export function lv9Point(doc, target) {
  const L = doc.lv9; if (!L) return null;
  return L.faults.find((f) => !L.found.includes(f.id) && (target.wire ? f.accept.wires.includes(target.wire) : f.accept.comps.includes(target.comp))) || null;
}
export function lv9AlreadyFound(doc, target) {
  const L = doc.lv9; if (!L) return null;
  return L.faults.find((f) => L.found.includes(f.id) && (target.wire ? f.accept.wires.includes(target.wire) : f.accept.comps.includes(target.comp))) || null;
}
// ซ่อมจุดเสียที่ชี้ถูก (ผู้เรียก record() ก่อน) · ซ่อมเฉพาะส่วนที่ยังเสียอยู่ ถ้าผู้เรียนแก้ไปแล้วจะไม่ย้อนกลับ
export function lv9Fix(store, f) {
  const d = store.doc;
  for (const p of f.fix.props || []) {
    const o = p.c ? d.comps.find((c) => c.id === p.c) : d.wires.find((w) => w.id === p.w);
    if (!o) continue;
    if (p.v === null) delete o.props[p.k]; else o.props[p.k] = p.v;
  }
  const sw = f.fix.swap;
  if (sw) {
    const wl = d.wires.find((w) => w.id === sw.L), wn = d.wires.find((w) => w.id === sw.N);
    const endAt = (w, t) => w && ((w.to.c === sw.comp && w.to.t === t) ? 'to' : (w.from.c === sw.comp && w.from.t === t) ? 'from' : null);
    const el = endAt(wl, 'N'), en = endAt(wn, 'L');
    if (el && en) { wl[el].t = 'L'; wn[en].t = 'N'; }
  }
  const rw = f.fix.rewire;
  if (rw) {
    d.wires = d.wires.filter((w) => !rw.remove.includes(w.id));
    for (const a of rw.add) {
      if (!d.comps.some((c) => c.id === a.from.c) || !d.comps.some((c) => c.id === a.to.c)) continue;
      store.addWire(a.from, a.to, [], { ...a.props });
    }
  }
  d.lv9.found.push(f.id);
}

// ---------- ตรวจคำตอบ ----------
const clone = (doc) => JSON.parse(JSON.stringify({ comps: doc.comps, wires: doc.wires, clock: doc.clock }));
function variant(doc, patch) { // patch: { compId: { state, props } }
  const d = clone(doc);
  for (const [id, p] of Object.entries(patch)) {
    const c = d.comps.find((x) => x.id === id); if (!c) continue;
    if (p.state) c.state = { ...c.state, ...p.state };
    if (p.props) c.props = { ...c.props, ...p.props };
  }
  return d;
}
const byLabel = (doc, label) => doc.comps.find((c) => c.label === label);
const ofType = (doc, ...types) => doc.comps.filter((c) => types.includes(c.type));
const protOn = (doc) => Object.fromEntries(doc.comps.filter((c) => DEFS[c.type].protect).map((c) => [c.id, { state: { on: true, tripped: null } }]));
const noFaults = (doc) => Object.fromEntries(doc.comps.filter((c) => DEFS[c.type].faults).map((c) => [c.id, { state: { fault: null } }]));
const meterOK = (doc) => Object.fromEntries(ofType(doc, 'meter').map((c) => [c.id, { state: { blown: false } }]));
function merge(...ps) {
  const o = {};
  for (const p of ps) for (const [k, v] of Object.entries(p)) o[k] = { state: { ...(o[k]?.state || {}), ...(v.state || {}) }, props: { ...(o[k]?.props || {}), ...(v.props || {}) } };
  return o;
}
// จำลองในสภาพเบรกเกอร์สับขึ้นทุกตัว ไม่มีความผิดปกติจำลอง แล้วใส่การทดลอง (patch)
const runOK = (doc, patch = {}, opts = {}) => { const d = variant(doc, merge(protOn(doc), noFaults(doc), meterOK(doc), patch)); if (opts.clock !== undefined) d.clock = opts.clock; return { d, r: solve(d, opts) }; };
const touchV = (r, c, t) => { const v = probeVoltage(r, key(c.id, t), TRUE_EARTH); return v === null ? 0 : v; };
const item = (text, ok, hint = '') => ({ text, ok: !!ok, hint: ok ? '' : hint });

// อุปกรณ์ป้องกันที่จ่ายไฟให้โหลดตัวนี้โดยตรง
function feederOf(doc, loadId) {
  const cm = circuitsOf(doc);
  return Object.keys(cm).filter((id) => cm[id].loads.includes(loadId)).map((id) => doc.comps.find((c) => c.id === id));
}

export function checkMode(doc, id) {
  const C = CHECKS[id];
  if (!C) return [];
  try { return C(doc); } catch (e) { return [item('ตรวจไม่ได้: ' + e.message, false)]; }
}

const CHECKS = {
  lv1(doc) {
    const mb = ofType(doc, 'main_breaker', 'rcd_main')[0], cu = ofType(doc, 'consumer_unit')[0];
    const m = ofType(doc, 'meter')[0], rod = ofType(doc, 'earth_rod')[0];
    if (!mb || !cu || !m || !rod) return [item('ต้องมีมิเตอร์ ตู้ เมนเบรกเกอร์ และหลักดินบนกระดาน', false)];
    const { r } = runOK(doc);
    const off = runOK(doc, { [mb.id]: { state: { on: false } } }).r;
    const feeders = doc.wires.filter((w) => [w.from.c, w.to.c].includes(m.id));
    const minIz = feeders.length ? Math.min(...feeders.map((w) => r.wires[w.id]?.Iz ?? 0)) : 0;
    return [
      item('มิเตอร์จ่ายไฟเข้าเมนเบรกเกอร์ทั้ง L และ N', r.terminals[key(mb.id, 'L_in')] === 'L' && isConnected(doc, key(m.id, 'N_out'), key(mb.id, 'N_in')), 'ตรวจสาย L และ N จากมิเตอร์เข้าขั้วบนของเมน'),
      item('บาร์ N ได้ไฟผ่านเมน (สับเมนลงแล้วบาร์ N ถูกตัด)', r.terminals[key(cu.id, 'N1')] === 'N' && off.terminals[key(cu.id, 'N1')] !== 'N', 'เดินสาย N จากขั้ว N ออกของเมนเข้าบาร์ N'),
      item('จุดต่อ N-G 1 จุด อยู่ก่อน RCD (TN-C-S)', r.notes.some((n) => n.includes('N-G')), 'ต่อสายจากขั้ว N เข้าของเมนไปบาร์ G เพียง 1 จุด'),
      item('บาร์ G ต่อลงหลักดิน', isConnected(doc, key(cu.id, 'G1'), key(rod.id, 'E')), 'เดินสาย G จากบาร์ G ไปหลักดิน'),
      item(`สายเมนรับกระแสได้ไม่น้อยกว่าพิกัดเมน ${mb.props.rating} A (Iz ≥ In)`, feeders.length >= 2 && minIz >= Number(mb.props.rating), 'สาย 10 mm² (Iz ≈ 50 A) ใช้กับเมน 40 A ได้'),
      item('ไม่มีลัดวงจรหรือเบรกเกอร์ทริป และเมนมีไฟ', !r.events.length && r.terminals[key(mb.id, 'L_in')] === 'L'),
    ];
  },
  lv2(doc) {
    const s1 = byLabel(doc, 'S1'), h1 = byLabel(doc, 'H1'), sa = byLabel(doc, 'S2A'), sb = byLabel(doc, 'S2B'), h2 = byLabel(doc, 'H2');
    const cb = ofType(doc, 'mcb')[0];
    if (!s1 || !h1 || !sa || !sb || !h2 || !cb) return [item('ต้องมี S1, H1, S2A, S2B, H2 และ MCB บนกระดาน (อย่าเปลี่ยนชื่อ)', false)];
    const st = (on1, pa, pb) => ({ [s1.id]: { state: { on: on1 } }, [sa.id]: { state: { pos: pa } }, [sb.id]: { state: { pos: pb } } });
    const R = (on1, pa, pb) => runOK(doc, st(on1, pa, pb)).r;
    const a = R(true, 1, 1), b = R(false, 1, 1);
    const combos = { 11: a, 21: R(true, 2, 1), 12: R(true, 1, 2), 22: R(true, 2, 2) };
    const on = (x) => combos[x].comps[h2.id].on;
    const offKey = Object.keys(combos).find((x) => !on(x));
    const r2off = offKey ? combos[offKey] : null;
    const cbOff = runOK(doc, merge(st(true, 1, 1), { [cb.id]: { state: { on: false } } })).r;
    const anyEvent = [b, ...Object.values(combos)].some((x) => x.events.length);
    return [
      item('สวิตช์ S1 เปิด-ปิดหลอด H1 ได้', a.comps[h1.id].on && !b.comps[h1.id].on, 'S1 ต้องต่ออนุกรมกับหลอด H1'),
      item('สวิตช์บันได S2A / S2B เปิด-ปิดหลอด H2 ได้จากทั้ง 2 จุด', on(11) !== on(21) && on(11) !== on(12) && on(11) === on(22), 'COM ตัวหนึ่งรับไฟ L, COM อีกตัวไปหลอด, T1–T1 และ T2–T2 ต่อถึงกัน (Traveler)'),
      item('สวิตช์ตัดสาย L: ปิดสวิตช์แล้วขั้วหลอดไม่มีไฟค้าง', a.comps[h1.id].on && touchV(b, h1, 'L') < 50 && touchV(b, h1, 'N') < 50 && (!r2off || (touchV(r2off, h2, 'L') < 50 && touchV(r2off, h2, 'N') < 50)), 'ให้สวิตช์อยู่บนสาย L (สายจาก MCB) ไม่ใช่สาย N'),
      item('หลอดรับไฟผ่านลูกย่อย MCB (สับ MCB ลงแล้วหลอดดับ)', !cbOff.comps[h1.id].on && !cbOff.comps[h2.id].on && a.comps[h1.id].on),
      item('วงจรแสงสว่างผ่าน Ib ≤ In ≤ Iz', a.comps[cb.id]?.check?.ok === true, 'สาย 1.5 mm² (Iz ≈ 15 A) ใช้กับ MCB 10 A ได้'),
      item('ไม่มีลัดวงจรไม่ว่าจะโยกสวิตช์อย่างไร', a.comps[h1.id].on && !anyEvent),
    ];
  },
  lv3(doc) {
    const ps = ofType(doc, 'socket'), rb = ofType(doc, 'rcbo')[0];
    const cu = ofType(doc, 'consumer_unit')[0];
    if (!ps.length || !rb || !cu) return [item('ต้องมีเต้ารับ RCBO และตู้บนกระดาน', false)];
    const { r } = runOK(doc);
    const rOff = runOK(doc, { [rb.id]: { state: { on: false } } }).r;
    const powered = ps.every((p) => (probeVoltage(r, key(p.id, 'L'), key(p.id, 'N')) || 0) > 200 && (probeVoltage(rOff, key(p.id, 'L'), key(p.id, 'N')) || 0) < 1);
    const earthed = ps.every((p) => isConnected(doc, key(p.id, 'G'), key(cu.id, 'G1')));
    const leakTrip = ps.every((p) => runOK(doc, { [p.id]: { state: { fault: 'leak' } } }).r.events.some((e) => e.cause === 'leak'));
    const noNuisance = ps.every((p) => !runOK(doc, { [p.id]: { props: { plugW: 1500 } } }).r.events.length);
    const shortTrip = ps.every((p) => runOK(doc, { [p.id]: { state: { fault: 'shortLN' } } }).r.events.some((e) => e.id === rb.id && e.cause === 'short'));
    return [
      item('เต้ารับทุกตัวมีไฟ 220 V และรับไฟผ่าน RCBO', powered, 'ต่อ L และ N ของเต้ารับจากขั้วล่างของ RCBO'),
      item('ขา G ของเต้ารับทุกตัวต่อลงบาร์ G', earthed, 'เดินสายเขียว-เหลืองจากบาร์ G ไปขา G'),
      item('ทดสอบไฟรั่ว 35 mA ที่เต้ารับทุกตัว → RCBO ตัด', leakTrip, 'ไฟรั่วต้องมีทางลงดินผ่านสาย G'),
      item('เสียบเครื่อง 1500 W แล้ว RCBO ไม่ตัดเอง (N กลับผ่าน RCBO)', powered && noNuisance, 'สาย N ของเต้ารับต้องต่อจาก N ออกของ RCBO ไม่ใช่จากบาร์ N ตรง'),
      item('ลัดวงจรที่เต้ารับ → RCBO ตัดทันที', shortTrip),
      item('วงจรเต้ารับผ่าน Ib ≤ In ≤ Iz', r.comps[rb.id]?.check?.ok === true, 'สาย 2.5 mm² (Iz ≈ 21 A) ใช้กับ RCBO 16 A ได้'),
    ];
  },
  lv4(doc) {
    const wh = ofType(doc, 'load').find((c) => c.props.kind === 'heater'), ac = ofType(doc, 'load').find((c) => c.props.kind === 'air');
    if (!wh || !ac) return [item('ต้องมีเครื่องทำน้ำอุ่นและแอร์บนกระดาน', false)];
    const { r } = runOK(doc);
    const fw = feederOf(doc, wh.id), fa = feederOf(doc, ac.id);
    const ocOf = (fs) => fs.filter((f) => DEFS[f.type].protect({ ...f, state: f.state }).oc);
    // ตรวจ Ib จาก "พิกัดเครื่อง" (W ÷ (220 × PF)) ไม่ใช่กระแสที่ไหลจริงขณะแรงดันตก
    // เพื่อไม่ให้สายยาว (แรงดันตกมาก กระแสจริงลดลง) ทำให้เบรกเกอร์เล็กเกินไปผ่านได้
    const ratedIb = (c) => Number(c.props.W || 0) / (V_NOMINAL * (Number(c.props.PF) || 1));
    const designIb = (f) => [wh, ac].filter((x) => (x === wh ? fw : fa).includes(f)).reduce((a, x) => a + ratedIb(x), 0);
    const okCheck = (fs) => ocOf(fs).length > 0 && ocOf(fs).every((f) => {
      const ch = r.comps[f.id]?.check;
      return ch?.ok === true && designIb(f) <= ch.In && ch.In <= ch.Iz;
    });
    const hintOf = (load, fs, base) => {
      const f = ocOf(fs).find((x) => r.comps[x.id]?.check?.ok === true && designIb(x) > r.comps[x.id].check.In);
      return f ? `Ib ตามพิกัดเครื่อง ${load.props.W} W ≈ ${designIb(f).toFixed(1)} A มากกว่า In ${r.comps[f.id].check.In} A ของ ${f.label} · ตอนจ่ายไฟกระแสจริงอาจต่ำกว่านี้เพราะแรงดันตก แต่การออกแบบต้องคิดจากพิกัดเครื่อง` : base;
    };
    const leak = runOK(doc, { [wh.id]: { state: { fault: 'leak' } } }).r;
    const cu = ofType(doc, 'consumer_unit')[0];
    const grounded = !!cu && [wh, ac].every((x) => isConnected(doc, key(x.id, 'G'), key(cu.id, 'G1')));
    return [
      item('น้ำอุ่นและแอร์ทำงานพร้อมกันได้ ไม่มีเบรกเกอร์ทริปหรือใช้งานเกินพิกัด', r.comps[wh.id].on && r.comps[ac.id].on && !r.events.length && !(r.overloads || []).length),
      item('น้ำอุ่นและแอร์แยกคนละวงจร', fw.length > 0 && fa.length > 0 && !fw.some((f) => fa.includes(f)), 'ต่อแต่ละเครื่องกับเบรกเกอร์ของตัวเอง'),
      item('วงจรน้ำอุ่นผ่าน Ib ≤ In ≤ Iz (Ib คิดจากพิกัดเครื่อง)', okCheck(fw), hintOf(wh, fw, 'น้ำอุ่น 4500 W ≈ 20.5 A → เบรกเกอร์ 25 A กับสาย 4 mm² หรือ 32 A กับสาย 6 mm²')),
      item('วงจรแอร์ผ่าน Ib ≤ In ≤ Iz (Ib คิดจากพิกัดเครื่อง)', okCheck(fa), hintOf(ac, fa, 'แอร์ 1200 W ≈ 6 A → เบรกเกอร์ 10–16 A กับสาย 2.5 mm²')),
      item('แรงดันตกที่น้ำอุ่นและแอร์ไม่เกิน 5%', r.comps[wh.id].on && r.comps[ac.id].on && r.comps[wh.id].vdrop <= 5 && r.comps[ac.id].vdrop <= 5, 'ถ้าสายยาว ให้เพิ่มขนาดสาย'),
      item('น้ำอุ่นมีเครื่องตัดไฟรั่ว ≤ 30 mA (ทดสอบรั่วแล้วตัด)', leak.events.some((e) => e.cause === 'leak'), 'ใช้ RCBO 30 mA กับวงจรน้ำอุ่น และต่อสายดินที่เครื่อง'),
      item('เครื่องทั้งสองต่อสายดิน', grounded),
    ];
  },
  lv5(doc) {
    const sw = ofType(doc, 'switch1');
    const allOn = Object.fromEntries(sw.map((s) => [s.id, { state: { on: true } }]));
    const { r } = runOK(doc);
    const nr = { noRcd: true }; // ข้อ 2–5 และ 7 ตรวจแม้เมนกันดูดยังตัดเองอยู่
    const rn = runOK(doc, {}, nr).r;
    const rAll = runOK(doc, allOn, nr).r;
    const lightsOff = runOK(doc, Object.fromEntries(sw.map((s) => [s.id, { state: { on: false } }])), nr).r;
    const ocs = doc.comps.filter((c) => DEFS[c.type].protect?.({ ...c, state: c.state })?.oc && rn.comps[c.id]?.check);
    const heaters = ofType(doc, 'load').filter((c) => c.props.kind === 'heater');
    const leakOK = heaters.every((h) => runOK(doc, merge(allOn, { [h.id]: { state: { fault: 'leak' } } })).r.events.some((e) => e.cause === 'leak'));
    const lamps = ofType(doc, 'lamp');
    const loads = doc.comps.filter((c) => ['lamp', 'load'].includes(c.type) || (c.type === 'socket' && Number(c.props.plugW) > 0));
    return [
      item('เมนกันดูดไม่ตัดเองเมื่อใช้ไฟ (จุดต่อ N-G 1 จุด ก่อน RCD)', !r.events.length && r.notes.some((n) => n.includes('N-G')), 'มองหาสาย N-G ที่เกินมา'),
      item('ทุกวงจรผ่าน Ib ≤ In ≤ Iz', ocs.length > 0 && ocs.every((c) => rn.comps[c.id].check.ok), 'ดูเบรกเกอร์ที่ใหญ่เกินสาย'),
      item('ไม่มีสายร้อนเกินพิกัด และไม่มีเบรกเกอร์ใช้งานเกินพิกัด', rn.hasSource && !rn.events.length && !Object.values(rn.wires).some((w) => w.heat === 'hot') && !(rn.overloads || []).length, 'ใช้แคลมป์มิเตอร์วัดกระแสเทียบพิกัดเบรกเกอร์'),
      item('สวิตช์ทุกตัวตัดสาย L (ปิดสวิตช์แล้วหลอดไม่มีไฟค้าง)', lamps.length > 0 && lamps.every((h) => rAll.comps[h.id]?.on) && lamps.every((h) => touchV(lightsOff, h, 'L') < 50 && touchV(lightsOff, h, 'N') < 50), 'ปิดสวิตช์แล้วใช้โวลต์มิเตอร์วัดขั้วหลอดเทียบหลักดิน'),
      item('เต้ารับและเครื่องใช้ทุกตัวต่อสายดิน', !rn.warnings.some((w) => w.includes('ยังไม่ได้ต่อสายดิน'))),
      item('ทดสอบไฟรั่วที่เครื่องทำน้ำอุ่นทุกเครื่อง → เครื่องตัดไฟรั่วตัด', heaters.length > 0 && leakOK),
      item('เปิดสวิตช์ทุกตัว โหลดทุกตัวทำงาน', loads.length > 0 && loads.every((c) => rAll.comps[c.id]?.on)),
    ];
  },
  lv6(doc) {
    const sa = byLabel(doc, 'S2A'), s4 = byLabel(doc, 'S4'), sb = byLabel(doc, 'S2B'), h = byLabel(doc, 'H1');
    const cb = ofType(doc, 'mcb')[0];
    if (!sa || !s4 || !sb || !h || !cb) return [item('ต้องมี S2A, S4, S2B, H1 และ MCB บนกระดาน (อย่าเปลี่ยนชื่อ)', false)];
    // ลองทุกท่าของสวิตช์ 3 ตัว (2 × 2 × 2 = 8 แบบ)
    const P4 = ['straight', 'cross'];
    const st = (a, m, z) => ({ [sa.id]: { state: { pos: a } }, [s4.id]: { state: { pos: P4[m] } }, [sb.id]: { state: { pos: z } } });
    const R = {};
    for (const a of [1, 2]) for (const m of [0, 1]) for (const z of [1, 2]) R[`${a}${m}${z}`] = runOK(doc, st(a, m, z)).r;
    const on = (k) => !!R[k].comps[h.id]?.on;
    const flips = Object.keys(R).every((k) => {
      const [a, m, z] = k.split('').map(Number);
      return on(k) !== on(`${3 - a}${m}${z}`) && on(k) !== on(`${a}${1 - m}${z}`) && on(k) !== on(`${a}${m}${3 - z}`);
    });
    const onKey = Object.keys(R).find(on), offKey = Object.keys(R).find((k) => !on(k));
    const cutL = !!offKey && touchV(R[offKey], h, 'L') < 50 && touchV(R[offKey], h, 'N') < 50;
    const viaCb = !!onKey && (() => { const [a, m, z] = onKey.split('').map(Number); return !runOK(doc, merge(st(a, m, z), { [cb.id]: { state: { on: false } } })).r.comps[h.id]?.on; })();
    const anyEvent = Object.values(R).some((x) => x.events.length);
    return [
      item('หลอด H1 ติดได้', !!onKey && !anyEvent, 'ต่อ L จาก MCB ผ่านสวิตช์ทั้ง 3 ตัวไปหลอด และต่อ N จากบาร์ N'),
      item('โยกสวิตช์ตัวไหนก็ได้ (S2A, S4, S2B) ไฟเปลี่ยนสถานะทุกครั้ง (ทดลองครบ 8 แบบ)', !!onKey && flips, 'Traveler ต้องผ่านสวิตช์ 4 ทาง: T1/T2 ของ S2A → A1/A2 ของ S4 · B1/B2 ของ S4 → T1/T2 ของ S2B'),
      item('สวิตช์ตัดสาย L: ปิดไฟแล้วขั้วหลอดไม่มีไฟค้าง', !!onKey && cutL, 'ให้สวิตช์อยู่บนสาย L (สายจาก MCB) ไม่ใช่สาย N'),
      item('หลอดรับไฟผ่านลูกย่อย MCB (สับ MCB ลงแล้วหลอดดับ)', viaCb),
      item('วงจรไฟโถงบันไดผ่าน Ib ≤ In ≤ Iz', !!onKey && R[onKey].comps[cb.id]?.check?.ok === true, 'สาย 1.5 mm² (Iz ≈ 15 A) ใช้กับ MCB 10 A ได้'),
      item('ไม่มีลัดวงจรไม่ว่าจะโยกสวิตช์อย่างไร', !!onKey && !anyEvent),
    ];
  },
  lv7(doc) {
    const cb = ofType(doc, 'mcb')[0], cu = ofType(doc, 'consumer_unit')[0], jbs = ofType(doc, 'jbox');
    const p1 = byLabel(doc, 'P1'), p2 = byLabel(doc, 'P2');
    if (!cb || !cu || !p1 || !p2) return [item('ต้องมี MCB ตู้ P1 และ P2 บนกระดาน (อย่าเปลี่ยนชื่อ)', false)];
    // วัดฉนวนแบบช่างไฟ: สับ MCB ลง ถอดปลั๊กเครื่องใช้ แล้ววัดระหว่าง L ออกของ MCB กับบาร์ G
    const dead = runOK(doc, { [cb.id]: { state: { on: false } }, [p1.id]: { props: { plugW: 0 } }, [p2.id]: { props: { plugW: 0 } } });
    const ins = insulationTest(dead.d, dead.r.states, key(cb.id, 'L_out'), key(cu.id, 'G1'));
    const { r } = runOK(doc, { [p1.id]: { props: { plugW: 1500 } }, [p2.id]: { props: { plugW: 1500 } } });
    const both = r.comps[p1.id]?.on && r.comps[p2.id]?.on;
    const cool = jbs.every((j) => !r.comps[j.id]?.joint?.heat && (r.comps[j.id]?.joint?.P || 0) < 1);
    const vd = both && r.comps[p1.id].vdrop <= 5 && r.comps[p2.id].vdrop <= 5;
    const earthed = [p1, p2].every((p) => isConnected(doc, key(p.id, 'G'), key(cu.id, 'G1')));
    return [
      item(`วัดฉนวนสาย L ของวงจร (MCB สับลง ไม่มีโหลด) ได้ไม่น้อยกว่า ${INSUL_PASS_MOHM} MΩ`, ins.R >= INSUL_PASS_MOHM * 1e6, 'ใช้เครื่องวัดฉนวน (I) วัดทีละช่วง หาสายที่ฉนวนเสื่อม แล้วเปลี่ยนสาย (ตั้งฉนวนเป็น "ปกติ")'),
      item('เสียบเครื่อง 1500 W ที่ P1 และ P2 พร้อมกัน: จุดต่อในกล่องพักสายไม่ร้อน', both && cool, 'จุดต่อที่หลวมจะร้อน (กล่องเปลี่ยนสี) ขันให้แน่นโดยตั้ง "ขั้วที่ต่อหลวม" เป็นไม่มี'),
      item('P1 และ P2 ทำงานพร้อมกัน แรงดันตกไม่เกิน 5%', vd, 'ถ้าจุดต่อหลุด เต้ารับที่อยู่ถัดไปจะไม่มีไฟ'),
      item('ขา G ของเต้ารับทั้งสองต่อลงบาร์ G', earthed),
      item('ไม่มีเบรกเกอร์ทริป และวงจรผ่าน Ib ≤ In ≤ Iz', both && !r.events.length && r.comps[cb.id]?.check?.ok === true, 'สาย 2.5 mm² (Iz ≈ 21 A) ใช้กับ MCB 16 A ได้'),
    ];
  },
  lv9(doc) {
    const L = doc.lv9;
    if (!L || !Array.isArray(L.faults)) return [item('ไม่พบข้อมูลโจทย์ของด่านนี้ — กด "สุ่มโจทย์ใหม่"', false)];
    const [h1, s1, p1, p2, wh, ac] = ['H1', 'S1', 'P1', 'P2', 'WH1', 'AC1'].map((l) => byLabel(doc, l));
    const cu = ofType(doc, 'consumer_unit')[0], jbs = ofType(doc, 'jbox');
    if (!h1 || !s1 || !p1 || !p2 || !wh || !ac || !cu) return [item('ต้องมี H1 S1 P1 P2 WH1 AC1 และตู้บนกระดาน (อย่าเปลี่ยนชื่อ)', false)];
    const n = L.faults.length, f = L.faults.filter((x) => L.found.includes(x.id)).length;
    const { r: on } = runOK(doc, { [s1.id]: { state: { on: true } }, [p1.id]: { props: { plugW: 1000 } }, [p2.id]: { props: { plugW: 1000 } } });
    const { r: off } = runOK(doc, { [s1.id]: { state: { on: false } } });
    const lampOK = on.comps[h1.id]?.on && !off.comps[h1.id]?.on && touchV(off, h1, 'L') < 50 && touchV(off, h1, 'N') < 50;
    const sockOK = [p1, p2].every((p) => on.comps[p.id]?.on && touchV(on, p, 'L') > 200 && touchV(on, p, 'N') < 50 && on.comps[p.id].vdrop <= 5);
    const loadsOK = [wh, ac].every((x) => on.comps[x.id]?.on);
    const earthed = [p1, p2, wh, ac].every((x) => isConnected(doc, key(x.id, 'G'), key(cu.id, 'G1')));
    const cbs = ofType(doc, 'mcb', 'rcbo');
    const dead = runOK(doc, merge(...cbs.map((c) => ({ [c.id]: { state: { on: false } } })), { [s1.id]: { state: { on: false } }, [p1.id]: { props: { plugW: 0 } }, [p2.id]: { props: { plugW: 0 } }, [wh.id]: { props: { W: 0 } }, [ac.id]: { props: { W: 0 } } }));
    const insOK = cbs.length > 0 && cbs.every((c) => insulationTest(dead.d, dead.r.states, key(c.id, 'L_out'), key(cu.id, 'G1')).R >= INSUL_PASS_MOHM * 1e6);
    const cool = jbs.every((j) => !on.comps[j.id]?.joint?.heat && (on.comps[j.id]?.joint?.P || 0) < 1);
    return [
      item(`ชี้จุดเสียเจอครบ ${f}/${n} จุด (ชี้ผิด ${Number(L.wrong) || 0} ครั้ง · ขอคำใบ้ ${Number(L.hints) || 0} ครั้ง)`, f === n, 'ใช้เครื่องมือวัดไล่หา แล้วกด "ชี้จุดเสีย" และคลิกสายหรืออุปกรณ์ที่เสีย'),
      item('หลอด H1 เปิด-ปิดได้ด้วย S1 และปิดแล้วไม่มีไฟค้างที่หลอด (สวิตช์ตัดสาย L)', lampOK, 'ปิดสวิตช์แล้วใช้ไขควงแตะขั้วหลอด ถ้ายังติด สวิตช์อาจอยู่ฝั่ง N'),
      item('เต้ารับ P1 และ P2 มีไฟถูกขั้ว จ่ายเครื่อง 1000 W ได้ และแรงดันตกไม่เกิน 5%', sockOK, 'ไขควงต้องติดที่ขั้ว L และไม่ติดที่ขั้ว N'),
      item('เครื่องทำน้ำอุ่น WH1 และแอร์ AC1 ทำงาน', loadsOK, 'ไล่วัดแรงดันจากเบรกเกอร์ไปถึงเครื่อง'),
      item('ขา G ของ P1 P2 WH1 และ AC1 ต่อถึงบาร์ G', earthed, 'หยุดจ่ายไฟ แล้ววัดเสียงต่อเนื่องจากขา G ไปบาร์ G'),
      item(`วัดฉนวนทุกวงจร (สับเบรกเกอร์ลง ปลดโหลด) ได้ไม่น้อยกว่า ${INSUL_PASS_MOHM} MΩ`, insOK, 'ใช้เครื่องวัดฉนวน (I) วัดจากขั้ว L ออกของเบรกเกอร์แต่ละตัวไปบาร์ G'),
      item('ไม่มีจุดต่อร้อน และไม่มีเบรกเกอร์ทริป', cool && !on.events.length),
    ];
  },
  solarws(doc) {
    const lab = ['S1', 'H1', 'P1', 'AC1', 'C1', 'C2', 'C3', 'C4', 'INV1', 'PV1'];
    const [s1, h1, p1, ac, c1, c2, c3, c4, inv, pv] = lab.map((l) => byLabel(doc, l));
    const mb = ofType(doc, 'main_breaker', 'rcd_main')[0], cu = ofType(doc, 'consumer_unit')[0];
    const m = ofType(doc, 'meter')[0], rod = ofType(doc, 'earth_rod')[0];
    if (!mb || !cu || !m || !rod || [s1, h1, p1, ac, c1, c2, c3, c4, inv, pv].some((x) => !x)) return [item(`ต้องมีมิเตอร์ ตู้ เมน หลักดิน และ ${lab.join(' ')} บนกระดาน (อย่าเปลี่ยนชื่ออุปกรณ์) — กด "เริ่มใหม่" ถ้าอุปกรณ์หาย`, false)];
    const ws = cleanWs(doc.solarWs);
    const wrong = (list) => list.filter(([ok]) => !ok).map(([, t]) => t);
    const group = (text, list) => { const w = wrong(list); return item(text, !w.length, w.length ? 'ยังไม่ถูก: ' + w.join(' · ') : ''); };
    const G = (c) => isConnected(doc, key(c.id, 'G'), key(cu.id, 'G1'));
    const fedBy = (load, cb) => feederOf(doc, load.id).some((x) => x.id === cb.id);
    // ทุกการทดลอง: เปิดไฟ H1 (S1) และเสียบเครื่อง 1000 W ที่ P1 · ระบบกันไฟย้อนใช้ค่าที่นักศึกษาตั้งไว้
    const base = { [s1.id]: { state: { on: true } }, [p1.id]: { props: { plugW: 1000 } } };
    const { r } = runOK(doc, base);
    const offMain = runOK(doc, merge(base, { [mb.id]: { state: { on: false } } })).r;
    const offS1 = runOK(doc, merge(base, { [s1.id]: { state: { on: false } } })).r;
    const sun70 = runOK(doc, base, { solar: { sun: 70 } }).r;
    const down = runOK(doc, base, { solar: { sun: 70, gridDown: true } }).r;
    const ip = sun70.comps[inv.id]?.pv, dp = down.comps[inv.id]?.pv;
    // ส่วน ก: เดินสาย
    const a1 = group('ส่วน ก ข้อ 1 ไฟเข้าบ้าน: มิเตอร์ → เมน MB1 (L และ N), สาย N ออกของเมน → บาร์ N, จุด N-G 1 จุด และบาร์ G → หลักดิน', [
      [r.terminals[key(mb.id, 'L_in')] === 'L' && isConnected(doc, key(m.id, 'N_out'), key(mb.id, 'N_in')), 'สาย L และ N จากมิเตอร์เข้าขั้วบนของเมน'],
      [r.terminals[key(cu.id, 'N1')] === 'N' && offMain.terminals[key(cu.id, 'N1')] !== 'N', 'สาย N ออกของเมนเข้าบาร์ N'],
      [r.notes.some((n) => n.includes('N-G')), 'จุดต่อ N-G 1 จุด (ขั้ว N เข้าของเมนไปบาร์ G)'],
      [isConnected(doc, key(cu.id, 'G1'), key(rod.id, 'E')), 'สายจากบาร์ G ลงหลักดิน'],
    ]);
    const a2 = group('ส่วน ก ข้อ 2 วงจรในบ้าน: H1 (ผ่าน S1) บน C1, P1 บน C2, AC1 บน C3 ทำงาน และขา G ต่อถึงบาร์ G', [
      [fedBy(h1, c1) && r.comps[h1.id]?.on && !offS1.comps[h1.id]?.on && touchV(offS1, h1, 'L') < 50, 'H1 ได้ไฟจาก C1 เปิด-ปิดด้วย S1 และ S1 ต้องตัดสาย L'],
      [fedBy(p1, c2) && r.comps[p1.id]?.on && touchV(r, p1, 'L') > 200 && touchV(r, p1, 'N') < 50, 'P1 ได้ไฟจาก C2 ถูกขั้ว (L มีไฟ N ไม่มีไฟ)'],
      [fedBy(ac, c3) && r.comps[ac.id]?.on, 'AC1 ได้ไฟจาก C3'],
      [G(p1) && G(ac), 'ขา G ของ P1 และ AC1 ต่อถึงบาร์ G'],
      [Number(h1.props.watt) === WS_SIZES.H1 && Number(ac.props.W) === WS_SIZES.AC1, `ขนาด H1 ${WS_SIZES.H1} W และ AC1 ${WS_SIZES.AC1} W ตามใบงาน`],
    ]);
    // ดูสายที่ต่อจริง: สับเบรกเกอร์ลงทุกตัวบนสำเนา (เบรกเกอร์ที่สับขึ้นจะเชื่อม L ออกทุกตัวผ่านบัสบาร์)
    const opened = variant(doc, Object.fromEntries(doc.comps.filter((c) => DEFS[c.type].protect).map((c) => [c.id, { state: { on: false } }])));
    const wiredTo = (cb) => isConnected(opened, key(inv.id, 'L'), key(cb.id, 'L_out'));
    const others = [c1, c2, c3].some(wiredTo);
    const a3 = group('ส่วน ก ข้อ 3 อินเวอร์เตอร์ INV1 อยู่บนลูกย่อยของตัวเอง C4 (L N G ถูกขั้ว)', [
      [wiredTo(c4) && !others, 'สาย L ของ INV1 เข้าขั้ว L ออกของ C4 เท่านั้น'],
      [![h1, p1, ac].some((x) => fedBy(x, c4)), 'C4 ต้องจ่ายให้ INV1 ตัวเดียว ไม่มีโหลดอื่น'],
      [isConnected(doc, key(inv.id, 'N'), key(cu.id, 'N1')) && !!ip && !ip.swapped, 'สาย N ของ INV1 เข้าบาร์ N และ L/N ไม่สลับ'],
      [G(inv), 'ขา G ของ INV1 ต่อถึงบาร์ G'],
      [Number(inv.props.kw) === WS_SIZES.INV1, `ขนาด INV1 ${WS_SIZES.INV1} kW ตามใบงาน`],
    ]);
    const Ib = (Number(inv.props.kw) || 3) * 1000 / V_NOMINAL, In = Number(c4.props.rating) || 0;
    const invWires = doc.wires.filter((w) => [[w.from.c, w.from.t], [w.to.c, w.to.t]].some(([c, t]) => (c === inv.id && (t === 'L' || t === 'N')) || (c === c4.id && t === 'L_out')));
    const minIz = invWires.length ? Math.min(...invWires.map((w) => r.wires[w.id]?.Iz ?? 0)) : 0;
    const a4 = item(`ส่วน ก ข้อ 4 ขนาด C4 และสาย: กระแสอินเวอร์เตอร์ ${Ib.toFixed(1)} A ≤ พิกัด C4 ≤ ที่สายรับได้ (Ib ≤ In ≤ Iz)`,
      invWires.length >= 2 && Ib <= In && In <= minIz,
      invWires.length < 2 ? 'เดินสาย L และ N ของ INV1 ก่อน' : `ตอนนี้ C4 ${In} A · สายเล็กสุดในวงจรนี้รับได้ ${minIz} A`);
    const dc = sun70.comps[inv.id]?.pvDcLink || 'none';
    const DC_HINT = { none: 'ยังไม่ได้ต่อแผงเข้า PV+ และ PV− ของ INV1', rev: 'ต่อสลับขั้ว: + ของแผงต้องเข้า PV+ และ − เข้า PV−', short: 'PV+ กับ PV− ต่อถึงกัน (ลัดวงจรฝั่ง DC)', mix: 'สาย DC ไปต่อกับขั้ว AC' };
    const a5 = item('ส่วน ก ข้อ 5 แผง PV1 ต่อเข้าอินเวอร์เตอร์ถูกขั้ว (+ → PV+, − → PV−)', dc === 'ok', DC_HINT[dc] || '');
    // ส่วน ข: การทำงาน (ลองบนสำเนาของงาน)
    const works = !!ip && ip.status === 'grid' && ip.P > 0 && !sun70.events.length && [h1, p1, ac].every((x) => sun70.comps[x.id]?.on);
    const b1 = item('ส่วน ข ข้อ 1 แดด 70%: INV1 จ่ายไฟเข้าบ้าน H1 P1 AC1 ทำงาน และไม่มีเบรกเกอร์ทริป', works,
      sun70.events.length ? 'มีเบรกเกอร์ทริปหรือลัดวงจร — ดูคำเตือนแล้วแก้สาย' : 'ทำส่วน ก ให้ครบ แล้วกด "▶ จ่ายไฟ" ดูว่า INV1 ขึ้นว่ากำลังจ่ายไฟ');
    const stops = works && !!dp && dp.status === 'stop' && touchV(down, p1, 'L') < 50 && inv.props.anti !== 'fail';
    const b2 = item('ส่วน ข ข้อ 2 ไฟการไฟฟ้าดับ: INV1 หยุดจ่ายทันที และเต้ารับ P1 ไม่มีไฟย้อน', stops,
      !works ? 'ทำข้อ แดด 70% ให้ผ่านก่อน' : 'ตั้ง "ระบบกันไฟย้อน" ใน Properties ของ INV1 เป็นปกติ');
    // ส่วน ค: ตารางบันทึกค่า เทียบกับค่าที่โปรแกรมคำนวณจากกระดานนี้ในสภาพของแถวนั้น
    const r2 = (v) => Math.round(v * 100) / 100;
    const near = (s, v) => { const n = wsNum(s); return n !== null && Math.abs(n - r2(v)) <= WS_TOL_KW + 1e-9; };
    const rows = WS_ROWS.map((row, i) => {
      const a = ws.rows[row.id];
      const label = `ส่วน ค แถว ${i + 1} (${wsRowText(row)}): ค่าผลิต ใช้ในบ้าน และมิเตอร์ตรงกับที่โปรแกรมคำนวณ (คลาดได้ ±${WS_TOL_KW} kW)`;
      if (!a.gen && !a.use && !a.dir && !a.kw) return item(label, false, 'ยังไม่ได้กรอกแถวนี้');
      if (!works) return item(label, false, 'ทำส่วน ก และ ส่วน ข ข้อ 1 ให้ผ่านก่อน ค่าในตารางจึงตรวจได้');
      const p = runOK(doc, merge(base, { [c3.id]: { state: { on: row.ac } } }), { solar: { sun: row.sun } }).r.pv;
      if (!p) return item(label, false, 'โปรแกรมคำนวณแถวนี้ไม่ได้');
      const dir = p.sell > 0 ? 'sell' : p.buy > 0 ? 'buy' : 'none', amt = (p.sell || p.buy) / 1000;
      const bad = [];
      if (!near(a.gen, p.gen / 1000)) bad.push('ผลิตจากโซล่า');
      if (!near(a.use, p.use / 1000)) bad.push('ใช้ในบ้าน');
      if (a.dir !== dir) bad.push('มิเตอร์ซื้อไฟหรือขายคืน');
      else if (dir !== 'none' ? !near(a.kw, amt) : !(a.kw === '' || near(a.kw, 0))) bad.push(`ค่าที่มิเตอร์ (${WS_DIRS[dir]})`);
      return item(label, !bad.length, bad.length ? `ช่องที่ยังไม่ตรง: ${bad.join(', ')} — ตั้งแดด ${row.sun}% สับ C3 ${row.ac ? 'ขึ้น' : 'ลง'} เปิด S1 กดจ่ายไฟ รออินเวอร์เตอร์ต่อกลับ แล้วอ่านใหม่` : '');
    });
    // ส่วน ง: เลือกตอบ
    const mc = WS_MC.map((q, i) => item(`ส่วน ง ข้อ ${i + 1}: ${q.text}`, ws.mc[q.id] === q.answer, ws.mc[q.id] ? q.hint : 'ยังไม่ได้เลือกคำตอบ'));
    return [a1, a2, a3, a4, a5, b1, b2, ...rows, ...mc];
  },
  lv8(doc) {
    const dm = ofType(doc, 'dimmer')[0], f = ofType(doc, 'fan')[0], ps = ofType(doc, 'photo_sw')[0], h = ofType(doc, 'lamp')[0];
    const cu = ofType(doc, 'consumer_unit')[0];
    if (!dm || !f || !ps || !h || !cu) return [item('ต้องมีตัวปรับรอบ พัดลมเพดาน สวิตช์แสงแดด หลอดไฟ และตู้บนกระดาน', false)];
    const sp = (v) => runOK(doc, { [dm.id]: { props: { speed: v } } }).r;
    const r5 = sp(5), r1 = sp(1), r0 = sp(0);
    const P = (r) => (r.comps[f.id]?.on ? r.comps[f.id].P || 0 : 0);
    const speedOK = P(r5) > 50 && P(r1) > 0 && P(r1) < P(r5) * 0.5 && !r0.comps[f.id]?.on;
    const kindOK = dm.props.kind === 'fan' && !r5.warnings.some((w) => w.startsWith(dm.label + ':'));
    const fanCutL = speedOK && touchV(r0, f, 'L') < 50 && touchV(r0, f, 'N') < 50;
    const night = runOK(doc, {}, { clock: 20 * 60 }).r, day = runOK(doc, {}, { clock: 12 * 60 }).r;
    const photoOK = !!night.comps[h.id]?.on && !day.comps[h.id]?.on;
    const lampCutL = photoOK && touchV(day, h, 'L') < 50 && touchV(day, h, 'N') < 50;
    const feeders = [...feederOf(doc, f.id), ...feederOf(doc, h.id)];
    const sep = feederOf(doc, f.id).length > 0 && feederOf(doc, h.id).length > 0 && !feederOf(doc, f.id).some((x) => feederOf(doc, h.id).includes(x));
    const checks = feeders.filter((x) => DEFS[x.type].protect({ ...x, state: x.state }).oc).every((x) => night.comps[x.id]?.check?.ok === true);
    return [
      item('ตัวปรับรอบใช้ได้: ระดับ 5 แรงสุด ระดับ 1 ช้าลง ปิดแล้วพัดลมหยุด', speedOK, 'ต่อ L จาก MCB เข้า L เข้าของ DM1 แล้ว L ออกไปขั้ว L ของพัดลม และเลือกชนิดเป็น "ตัวปรับรอบพัดลม"'),
      item('ใช้อุปกรณ์ถูกชนิด (ตัวปรับรอบพัดลม ไม่ใช่ดิมเมอร์หลอดไฟ)', kindOK, 'เลือกชนิดของ DM1 ที่แผง Properties'),
      item('ตัวปรับรอบตัดสาย L: ปิดแล้วขั้วพัดลมไม่มีไฟค้าง', fanCutL),
      item('พัดลมต่อสายดิน (โครงโลหะ)', isConnected(doc, key(f.id, 'G'), key(cu.id, 'G1')), 'เดินสายเขียว-เหลืองจากบาร์ G ไปขา G ของพัดลม'),
      item('ไฟหน้าบ้าน: 20:00 ติด และ 12:00 ดับ (สวิตช์แสงแดดทำงาน)', photoOK, 'PS1 ต้องได้ L เข้าจาก MCB และ N จากบาร์ N · L ออกไปหลอด'),
      item('สวิตช์แสงแดดตัดสาย L: กลางวันขั้วหลอดไม่มีไฟค้าง', lampCutL),
      item('พัดลมและไฟหน้าบ้านแยกคนละวงจร ผ่าน Ib ≤ In ≤ Iz และไม่มีเบรกเกอร์ทริป', sep && checks && !night.events.length && !r5.events.length),
    ];
  },
};
