// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ liệu mẫu để dùng thử: một đội thi công nhỏ với vật tư có tồn đầu theo lô (xi măng hai lô giá khác nhau để thấy
// xuất lô nhập trước), hai đội, sáu công nhân, một công trình nhà ở mẫu đang thi công (giai đoạn, hạng mục, định mức
// vật tư, mốc thanh toán, khối lượng, nhật ký, chấm công, vật tư đã xuất, một thầu phụ) và một công trình đang lập dự
// toán. Tên chung chung, không phải công trình hay chủ đầu tư thật. Chỉ tạo khi danh mục còn trống. Không tạo tài khoản.
import { randomUUID } from 'node:crypto';
import type { Actor, AppContext } from '../core/context.ts';
import type { Row } from '../db/database.ts';
import { conflict } from '../core/errors.ts';
import { requirePerm } from './perm.ts';
import { shopDay } from './shop.ts';
import { receipt, saveItem } from './construction/stock.ts';
import { saveCrew, saveWorker } from './construction/crews.ts';
import { createProject, saveMilestone, savePhase, saveTask, startProject } from './construction/projects.ts';
import { addDiary, addProgress } from './construction/site.ts';
import { addAttendance, createSub, issueMaterial } from './construction/money.ts';

const addDays = (day: string, n: number) => {
  const d = new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) + n * 86_400_000);
  return d.toISOString().slice(0, 10);
};

export function seedDemo(ctx: AppContext, actor: Actor): { ok: true; items: number } {
  requirePerm(actor, 'settings.manage');
  let count = 0;
  ctx.db.tx(() => {
    if ((ctx.db.get<Row>('SELECT COUNT(*) AS n FROM cn_items')!.n as number) > 0) throw conflict('CATALOG_NOT_EMPTY', 'Danh mục đã có dữ liệu, không tạo dữ liệu mẫu');
    const k = () => randomUUID();
    const today = shopDay(ctx);

    // Vật tư: đơn giá dự toán / 1 đơn vị
    const it: Record<string, string> = {};
    const item = (code: string, name: string, unit: string, stdCost: number, min = 0) => {
      it[code] = saveItem(ctx, actor, null, { code, name, unit, minMilli: Math.round(min * 1000), stdCost, note: '', active: true }).id;
      count++;
    };
    item('XM', 'Xi măng PCB40', 'bao', 95000, 50);
    item('CAT', 'Cát vàng', 'm3', 420000, 5);
    item('DA', 'Đá 1x2', 'm3', 380000, 5);
    item('THEP10', 'Thép D10', 'kg', 16500, 200);
    item('THEP16', 'Thép D16', 'kg', 16200, 200);
    item('GACH', 'Gạch đặc 6x10,5x22', 'viên', 1300, 2000);
    item('SON', 'Sơn nước ngoại thất', 'lít', 85000, 20);

    const lot = (code: string, qty: number, unitCost: number, supplier: string, ref = '') =>
      receipt(ctx, actor, { clientKey: k(), itemId: it[code]!, qtyMilli: Math.round(qty * 1000), unitCost, source: 'opening', supplier, supplierRef: ref, note: 'Tồn mẫu dùng thử' });
    lot('XM', 120, 92000, 'Đại lý vật liệu A', 'HD-001');
    lot('XM', 200, 96000, 'Đại lý vật liệu A', 'HD-014');
    lot('CAT', 30, 410000, 'Bãi cát B');
    lot('DA', 25, 375000, 'Bãi đá C');
    lot('THEP10', 1500, 16300, 'Cửa hàng thép D');
    lot('THEP16', 1800, 16000, 'Cửa hàng thép D');
    lot('GACH', 18000, 1250, 'Lò gạch E');
    lot('SON', 60, 82000, 'Đại lý sơn F');

    // Đội & công nhân
    const ne = saveCrew(ctx, actor, null, { code: 'D-NE', name: 'Đội nề', leader: 'Đội trưởng mẫu 1', phone: '', note: '', active: true }).id;
    const sat = saveCrew(ctx, actor, null, { code: 'D-SAT', name: 'Đội sắt, cốp pha', leader: 'Đội trưởng mẫu 2', phone: '', note: '', active: true }).id;
    const wk: string[] = [];
    const worker = (code: string, name: string, crewId: string, skill: string, dailyWage: number) =>
      wk.push(saveWorker(ctx, actor, null, { code, name, phone: '', crewId, skill, dailyWage, active: true }).id);
    worker('CN01', 'Thợ nề A', ne, 'Thợ nề', 450000);
    worker('CN02', 'Thợ nề B', ne, 'Thợ nề', 420000);
    worker('CN03', 'Phụ hồ C', ne, 'Phụ hồ', 320000);
    worker('CN04', 'Thợ sắt D', sat, 'Thợ sắt', 450000);
    worker('CN05', 'Thợ cốp pha E', sat, 'Thợ cốp pha', 430000);
    worker('CN06', 'Phụ việc F', sat, 'Phụ việc', 320000);

    // Công trình mẫu đang thi công
    const start = addDays(today, -30);
    let d = createProject(ctx, actor, {
      clientKey: k(),
      name: 'Nhà ở mẫu 3 tầng',
      clientName: 'Chủ đầu tư mẫu',
      clientPhone: '0900000000',
      address: 'Địa chỉ mẫu',
      contractNo: 'HĐ-MAU-01',
      startDay: start,
      endDay: addDays(today, 60),
      retentionBp: 500,
      warrantyMonths: 12,
      managerName: 'Chỉ huy trưởng mẫu',
      note: 'Công trình mẫu dùng thử',
    });
    const pid = d.project.id;
    const ph1 = d.phases[0]!.id;
    savePhase(ctx, actor, pid, ph1, { name: 'Móng', sort: 10 });
    d = savePhase(ctx, actor, pid, null, { name: 'Phần thân', sort: 20 });
    const ph2 = d.phases.find((p) => p.name === 'Phần thân')!.id;
    d = savePhase(ctx, actor, pid, null, { name: 'Hoàn thiện', sort: 30 });
    const ph3 = d.phases.find((p) => p.name === 'Hoàn thiện')!.id;
    const task = (phaseId: string, code: string, name: string, unit: string, qty: number, unitPrice: number, laborCost: number, from: number, to: number, crewId: string | null, mats: [string, number][], subCost = 0, otherCost = 0) =>
      saveTask(ctx, actor, pid, null, {
        phaseId,
        code,
        name,
        unit,
        qtyMilli: Math.round(qty * 1000),
        unitPrice,
        laborCost,
        subCost,
        otherCost,
        planStart: addDays(start, from),
        planEnd: addDays(start, to),
        crewId,
        sort: 0,
        materials: mats.map(([c, q]) => ({ itemId: it[c]!, perUnitMilli: Math.round(q * 1000) })),
      });
    task(ph1, 'M01', 'Đào đất hố móng', 'm3', 60, 180000, 0, 0, 4, null, [], 120000);
    task(ph1, 'M02', 'Bê tông móng mác 250', 'm3', 18, 2400000, 350000, 5, 14, sat, [['XM', 7], ['CAT', 0.45], ['DA', 0.85]], 0, 60000);
    task(ph1, 'M03', 'Cốt thép móng', 'kg', 1600, 24000, 4500, 3, 10, sat, [['THEP16', 1.02]]);
    task(ph2, 'T01', 'Xây tường gạch', 'm3', 45, 1650000, 420000, 25, 55, ne, [['GACH', 550], ['XM', 1.2], ['CAT', 0.3]]);
    task(ph2, 'T02', 'Bê tông cột, dầm, sàn', 'm3', 32, 2600000, 420000, 20, 60, sat, [['XM', 7.2], ['CAT', 0.46], ['DA', 0.86], ['THEP10', 35]]);
    task(ph3, 'H01', 'Sơn ngoại thất', 'm2', 420, 65000, 18000, 70, 85, ne, [['SON', 0.25]]);
    // Mốc thanh toán: tạm ứng, sau móng, sau phần thân
    saveMilestone(ctx, actor, pid, null, { name: 'Tạm ứng khởi công', amount: 50_000_000, phaseId: null, dueDay: start, sort: 10 });
    saveMilestone(ctx, actor, pid, null, { name: 'Hoàn thành móng', amount: 60_000_000, phaseId: ph1, dueDay: addDays(start, 18), sort: 20 });
    saveMilestone(ctx, actor, pid, null, { name: 'Hoàn thành phần thân', amount: 120_000_000, phaseId: ph2, dueDay: addDays(start, 62), sort: 30 });
    startProject(ctx, actor, pid);
    const tasks = ctx.db.all<Row>('SELECT id, code FROM cn_tasks WHERE project_id = ?', pid);
    const t = (code: string) => tasks.find((x) => x.code === code)!.id as string;
    // Đã làm: đào đất xong, thép móng xong, bê tông móng làm dở
    addProgress(ctx, actor, pid, { clientKey: k(), taskId: t('M01'), day: addDays(start, 3), qtyMilli: 60_000, note: '' });
    addProgress(ctx, actor, pid, { clientKey: k(), taskId: t('M03'), day: addDays(start, 9), qtyMilli: 1_600_000, note: '' });
    addProgress(ctx, actor, pid, { clientKey: k(), taskId: t('M02'), day: addDays(start, 12), qtyMilli: 12_000, note: 'Đổ bê tông móng đợt 1' });
    issueMaterial(ctx, actor, pid, { clientKey: k(), itemId: it.THEP16!, qtyMilli: 1_630_000, taskId: t('M03'), lotId: null, reason: '' });
    issueMaterial(ctx, actor, pid, { clientKey: k(), itemId: it.XM!, qtyMilli: 90_000, taskId: t('M02'), lotId: null, reason: '' });
    issueMaterial(ctx, actor, pid, { clientKey: k(), itemId: it.CAT!, qtyMilli: 6_000, taskId: t('M02'), lotId: null, reason: '' });
    issueMaterial(ctx, actor, pid, { clientKey: k(), itemId: it.DA!, qtyMilli: 11_000, taskId: t('M02'), lotId: null, reason: '' });
    addDiary(ctx, actor, pid, { clientKey: k(), day: addDays(start, 12), weather: 'Nắng', headcount: 8, content: 'Đổ bê tông móng đợt 1, trục A–C. Lấy mẫu thí nghiệm.', issues: '' });
    for (let n = 5; n <= 12; n++)
      addAttendance(ctx, actor, pid, {
        clientKey: k(),
        day: addDays(start, n),
        taskId: n <= 9 ? t('M03') : t('M02'),
        entries: [wk[3]!, wk[4]!, wk[5]!].map((workerId) => ({ workerId, unitsMilli: 1000 })),
        note: '',
      });
    createSub(ctx, actor, pid, { clientKey: k(), partner: 'Nhà thầu phụ điện nước mẫu', phone: '', scope: 'Lắp đặt điện nước toàn nhà', taskId: null, value: 45_000_000, retentionBp: 500 });

    // Công trình đang lập dự toán
    createProject(ctx, actor, {
      clientKey: k(),
      name: 'Cải tạo văn phòng mẫu',
      clientName: 'Khách hàng mẫu 2',
      clientPhone: '',
      address: 'Địa chỉ mẫu 2',
      contractNo: '',
      startDay: addDays(today, 15),
      endDay: addDays(today, 75),
      retentionBp: 300,
      warrantyMonths: 6,
      managerName: '',
      note: '',
    });
    ctx.audit(actor, 'demo.seed', null, null, { items: count });
  });
  ctx.notify('catalog', 'stock', 'project');
  return { ok: true, items: count };
}
