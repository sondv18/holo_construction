// SPDX-License-Identifier: GPL-3.0-or-later
// Tính số liệu của một công trình từ dữ liệu gốc (không lưu số tổng hợp, trừ bản chốt lúc quyết toán):
// khối lượng đã làm, tiến độ kế hoạch so thực tế (BR-C09), dự toán so thực tế theo hạng mục (BR-C32), hao hụt vật tư
// (BR-C14), công nợ chủ đầu tư / thầu phụ / nhân công, dòng tiền, lãi công trình.
import type { CostLineDto, LaborRowDto, MaterialRowDto, MilestoneDto, MoneySummaryDto, PhaseDto, SubcontractDto, TaskDto } from '@construction/shared';
import type { AppContext } from '../../core/context.ts';
import type { Row } from '../../db/database.ts';
import { userName, valueOf } from '../common.ts';
import { shopDay } from '../shop.ts';

const DAY = 86_400_000;
const dayNum = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / DAY;

/** % kế hoạch tới ngày `today` của khoảng [start, end] (tính cả hai đầu). */
export function planPct(start: string, end: string, today: string): number {
  if (today < start) return 0;
  if (today >= end) return 100;
  const total = dayNum(end) - dayNum(start) + 1;
  const gone = dayNum(today) - dayNum(start) + 1;
  return Math.round((gone / total) * 1000) / 10;
}
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
/** Tỷ lệ phần vạn: 5% = 500. */
export const bpOf = (amount: number, bp: number) => Math.round((amount * bp) / 10_000);

export interface Calc {
  phases: PhaseDto[];
  tasks: TaskDto[];
  milestones: MilestoneDto[];
  subcontracts: SubcontractDto[];
  labor: LaborRowDto[];
  materials: MaterialRowDto[];
  costLines: CostLineDto[];
  money: MoneySummaryDto;
  progress: number;
  planProgress: number;
  late: boolean;
}

export function calcProject(ctx: AppContext, p: Row): Calc {
  const today = shopDay(ctx);
  const pid = p.id as string;
  const running = p.status === 'active';
  const crews = new Map(ctx.db.all<Row>('SELECT id, name FROM cn_crews').map((c) => [c.id as string, c.name as string]));
  const done = new Map(ctx.db.all<Row>('SELECT task_id, SUM(qty_milli) AS q FROM cn_progress WHERE project_id = ? GROUP BY task_id', pid).map((r) => [r.task_id as string, r.q as number]));
  const mats = ctx.db.all<Row>(
    `SELECT tm.*, i.code, i.name, i.unit FROM cn_task_materials tm JOIN cn_items i ON i.id = tm.item_id
     WHERE tm.task_id IN (SELECT id FROM cn_tasks WHERE project_id = ?) ORDER BY i.code`,
    pid,
  );

  // ---------- hạng mục
  const tasks: TaskDto[] = ctx.db.all<Row>('SELECT * FROM cn_tasks WHERE project_id = ? ORDER BY sort, code', pid).map((t) => {
    const materials = mats
      .filter((m) => m.task_id === t.id)
      .map((m) => ({ itemId: m.item_id, itemCode: m.code, itemName: m.name, unit: m.unit, perUnitMilli: m.per_unit_milli, stdUnitCost: m.std_unit_cost }));
    const matCost = materials.reduce((s, m) => s + valueOf(m.perUnitMilli, m.stdUnitCost), 0);
    const unitCost = matCost + t.labor_cost + t.sub_cost + t.other_cost;
    const doneMilli = done.get(t.id) ?? 0;
    const progress = pct(doneMilli, t.qty_milli);
    const planProgress = planPct(t.plan_start, t.plan_end, today);
    return {
      id: t.id,
      phaseId: t.phase_id,
      code: t.code,
      name: t.name,
      unit: t.unit,
      qtyMilli: t.qty_milli,
      baseQtyMilli: t.base_qty_milli,
      doneMilli,
      unitPrice: t.unit_price,
      matCost,
      laborCost: t.labor_cost,
      subCost: t.sub_cost,
      otherCost: t.other_cost,
      unitCost,
      value: valueOf(t.qty_milli, t.unit_price),
      budgetCost: valueOf(t.qty_milli, unitCost),
      doneValue: valueOf(doneMilli, t.unit_price),
      progress,
      planProgress,
      planStart: t.plan_start,
      planEnd: t.plan_end,
      late: running && today > t.plan_end && doneMilli < t.qty_milli,
      crewId: t.crew_id ?? null,
      crewName: t.crew_id ? (crews.get(t.crew_id) ?? '') : '',
      origin: t.origin,
      sort: t.sort,
      materials,
    };
  });

  // ---------- giai đoạn
  const phases: PhaseDto[] = ctx.db.all<Row>('SELECT * FROM cn_phases WHERE project_id = ? ORDER BY sort, rowid', pid).map((ph) => {
    const ts = tasks.filter((t) => t.phaseId === ph.id);
    const value = ts.reduce((s, t) => s + t.value, 0);
    const doneValue = ts.reduce((s, t) => s + t.doneValue, 0);
    return {
      id: ph.id,
      name: ph.name,
      sort: ph.sort,
      accepted: !!ph.accepted_at,
      acceptedAt: ph.accepted_at ?? null,
      acceptedBy: userName(ctx, ph.accepted_by),
      participants: ph.participants,
      acceptNote: ph.accept_note,
      value,
      doneValue,
      progress: pct(doneValue, value),
      tasks: ts,
    };
  });
  const contractValue = tasks.reduce((s, t) => s + t.value, 0);
  const doneValue = tasks.reduce((s, t) => s + t.doneValue, 0);
  const budgetCost = tasks.reduce((s, t) => s + t.budgetCost, 0);
  const progress = pct(doneValue, contractValue);
  const planProgress = contractValue > 0 ? Math.round((tasks.reduce((s, t) => s + t.value * t.planProgress, 0) / contractValue) * 10) / 10 : planPct(p.start_day, p.end_day, today);
  const late = running && (tasks.some((t) => t.late) || (today > p.end_day && progress < 100));

  // ---------- chi phí thực tế theo hạng mục
  const byTask = (sql: string) => new Map(ctx.db.all<Row>(sql, pid).map((r) => [(r.task_id as string | null) ?? '', r.s as number]));
  const actMat = byTask("SELECT task_id, -SUM(amount) AS s FROM cn_moves WHERE project_id = ? AND kind IN ('issue','return') GROUP BY task_id");
  const actLabor = byTask('SELECT task_id, SUM(amount) AS s FROM cn_attendance WHERE project_id = ? GROUP BY task_id');
  const actSub = byTask('SELECT s.task_id, SUM(a.amount) AS s FROM cn_sub_accepts a JOIN cn_subcontracts s ON s.id = a.sub_id WHERE s.project_id = ? GROUP BY s.task_id');
  const actOther = byTask('SELECT task_id, SUM(amount) AS s FROM cn_expenses WHERE project_id = ? AND cancelled_at IS NULL GROUP BY task_id');
  const line = (k: string, base: Omit<CostLineDto, 'actualMat' | 'actualLabor' | 'actualSub' | 'actualOther' | 'actual' | 'variance'>): CostLineDto => {
    const actualMat = actMat.get(k) ?? 0;
    const actualLabor = actLabor.get(k) ?? 0;
    const actualSub = actSub.get(k) ?? 0;
    const actualOther = actOther.get(k) ?? 0;
    const actual = actualMat + actualLabor + actualSub + actualOther;
    return { ...base, actualMat, actualLabor, actualSub, actualOther, actual, variance: actual - base.earnedBudget };
  };
  const costLines: CostLineDto[] = tasks.map((t) =>
    line(t.id, {
      taskId: t.id,
      code: t.code,
      name: t.name,
      budgetMat: valueOf(t.qtyMilli, t.matCost),
      budgetLabor: valueOf(t.qtyMilli, t.laborCost),
      budgetSub: valueOf(t.qtyMilli, t.subCost),
      budgetOther: valueOf(t.qtyMilli, t.otherCost),
      budget: t.budgetCost,
      value: t.value,
      doneValue: t.doneValue,
      earnedBudget: valueOf(t.doneMilli, t.unitCost),
    }),
  );
  const general = line('', { taskId: null, code: '', name: 'Chi phí chung (không gắn hạng mục)', budgetMat: 0, budgetLabor: 0, budgetSub: 0, budgetOther: 0, budget: 0, value: 0, doneValue: 0, earnedBudget: 0 });
  if (general.actual !== 0) costLines.push(general);
  const actualCost = costLines.reduce((s, l) => s + l.actual, 0);

  // ---------- vật tư: định mức so xuất ròng, hao hụt
  const issued = new Map(
    ctx.db
      .all<Row>("SELECT item_id, -SUM(qty_milli) AS q, -SUM(amount) AS v FROM cn_moves WHERE project_id = ? AND kind IN ('issue','return') GROUP BY item_id", pid)
      .map((r) => [r.item_id as string, { q: r.q as number, v: r.v as number }]),
  );
  const matMap = new Map<string, MaterialRowDto>();
  const ensure = (id: string, code: string, name: string, unit: string) => {
    let m = matMap.get(id);
    if (!m) {
      m = { itemId: id, itemCode: code, itemName: name, unit, budgetMilli: 0, normDoneMilli: 0, issuedMilli: 0, issuedValue: 0, lossMilli: 0, lossPct: 0, overBudget: false };
      matMap.set(id, m);
    }
    return m;
  };
  for (const t of tasks)
    for (const m of t.materials) {
      const r = ensure(m.itemId, m.itemCode, m.itemName, m.unit);
      r.budgetMilli += Math.round((m.perUnitMilli * t.qtyMilli) / 1000);
      r.normDoneMilli += Math.round((m.perUnitMilli * t.doneMilli) / 1000);
    }
  if (issued.size) {
    const items = ctx.db.all<Row>(`SELECT id, code, name, unit FROM cn_items WHERE id IN (${[...issued.keys()].map(() => '?').join(',')})`, ...issued.keys());
    for (const i of items) {
      const r = ensure(i.id, i.code, i.name, i.unit);
      r.issuedMilli = issued.get(i.id)!.q;
      r.issuedValue = issued.get(i.id)!.v;
    }
  }
  const materials = [...matMap.values()].map((m) => ({
    ...m,
    lossMilli: m.issuedMilli - m.normDoneMilli,
    lossPct: m.normDoneMilli > 0 ? pct(m.issuedMilli - m.normDoneMilli, m.normDoneMilli) : 0,
    overBudget: m.issuedMilli > m.budgetMilli,
  }));
  materials.sort((a, b) => a.itemCode.localeCompare(b.itemCode));

  // ---------- thu tiền, mốc thanh toán, giữ lại bảo hành
  const released = !!p.retention_released_at;
  const recv = ctx.db.get<Row>("SELECT COALESCE(SUM(CASE WHEN kind = 'payment' THEN amount ELSE -amount END), 0) AS s FROM cn_receipts WHERE project_id = ?", pid)!.s as number;
  let pool = recv;
  const accepted = new Map(phases.map((ph) => [ph.id, ph]));
  const milestones: MilestoneDto[] = ctx.db.all<Row>('SELECT * FROM cn_milestones WHERE project_id = ? ORDER BY sort, rowid', pid).map((m) => {
    const ph = m.phase_id ? accepted.get(m.phase_id) : undefined;
    const net = m.amount - (m.billed_at ? m.retention : bpOf(m.amount, p.retention_bp));
    let status: MilestoneDto['status'];
    if (m.billed_at) {
      const take = Math.min(pool, net);
      pool -= take;
      status = take >= net ? 'paid' : 'billed';
    } else {
      const open = p.status === 'active' || p.status === 'completed' || p.status === 'settled';
      status = open && (!m.phase_id || ph?.accepted) ? 'ready' : 'waiting';
    }
    return {
      id: m.id,
      name: m.name,
      amount: m.amount,
      phaseId: m.phase_id ?? null,
      phaseName: ph?.name ?? '',
      dueDay: m.due_day ?? null,
      sort: m.sort,
      status,
      billedAt: m.billed_at ?? null,
      retention: m.billed_at ? m.retention : bpOf(m.amount, p.retention_bp),
      net,
      overdue: !!m.due_day && m.due_day < today && status !== 'paid',
    };
  });
  const billedRows = milestones.filter((m) => m.billedAt);
  const billed = billedRows.reduce((s, m) => s + m.amount, 0);
  const retentionHeld = billedRows.reduce((s, m) => s + m.retention, 0);
  const receivable = billed - (released ? 0 : retentionHeld) - recv;

  // ---------- thầu phụ
  const subcontracts: SubcontractDto[] = ctx.db
    .all<Row>('SELECT s.*, t.name AS task_name FROM cn_subcontracts s LEFT JOIN cn_tasks t ON t.id = s.task_id WHERE s.project_id = ? ORDER BY s.created_at', pid)
    .map((s) => {
      const accepts = ctx.db.all<Row>('SELECT * FROM cn_sub_accepts WHERE sub_id = ? ORDER BY created_at', s.id);
      const pays = ctx.db.all<Row>('SELECT * FROM cn_sub_payments WHERE sub_id = ? ORDER BY created_at', s.id);
      const acc = accepts.reduce((x, a) => x + (a.amount as number), 0);
      const paid = pays.reduce((x, a) => x + (a.amount as number), 0);
      const hold = bpOf(acc, s.retention_bp);
      return {
        id: s.id,
        code: s.code,
        partner: s.partner,
        phone: s.phone,
        scope: s.scope,
        taskId: s.task_id ?? null,
        taskName: s.task_name ?? '',
        value: s.value,
        retentionBp: s.retention_bp,
        accepted: acc,
        retentionHeld: hold,
        paid,
        payable: acc - (released ? 0 : hold) - paid,
        retentionReleased: released,
        accepts: accepts.map((a) => ({ id: a.id, day: a.day, amount: a.amount, note: a.note, user: userName(ctx, a.user_id), createdAt: a.created_at })),
        payments: pays.map((a) => ({ id: a.id, amount: a.amount, method: a.method, note: a.note, user: userName(ctx, a.user_id), createdAt: a.created_at })),
      };
    });
  const subPayable = subcontracts.reduce((s, x) => s + x.payable, 0);

  // ---------- nhân công: công đã chấm, đã trả, còn nợ theo người
  const labor: LaborRowDto[] = ctx.db
    .all<Row>(
      `SELECT w.id, w.code, w.name, c.name AS crew_name,
         COALESCE((SELECT SUM(units_milli) FROM cn_attendance a WHERE a.worker_id = w.id AND a.project_id = ?), 0) AS units,
         COALESCE((SELECT SUM(amount) FROM cn_attendance a WHERE a.worker_id = w.id AND a.project_id = ?), 0) AS amount,
         COALESCE((SELECT SUM(amount) FROM cn_wage_payments x WHERE x.worker_id = w.id AND x.project_id = ?), 0) AS paid
       FROM cn_workers w LEFT JOIN cn_crews c ON c.id = w.crew_id
       WHERE w.id IN (SELECT worker_id FROM cn_attendance WHERE project_id = ? UNION SELECT worker_id FROM cn_wage_payments WHERE project_id = ?)
       ORDER BY c.code, w.name`,
      pid,
      pid,
      pid,
      pid,
      pid,
    )
    .map((r) => ({ workerId: r.id, workerCode: r.code, workerName: r.name, crewName: r.crew_name ?? '', unitsMilli: r.units, amount: r.amount, paid: r.paid, due: r.amount - r.paid }));
  const laborDue = labor.reduce((s, l) => s + l.due, 0);

  // ---------- dòng tiền: thu ròng; chi = thầu phụ + trả công + chi phí khác + vật tư xuất dùng (giá lô)
  const one = (sql: string) => ctx.db.get<Row>(sql, pid)!.s as number;
  const paidSubs = one('SELECT COALESCE(SUM(x.amount), 0) AS s FROM cn_sub_payments x JOIN cn_subcontracts s ON s.id = x.sub_id WHERE s.project_id = ?');
  const paidWages = one('SELECT COALESCE(SUM(amount), 0) AS s FROM cn_wage_payments WHERE project_id = ?');
  const paidExp = one('SELECT COALESCE(SUM(amount), 0) AS s FROM cn_expenses WHERE project_id = ? AND cancelled_at IS NULL');
  const matOut = [...issued.values()].reduce((s, x) => s + x.v, 0);
  const cashOut = paidSubs + paidWages + paidExp + matOut;

  const money: MoneySummaryDto = {
    contractValue,
    baseValue: p.status === 'draft' ? contractValue : p.base_value,
    changeValue: p.status === 'draft' ? 0 : contractValue - p.base_value,
    budgetCost,
    doneValue,
    actualCost,
    profit: doneValue - actualCost,
    expectedProfit: contractValue - budgetCost,
    billed,
    retentionHeld,
    retentionReleased: released,
    received: recv,
    receivable,
    subPayable,
    laborDue,
    cashIn: recv,
    cashOut,
    netCash: recv - cashOut,
  };
  return { phases, tasks, milestones, subcontracts, labor, materials, costLines, money, progress, planProgress, late };
}
