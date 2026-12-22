// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan và báo cáo (docs/02-dac-ta.md A10, BR-C32): dự toán so thực tế, tiến độ, công nợ, dòng tiền theo ngày,
// lãi công trình, vật tư xuất / hao hụt trong kỳ; xuất Excel.
import ExcelJS from 'exceljs';
import { PROJECT_STATUS_LABELS, translate, type ConstructionReportDto, type ConstructionTodayDto, type Lang } from '@construction/shared';
import type { Actor, AppContext } from '../../core/context.ts';
import type { Row } from '../../db/database.ts';
import { requirePerm } from '../perm.ts';
import { getShop, shopDay } from '../shop.ts';
import { dayStartMs, sheet } from '../reports.ts';
import { dayOf } from '@construction/shared';
import { calcProject } from './calc.ts';

export function constructionToday(ctx: AppContext, actor: Actor): ConstructionTodayDto {
  requirePerm(actor, 'report.view');
  const today = shopDay(ctx);
  const tz = getShop(ctx).timezone || undefined;
  const monthStart = dayStartMs(today.slice(0, 8) + '01', tz);
  const rows = ctx.db.all<Row>("SELECT * FROM cn_projects WHERE status IN ('draft','active','completed','settled') ORDER BY end_day");
  let receivable = 0;
  let retentionHeld = 0;
  let payable = 0;
  let lateTasks = 0;
  const projects: ConstructionTodayDto['projects'] = [];
  const readyMilestones: ConstructionTodayDto['readyMilestones'] = [];
  let active = 0;
  let late = 0;
  for (const p of rows) {
    const c = calcProject(ctx, p);
    receivable += Math.max(0, c.money.receivable);
    if (!c.money.retentionReleased) retentionHeld += c.money.retentionHeld;
    payable += c.money.subPayable + c.money.laborDue;
    if (p.status === 'active') {
      active++;
      if (c.late) late++;
      lateTasks += c.tasks.filter((t) => t.late).length;
      projects.push({ id: p.id, code: p.code, name: p.name, progress: c.progress, planProgress: c.planProgress, late: c.late, endDay: p.end_day });
    }
    for (const m of c.milestones)
      if (m.status === 'ready') readyMilestones.push({ projectId: p.id, projectCode: p.code, projectName: p.name, name: m.name, amount: m.amount, dueDay: m.dueDay, overdue: m.overdue });
  }
  const sum = (sql: string, ...a: (string | number)[]) => ctx.db.get<Row>(sql, ...a)!.s as number;
  const cashInMonth = sum("SELECT COALESCE(SUM(CASE WHEN kind = 'payment' THEN amount ELSE -amount END), 0) AS s FROM cn_receipts WHERE created_at >= ?", monthStart);
  const cashOutMonth =
    sum('SELECT COALESCE(SUM(amount), 0) AS s FROM cn_sub_payments WHERE created_at >= ?', monthStart) +
    sum('SELECT COALESCE(SUM(amount), 0) AS s FROM cn_wage_payments WHERE created_at >= ?', monthStart) +
    sum('SELECT COALESCE(SUM(amount), 0) AS s FROM cn_expenses WHERE cancelled_at IS NULL AND created_at >= ?', monthStart) +
    sum("SELECT COALESCE(SUM(m.amount), 0) AS s FROM cn_moves m JOIN cn_lots l ON l.id = m.lot_id WHERE m.kind = 'in' AND l.source = 'purchase' AND m.created_at >= ?", monthStart);
  const lowItems = ctx.db
    .all<Row>(
      `SELECT i.id, i.code, i.name, i.unit, i.min_milli, COALESCE((SELECT SUM(qty_left_milli) FROM cn_lots l WHERE l.item_id = i.id), 0) AS stock
       FROM cn_items i WHERE i.active = 1 AND i.min_milli > 0 ORDER BY i.code`,
    )
    .filter((r) => r.stock < r.min_milli)
    .map((r) => ({ id: r.id, code: r.code, name: r.name, unit: r.unit, stockMilli: r.stock, minMilli: r.min_milli }));
  return {
    activeProjects: active,
    lateProjects: late,
    lateTasks,
    receivable,
    retentionHeld,
    payable,
    cashInMonth,
    cashOutMonth,
    pendingChanges: sum("SELECT COUNT(*) AS s FROM cn_changes WHERE status = 'pending'"),
    readyMilestones: readyMilestones.slice(0, 20),
    lowItems,
    projects: projects.sort((a, b) => Number(b.late) - Number(a.late) || a.endDay.localeCompare(b.endDay)).slice(0, 20),
    todayDiaries: sum('SELECT COUNT(*) AS s FROM cn_diaries WHERE day = ?', today),
  };
}

export function constructionReport(ctx: AppContext, actor: Actor, from: string, to: string): ConstructionReportDto {
  requirePerm(actor, 'report.view');
  const tz = getShop(ctx).timezone || undefined;
  const a = dayStartMs(from, tz);
  const b = dayStartMs(to, tz) + 86_400_000;
  // Dòng tiền theo ngày (giờ của đơn vị)
  const flow = new Map<string, { cashIn: number; cashOut: number }>();
  const add = (ms: number, k: 'cashIn' | 'cashOut', v: number) => {
    const d = dayOf(ms, tz);
    const x = flow.get(d) ?? { cashIn: 0, cashOut: 0 };
    x[k] += v;
    flow.set(d, x);
  };
  const perIn = new Map<string, number>();
  const perOut = new Map<string, number>();
  const bump = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);
  for (const r of ctx.db.all<Row>('SELECT project_id, kind, amount, created_at FROM cn_receipts WHERE created_at >= ? AND created_at < ?', a, b)) {
    const v = r.kind === 'payment' ? r.amount : -r.amount;
    add(r.created_at, 'cashIn', v);
    bump(perIn, r.project_id, v);
  }
  const outs = [
    ...ctx.db.all<Row>('SELECT s.project_id, x.amount, x.created_at FROM cn_sub_payments x JOIN cn_subcontracts s ON s.id = x.sub_id WHERE x.created_at >= ? AND x.created_at < ?', a, b),
    ...ctx.db.all<Row>('SELECT project_id, amount, created_at FROM cn_wage_payments WHERE created_at >= ? AND created_at < ?', a, b),
    ...ctx.db.all<Row>('SELECT project_id, amount, created_at FROM cn_expenses WHERE cancelled_at IS NULL AND created_at >= ? AND created_at < ?', a, b),
  ];
  for (const r of outs) {
    add(r.created_at, 'cashOut', r.amount);
    bump(perOut, r.project_id, r.amount);
  }
  // Mua vật tư nhập kho (chưa thuộc công trình nào) tính vào dòng tiền chi của đơn vị
  for (const r of ctx.db.all<Row>("SELECT m.amount, m.created_at FROM cn_moves m JOIN cn_lots l ON l.id = m.lot_id WHERE m.kind = 'in' AND l.source = 'purchase' AND m.created_at >= ? AND m.created_at < ?", a, b))
    add(r.created_at, 'cashOut', r.amount);

  const projects: ConstructionReportDto['projects'] = [];
  const debts: ConstructionReportDto['debts'] = [];
  for (const p of ctx.db.all<Row>("SELECT * FROM cn_projects WHERE status <> 'cancelled' ORDER BY code")) {
    const c = calcProject(ctx, p);
    const m = c.money;
    projects.push({
      id: p.id,
      code: p.code,
      name: p.name,
      status: p.status,
      contractValue: m.contractValue,
      budgetCost: m.budgetCost,
      doneValue: m.doneValue,
      actualCost: m.actualCost,
      profit: m.profit,
      progress: c.progress,
      planProgress: c.planProgress,
      late: c.late,
      receivable: m.receivable,
      retentionHeld: m.retentionReleased ? 0 : m.retentionHeld,
      subPayable: m.subPayable,
      laborDue: m.laborDue,
      cashIn: perIn.get(p.id) ?? 0,
      cashOut: perOut.get(p.id) ?? 0,
    });
    if (m.receivable > 0) debts.push({ kind: 'client', projectCode: p.code, name: p.client_name, amount: m.receivable });
    for (const s of c.subcontracts) if (s.payable > 0) debts.push({ kind: 'sub', projectCode: p.code, name: s.partner, amount: s.payable });
    for (const l of c.labor) if (l.due > 0) debts.push({ kind: 'labor', projectCode: p.code, name: l.workerName, amount: l.due });
  }
  const materials = ctx.db
    .all<Row>(
      `SELECT i.code, i.name, i.unit,
         -SUM(CASE WHEN m.kind IN ('issue','return') THEN m.qty_milli ELSE 0 END) AS iq,
         -SUM(CASE WHEN m.kind IN ('issue','return') THEN m.amount ELSE 0 END) AS iv,
         -SUM(CASE WHEN m.kind = 'scrap' THEN m.qty_milli ELSE 0 END) AS sq,
         -SUM(CASE WHEN m.kind = 'scrap' THEN m.amount ELSE 0 END) AS sv
       FROM cn_moves m JOIN cn_items i ON i.id = m.item_id WHERE m.created_at >= ? AND m.created_at < ? GROUP BY i.id ORDER BY i.code`,
      a,
      b,
    )
    .filter((r) => r.iq !== 0 || r.sq !== 0)
    .map((r) => ({ itemCode: r.code, itemName: r.name, unit: r.unit, issuedMilli: r.iq, issuedValue: r.iv, scrapMilli: r.sq, scrapValue: r.sv }));
  const cashflow = [...flow.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([day, v]) => ({ day, ...v }));
  const tot = (k: keyof ConstructionReportDto['projects'][number]) => projects.reduce((s, p) => s + (p[k] as number), 0);
  return {
    from,
    to,
    projects,
    cashflow,
    totals: {
      cashIn: cashflow.reduce((s, x) => s + x.cashIn, 0),
      cashOut: cashflow.reduce((s, x) => s + x.cashOut, 0),
      receivable: projects.reduce((s, p) => s + Math.max(0, p.receivable), 0),
      retentionHeld: tot('retentionHeld'),
      subPayable: tot('subPayable'),
      laborDue: tot('laborDue'),
      doneValue: tot('doneValue'),
      actualCost: tot('actualCost'),
      profit: tot('profit'),
    },
    debts,
    materials,
  };
}

export async function constructionReportXlsx(ctx: AppContext, actor: Actor, from: string, to: string, lang: Lang): Promise<Buffer> {
  const r = constructionReport(ctx, actor, from, to);
  const tr = (s: string) => translate(lang, s);
  const wb = new ExcelJS.Workbook();
  const title = (s: string) => `${tr(s)} · ${getShop(ctx).name} · ${from} → ${to}`;
  sheet(
    wb,
    tr('Công trình'),
    title('Dự toán so thực tế, lãi công trình'),
    [tr('Mã'), tr('Công trình'), tr('Trạng thái'), tr('Giá trị hợp đồng'), tr('Chi phí dự toán'), tr('Giá trị thực hiện'), tr('Chi phí thực tế'), tr('Lãi'), tr('% thực hiện'), tr('% kế hoạch'), tr('Trễ')],
    r.projects.map((p) => [p.code, p.name, tr(PROJECT_STATUS_LABELS[p.status]), p.contractValue, p.budgetCost, p.doneValue, p.actualCost, p.profit, p.progress, p.planProgress, p.late ? tr('Trễ') : '']),
    [3, 4, 5, 6, 7],
  );
  sheet(
    wb,
    tr('Công nợ'),
    title('Công nợ'),
    [tr('Loại'), tr('Công trình'), tr('Đối tượng'), tr('Số tiền')],
    r.debts.map((d) => [tr(d.kind === 'client' ? 'Chủ đầu tư còn nợ' : d.kind === 'sub' ? 'Phải trả thầu phụ' : 'Nợ tiền công'), d.projectCode, d.name, d.amount]),
    [3],
  );
  sheet(wb, tr('Dòng tiền'), title('Dòng tiền'), [tr('Ngày'), tr('Thu'), tr('Chi'), tr('Chênh lệch')], r.cashflow.map((c) => [c.day, c.cashIn, c.cashOut, c.cashIn - c.cashOut]), [1, 2, 3]);
  sheet(
    wb,
    tr('Vật tư'),
    title('Vật tư xuất dùng và hao hụt trong kho'),
    [tr('Mã'), tr('Vật tư'), tr('Đơn vị'), tr('Xuất ròng'), tr('Giá trị xuất'), tr('Hao hụt kho'), tr('Giá trị hao hụt')],
    r.materials.map((m) => [m.itemCode, m.itemName, m.unit, m.issuedMilli / 1000, m.issuedValue, m.scrapMilli / 1000, m.scrapValue]),
    [4, 6],
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
