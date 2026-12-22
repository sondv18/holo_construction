// SPDX-License-Identifier: GPL-3.0-or-later
// Công trình: thông tin, dự toán (giai đoạn, hạng mục, định mức vật tư), mốc thanh toán, vòng đời
// draft → active (khởi công, chốt dự toán) → completed (bàn giao) → settled (quyết toán); cancelled.
// Xem docs/02-dac-ta.md A3, A4, A9 (BR-C06..C09, C27, C28).
import type { z } from 'zod';
import type {
  CompleteInput,
  MilestoneInput,
  PhaseInput,
  ProjectDetailDto,
  ProjectDto,
  ProjectEditInput,
  ProjectInput,
  ProjectQuery,
  ProjectRowDto,
  SettleInput,
  TaskInput,
  TaskPlanInput,
} from '@construction/shared';
import { roleCan } from '@construction/shared';
import type { Actor, AppContext } from '../../core/context.ts';
import type { Param, Row } from '../../db/database.ts';
import { badRequest, conflict, notFound } from '../../core/errors.ts';
import { uuidv7 } from '../../core/ids.ts';
import { requirePerm } from '../perm.ts';
import { shopDay } from '../shop.ts';
import { genCode, nextDailySeq, userName } from '../common.ts';
import { calcProject, type Calc } from './calc.ts';
import { listChanges } from './changes.ts';
import { siteLists } from './site.ts';
import { moneyLists } from './money.ts';

export function requireProject(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>('SELECT * FROM cn_projects WHERE id = ?', id);
  if (!r) throw notFound('Công trình');
  return r;
}

/** Ghi diễn biến công trình (màn chi tiết, tab Lịch sử). */
export function eventTx(ctx: AppContext, actor: Actor | null, projectId: string, kind: string, o: { detail?: string; reason?: string; amount?: number } = {}): void {
  ctx.db.run(
    'INSERT INTO cn_project_events(id, project_id, kind, detail, reason, amount, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)',
    uuidv7(),
    projectId,
    kind,
    o.detail ?? '',
    o.reason ?? '',
    o.amount ?? 0,
    actor?.userId ?? null,
    ctx.now(),
  );
}

/** Các thao tác hiện trường / chi phí chỉ khi công trình đang thi công. */
export function requireRunning(p: Row): void {
  if (p.status !== 'active') throw conflict('NOT_RUNNING', p.status === 'draft' ? 'Công trình chưa khởi công' : 'Công trình không còn đang thi công');
}
/** Sau quyết toán / hủy: khóa số liệu chi phí. */
export function requireNotLocked(p: Row): void {
  if (p.status === 'settled') throw conflict('LOCKED', 'Công trình đã quyết toán, số liệu đã khóa');
  if (p.status === 'cancelled') throw conflict('CANCELLED', 'Công trình đã hủy');
}
function requireDraft(p: Row): void {
  if (p.status !== 'draft') throw conflict('BUDGET_LOCKED', 'Dự toán đã chốt khi khởi công; thay đổi khối lượng, đơn giá phải qua phát sinh được duyệt');
}

function projectDto(ctx: AppContext, r: Row, c: Calc): ProjectDto {
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    clientName: r.client_name,
    clientPhone: r.client_phone,
    address: r.address,
    contractNo: r.contract_no,
    status: r.status,
    startDay: r.start_day,
    endDay: r.end_day,
    retentionBp: r.retention_bp,
    warrantyMonths: r.warranty_months,
    warrantyUntil: r.warranty_until ?? null,
    managerName: r.manager_name,
    note: r.note,
    progress: c.progress,
    planProgress: c.planProgress,
    late: c.late,
    startedAt: r.started_at ?? null,
    completedAt: r.completed_at ?? null,
    settledAt: r.settled_at ?? null,
    cancelledAt: r.cancelled_at ?? null,
    cancelReason: r.cancel_reason,
    settleNote: r.settle_note,
    createdAt: r.created_at,
    money: c.money,
  };
}

export function getProject(ctx: AppContext, actor: Actor, id: string): ProjectDetailDto {
  requirePerm(actor, 'project.view');
  const r = requireProject(ctx, id);
  const c = calcProject(ctx, r);
  const canCost = roleCan(actor.role, 'cost.view');
  const site = siteLists(ctx, id);
  const money = moneyLists(ctx, id);
  const detail: ProjectDetailDto = {
    project: projectDto(ctx, r, c),
    phases: c.phases,
    milestones: c.milestones,
    changes: listChanges(ctx, id),
    progress: site.progress,
    diaries: site.diaries,
    photos: site.photos,
    subcontracts: c.subcontracts,
    expenses: money.expenses,
    receipts: money.receipts,
    labor: c.labor,
    materials: c.materials,
    costLines: c.costLines,
    events: ctx.db
      .all<Row>('SELECT * FROM cn_project_events WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 300', id)
      .map((e) => ({ id: e.id, kind: e.kind, detail: e.detail, reason: e.reason, amount: e.amount, user: userName(ctx, e.user_id), createdAt: e.created_at })),
  };
  // Người không có quyền xem chi phí (đội trưởng, kỹ thuật, thủ kho) không thấy giá vốn, lãi, công nợ
  if (!canCost) {
    detail.costLines = [];
    detail.project.money = { ...detail.project.money, budgetCost: 0, actualCost: 0, profit: 0, expectedProfit: 0, subPayable: 0, laborDue: 0, cashOut: 0, netCash: 0 };
    detail.labor = detail.labor.map((l) => ({ ...l, amount: 0, paid: 0, due: 0 }));
  }
  return detail;
}

export function listProjects(ctx: AppContext, actor: Actor, q: z.infer<typeof ProjectQuery>): ProjectRowDto[] {
  requirePerm(actor, 'project.view');
  const where: string[] = [];
  const args: Param[] = [];
  if (q.status === 'open') where.push("p.status IN ('draft','active','completed')");
  else if (q.status !== 'all') {
    where.push('p.status = ?');
    args.push(q.status);
  }
  if (q.q) {
    where.push('(p.code LIKE ? OR p.name LIKE ? OR p.client_name LIKE ? OR p.client_phone LIKE ? OR p.address LIKE ?)');
    args.push(...Array<string>(5).fill(`%${q.q}%`));
  }
  const rows = ctx.db.all<Row>(`SELECT p.* FROM cn_projects p ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.created_at DESC LIMIT ?`, ...args, q.limit);
  const out = rows.map((r) => {
    const c = calcProject(ctx, r);
    return {
      id: r.id,
      code: r.code,
      name: r.name,
      clientName: r.client_name,
      status: r.status,
      startDay: r.start_day,
      endDay: r.end_day,
      contractValue: c.money.contractValue,
      progress: c.progress,
      planProgress: c.planProgress,
      late: c.late,
      receivable: c.money.receivable,
      pendingChanges: ctx.db.get<Row>("SELECT COUNT(*) AS n FROM cn_changes WHERE project_id = ? AND status = 'pending'", r.id)!.n as number,
    } satisfies ProjectRowDto;
  });
  return q.late ? out.filter((r) => r.late) : out;
}

function checkDays(start: string, end: string): void {
  if (end < start) throw badRequest('Ngày kết thúc phải sau ngày bắt đầu');
}

export function createProject(ctx: AppContext, actor: Actor, i: z.infer<typeof ProjectInput>): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  checkDays(i.startDay, i.endDay);
  let id = '';
  ctx.db.tx(() => {
    const dup = ctx.db.get<Row>('SELECT id FROM cn_projects WHERE client_key = ?', i.clientKey);
    if (dup) {
      id = dup.id;
      return;
    }
    id = uuidv7();
    const day = shopDay(ctx);
    const now = ctx.now();
    const code = genCode('CT', day, nextDailySeq(ctx, 'project', day));
    ctx.db.run(
      `INSERT INTO cn_projects(id, code, client_key, name, client_name, client_phone, address, contract_no, status, start_day, end_day, retention_bp,
        warranty_months, manager_name, note, created_by, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      id,
      code,
      i.clientKey,
      i.name,
      i.clientName,
      i.clientPhone,
      i.address,
      i.contractNo,
      'draft',
      i.startDay,
      i.endDay,
      i.retentionBp,
      i.warrantyMonths,
      i.managerName,
      i.note,
      actor.userId,
      now,
      now,
    );
    // Giai đoạn mặc định để bắt đầu nhập dự toán ngay
    ctx.db.run('INSERT INTO cn_phases(id, project_id, name, sort) VALUES (?,?,?,?)', uuidv7(), id, 'Giai đoạn 1', 10);
    eventTx(ctx, actor, id, 'create', { detail: i.name });
    ctx.audit(actor, 'project.create', 'project', id, { code, name: i.name });
  });
  ctx.notify('project');
  return getProject(ctx, actor, id);
}

export function editProject(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof ProjectEditInput>): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  checkDays(i.startDay, i.endDay);
  ctx.db.tx(() => {
    const p = requireProject(ctx, id);
    requireNotLocked(p);
    if (p.status !== 'draft' && !i.reason) throw badRequest('Công trình đã khởi công: nhập lý do sửa');
    if (p.status !== 'draft' && i.retentionBp !== p.retention_bp && ctx.db.get('SELECT 1 FROM cn_milestones WHERE project_id = ? AND billed_at IS NOT NULL', id))
      throw conflict('BILLED', 'Đã đề nghị thanh toán, không đổi được tỷ lệ giữ lại');
    ctx.db.run(
      `UPDATE cn_projects SET name = ?, client_name = ?, client_phone = ?, address = ?, contract_no = ?, start_day = ?, end_day = ?, retention_bp = ?,
        warranty_months = ?, manager_name = ?, note = ?, updated_at = ? WHERE id = ?`,
      i.name,
      i.clientName,
      i.clientPhone,
      i.address,
      i.contractNo,
      i.startDay,
      i.endDay,
      i.retentionBp,
      i.warrantyMonths,
      i.managerName,
      i.note,
      ctx.now(),
      id,
    );
    eventTx(ctx, actor, id, 'edit', { reason: i.reason, detail: `${p.start_day}→${i.startDay}, ${p.end_day}→${i.endDay}` });
    if (p.status !== 'draft') ctx.audit(actor, 'project.edit', 'project', id, { code: p.code, reason: i.reason, before: { end: p.end_day, retention: p.retention_bp }, after: { end: i.endDay, retention: i.retentionBp } });
  });
  ctx.notify('project');
  return getProject(ctx, actor, id);
}

// ---------------------------------------------------------------- dự toán: giai đoạn, hạng mục (chỉ khi lập dự toán)

export function savePhase(ctx: AppContext, actor: Actor, projectId: string, phaseId: string | null, i: z.infer<typeof PhaseInput>): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    const p = requireProject(ctx, projectId);
    requireNotLocked(p);
    if (phaseId) {
      if (!ctx.db.get('SELECT 1 FROM cn_phases WHERE id = ? AND project_id = ?', phaseId, projectId)) throw notFound('Giai đoạn');
      ctx.db.run('UPDATE cn_phases SET name = ?, sort = ? WHERE id = ?', i.name, i.sort, phaseId);
    } else {
      // Thêm giai đoạn sau khởi công: được (để đặt hạng mục phát sinh), dự toán vẫn chỉ đổi qua phát sinh
      ctx.db.run('INSERT INTO cn_phases(id, project_id, name, sort) VALUES (?,?,?,?)', uuidv7(), projectId, i.name, i.sort);
    }
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

export function deletePhase(ctx: AppContext, actor: Actor, projectId: string, phaseId: string): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    requireDraft(requireProject(ctx, projectId));
    if (ctx.db.get('SELECT 1 FROM cn_tasks WHERE phase_id = ?', phaseId)) throw conflict('HAS_TASKS', 'Giai đoạn còn hạng mục, chuyển hoặc xóa hạng mục trước');
    if (ctx.db.get('SELECT 1 FROM cn_milestones WHERE phase_id = ?', phaseId)) throw conflict('HAS_MILESTONE', 'Giai đoạn đang gắn với mốc thanh toán');
    ctx.db.run('DELETE FROM cn_phases WHERE id = ? AND project_id = ?', phaseId, projectId);
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

/** Ghi hạng mục + định mức vật tư (đơn giá vật tư chốt theo đơn giá dự toán của vật tư lúc ghi). Gọi trong transaction. */
export function writeTaskTx(ctx: AppContext, projectId: string, taskId: string | null, i: z.infer<typeof TaskInput>, origin: 'base' | 'change' = 'base', changeId: string | null = null): string {
  checkDays(i.planStart, i.planEnd);
  const ph = ctx.db.get<Row>('SELECT * FROM cn_phases WHERE id = ? AND project_id = ?', i.phaseId, projectId);
  if (!ph) throw badRequest('Giai đoạn không thuộc công trình');
  if (ph.accepted_at) throw conflict('PHASE_ACCEPTED', `Giai đoạn ${ph.name} đã nghiệm thu, không thêm hạng mục`);
  const tid = taskId ?? uuidv7();
  if (ctx.db.get('SELECT 1 FROM cn_tasks WHERE project_id = ? AND code = ? COLLATE NOCASE AND id <> ?', projectId, i.code, tid)) throw conflict('DUPLICATE', `Đã có hạng mục mã ${i.code}`);
  if (i.crewId && !ctx.db.get('SELECT 1 FROM cn_crews WHERE id = ? AND active = 1', i.crewId)) throw badRequest('Đội không tồn tại hoặc đã ngừng');
  const ids = new Set<string>();
  for (const m of i.materials) {
    if (ids.has(m.itemId)) throw badRequest('Một vật tư chỉ khai một dòng định mức');
    ids.add(m.itemId);
  }
  if (taskId) {
    ctx.db.run(
      `UPDATE cn_tasks SET phase_id = ?, code = ?, name = ?, unit = ?, qty_milli = ?, unit_price = ?, labor_cost = ?, sub_cost = ?, other_cost = ?,
        plan_start = ?, plan_end = ?, crew_id = ?, sort = ? WHERE id = ?`,
      i.phaseId,
      i.code,
      i.name,
      i.unit,
      i.qtyMilli,
      i.unitPrice,
      i.laborCost,
      i.subCost,
      i.otherCost,
      i.planStart,
      i.planEnd,
      i.crewId,
      i.sort,
      taskId,
    );
    ctx.db.run('DELETE FROM cn_task_materials WHERE task_id = ?', taskId);
  } else {
    ctx.db.run(
      `INSERT INTO cn_tasks(id, project_id, phase_id, code, name, unit, qty_milli, base_qty_milli, unit_price, labor_cost, sub_cost, other_cost, plan_start,
        plan_end, crew_id, origin, change_id, sort) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      tid,
      projectId,
      i.phaseId,
      i.code,
      i.name,
      i.unit,
      i.qtyMilli,
      origin === 'base' ? i.qtyMilli : 0,
      i.unitPrice,
      i.laborCost,
      i.subCost,
      i.otherCost,
      i.planStart,
      i.planEnd,
      i.crewId,
      origin,
      changeId,
      i.sort,
    );
  }
  for (const m of i.materials) {
    const item = ctx.db.get<Row>('SELECT std_cost FROM cn_items WHERE id = ?', m.itemId);
    if (!item) throw badRequest('Vật tư không tồn tại');
    ctx.db.run('INSERT INTO cn_task_materials(task_id, item_id, per_unit_milli, std_unit_cost) VALUES (?,?,?,?)', tid, m.itemId, m.perUnitMilli, item.std_cost);
  }
  return tid;
}

export function saveTask(ctx: AppContext, actor: Actor, projectId: string, taskId: string | null, i: z.infer<typeof TaskInput>): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    const p = requireProject(ctx, projectId);
    requireDraft(p);
    if (taskId && !ctx.db.get('SELECT 1 FROM cn_tasks WHERE id = ? AND project_id = ?', taskId, projectId)) throw notFound('Hạng mục');
    writeTaskTx(ctx, projectId, taskId, i);
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

export function deleteTask(ctx: AppContext, actor: Actor, projectId: string, taskId: string): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    requireDraft(requireProject(ctx, projectId));
    ctx.db.run('DELETE FROM cn_task_materials WHERE task_id = ?', taskId);
    ctx.db.run('DELETE FROM cn_tasks WHERE id = ? AND project_id = ?', taskId, projectId);
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

/** Sau khởi công: đổi kế hoạch tiến độ / phân đội của hạng mục, bắt buộc lý do (BR-C09). */
export function planTask(ctx: AppContext, actor: Actor, projectId: string, taskId: string, i: z.infer<typeof TaskPlanInput>): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  checkDays(i.planStart, i.planEnd);
  ctx.db.tx(() => {
    const p = requireProject(ctx, projectId);
    requireNotLocked(p);
    const t = ctx.db.get<Row>('SELECT * FROM cn_tasks WHERE id = ? AND project_id = ?', taskId, projectId);
    if (!t) throw notFound('Hạng mục');
    if (p.status !== 'draft' && !i.reason) throw badRequest('Nhập lý do đổi kế hoạch');
    if (i.crewId && !ctx.db.get('SELECT 1 FROM cn_crews WHERE id = ? AND active = 1', i.crewId)) throw badRequest('Đội không tồn tại hoặc đã ngừng');
    ctx.db.run('UPDATE cn_tasks SET plan_start = ?, plan_end = ?, crew_id = ? WHERE id = ?', i.planStart, i.planEnd, i.crewId, taskId);
    eventTx(ctx, actor, projectId, 'task_plan', { detail: `${t.code}: ${t.plan_start}…${t.plan_end} → ${i.planStart}…${i.planEnd}`, reason: i.reason });
    if (p.status !== 'draft') ctx.audit(actor, 'task.plan', 'task', taskId, { code: t.code, from: `${t.plan_start}…${t.plan_end}`, reason: i.reason });
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

// ---------------------------------------------------------------- mốc thanh toán (BR-C08)

function checkMilestoneTotal(ctx: AppContext, p: Row, exceptId: string | null, amount: number): void {
  const others = ctx.db.get<Row>('SELECT COALESCE(SUM(amount), 0) AS s FROM cn_milestones WHERE project_id = ? AND id <> ?', p.id, exceptId ?? '')!.s as number;
  const contract = calcProject(ctx, p).money.contractValue;
  if (others + amount > contract) throw conflict('OVER_CONTRACT', `Tổng các mốc (${others + amount}) vượt giá trị hợp đồng (${contract})`);
}

export function saveMilestone(ctx: AppContext, actor: Actor, projectId: string, mid: string | null, i: z.infer<typeof MilestoneInput>): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    const p = requireProject(ctx, projectId);
    requireNotLocked(p);
    if (i.phaseId && !ctx.db.get('SELECT 1 FROM cn_phases WHERE id = ? AND project_id = ?', i.phaseId, projectId)) throw badRequest('Giai đoạn không thuộc công trình');
    if (mid) {
      const m = ctx.db.get<Row>('SELECT * FROM cn_milestones WHERE id = ? AND project_id = ?', mid, projectId);
      if (!m) throw notFound('Mốc thanh toán');
      if (m.billed_at) throw conflict('BILLED', 'Mốc đã đề nghị thanh toán, không sửa được');
      checkMilestoneTotal(ctx, p, mid, i.amount);
      ctx.db.run('UPDATE cn_milestones SET name = ?, amount = ?, phase_id = ?, due_day = ?, sort = ? WHERE id = ?', i.name, i.amount, i.phaseId, i.dueDay, i.sort, mid);
      if (p.status !== 'draft') ctx.audit(actor, 'milestone.update', 'milestone', mid, { name: i.name, before: m.amount, amount: i.amount });
    } else {
      checkMilestoneTotal(ctx, p, null, i.amount);
      ctx.db.run('INSERT INTO cn_milestones(id, project_id, name, amount, phase_id, due_day, sort) VALUES (?,?,?,?,?,?,?)', uuidv7(), projectId, i.name, i.amount, i.phaseId, i.dueDay, i.sort);
    }
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

export function deleteMilestone(ctx: AppContext, actor: Actor, projectId: string, mid: string): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    requireNotLocked(requireProject(ctx, projectId));
    const m = ctx.db.get<Row>('SELECT * FROM cn_milestones WHERE id = ? AND project_id = ?', mid, projectId);
    if (!m) throw notFound('Mốc thanh toán');
    if (m.billed_at) throw conflict('BILLED', 'Mốc đã đề nghị thanh toán, không xóa được');
    ctx.db.run('DELETE FROM cn_milestones WHERE id = ?', mid);
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

// ---------------------------------------------------------------- vòng đời

/** Khởi công: cần ít nhất một hạng mục; chốt dự toán gốc (BR-C07). */
export function startProject(ctx: AppContext, actor: Actor, id: string): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    const p = requireProject(ctx, id);
    if (p.status === 'active') return;
    requireDraft(p);
    if (!ctx.db.get('SELECT 1 FROM cn_tasks WHERE project_id = ?', id)) throw conflict('NO_TASKS', 'Chưa có hạng mục dự toán');
    const c = calcProject(ctx, p);
    ctx.db.run('UPDATE cn_tasks SET base_qty_milli = qty_milli WHERE project_id = ?', id);
    ctx.db.run("UPDATE cn_projects SET status = 'active', base_value = ?, base_cost = ?, started_at = ?, updated_at = ? WHERE id = ?", c.money.contractValue, c.money.budgetCost, ctx.now(), ctx.now(), id);
    eventTx(ctx, actor, id, 'start', { amount: c.money.contractValue, detail: `${c.tasks.length} hạng mục` });
    ctx.audit(actor, 'project.start', 'project', id, { code: p.code, amount: c.money.contractValue, std: c.money.budgetCost });
  });
  ctx.notify('project');
  return getProject(ctx, actor, id);
}

/** Bàn giao: mọi giai đoạn có hạng mục đã nghiệm thu; bắt đầu tính hạn bảo hành (BR-C27). */
export function completeProject(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof CompleteInput>): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    const p = requireProject(ctx, id);
    if (p.status === 'completed') return;
    requireRunning(p);
    const open = ctx.db.all<Row>('SELECT name FROM cn_phases ph WHERE project_id = ? AND accepted_at IS NULL AND EXISTS (SELECT 1 FROM cn_tasks t WHERE t.phase_id = ph.id)', id);
    if (open.length) throw conflict('PHASES_OPEN', `Còn giai đoạn chưa nghiệm thu: ${open.map((o) => o.name).join(', ')}`, open.map((o) => o.name));
    if (ctx.db.get("SELECT 1 FROM cn_changes WHERE project_id = ? AND status = 'pending'", id) && !i.reason) throw conflict('CHANGES_PENDING', 'Còn phát sinh chờ duyệt: duyệt / từ chối trước hoặc nhập lý do');
    const now = ctx.now();
    const d = new Date(now);
    d.setMonth(d.getMonth() + (p.warranty_months as number));
    ctx.db.run("UPDATE cn_projects SET status = 'completed', completed_at = ?, warranty_until = ?, updated_at = ? WHERE id = ?", now, d.getTime(), now, id);
    eventTx(ctx, actor, id, 'complete', { reason: i.reason });
    ctx.audit(actor, 'project.complete', 'project', id, { code: p.code, reason: i.reason });
  });
  ctx.notify('project');
  return getProject(ctx, actor, id);
}

/** Quyết toán: chỉ sau bàn giao; còn công nợ phải có lý do; chốt số liệu, khóa chi phí (BR-C28). */
export function settleProject(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof SettleInput>): ProjectDetailDto {
  requirePerm(actor, 'project.settle');
  ctx.db.tx(() => {
    const p = requireProject(ctx, id);
    if (p.status === 'settled') return;
    if (p.status !== 'completed') throw conflict('NOT_COMPLETED', 'Chỉ quyết toán công trình đã bàn giao');
    const c = calcProject(ctx, p);
    const unbilled = c.milestones.filter((m) => !m.billedAt).length;
    const open = c.money.receivable > 0 || c.money.subPayable > 0 || c.money.laborDue > 0 || unbilled > 0;
    if (open && !i.reason)
      throw conflict('OPEN_BALANCES', 'Còn công nợ hoặc mốc chưa đề nghị thanh toán: nhập lý do để quyết toán', {
        receivable: c.money.receivable,
        subPayable: c.money.subPayable,
        laborDue: c.money.laborDue,
        unbilled,
      });
    ctx.db.run("UPDATE cn_projects SET status = 'settled', settled_at = ?, settle_json = ?, settle_note = ?, updated_at = ? WHERE id = ?", ctx.now(), JSON.stringify(c.money), i.reason, ctx.now(), id);
    eventTx(ctx, actor, id, 'settle', { amount: c.money.profit, reason: i.reason, detail: `${c.money.doneValue} − ${c.money.actualCost}` });
    ctx.audit(actor, 'project.settle', 'project', id, { code: p.code, amount: c.money.doneValue, actual: c.money.actualCost, variance: c.money.profit, reason: i.reason });
  });
  ctx.notify('project', 'money');
  return getProject(ctx, actor, id);
}

/** Hủy: lý do; chưa đề nghị / thu tiền, vật tư đã xuất phải trả về kho trước (BR-C27). */
export function cancelProject(ctx: AppContext, actor: Actor, id: string, reason: string): ProjectDetailDto {
  requirePerm(actor, 'project.manage');
  ctx.db.tx(() => {
    const p = requireProject(ctx, id);
    if (p.status === 'cancelled') return;
    if (p.status !== 'draft' && p.status !== 'active') throw conflict('NOT_CANCELLABLE', 'Công trình đã bàn giao, không hủy được');
    if (ctx.db.get('SELECT 1 FROM cn_receipts WHERE project_id = ?', id) || ctx.db.get('SELECT 1 FROM cn_milestones WHERE project_id = ? AND billed_at IS NOT NULL', id))
      throw conflict('HAS_MONEY', 'Đã đề nghị thanh toán hoặc thu tiền, không hủy được');
    const net = ctx.db.get<Row>("SELECT COALESCE(-SUM(qty_milli), 0) AS q FROM cn_moves WHERE project_id = ? AND kind IN ('issue','return')", id)!.q as number;
    if (net > 0) throw conflict('MATERIALS_OUT', 'Còn vật tư đã xuất ở công trình: trả về kho trước khi hủy');
    ctx.db.run("UPDATE cn_projects SET status = 'cancelled', cancelled_at = ?, cancel_reason = ?, updated_at = ? WHERE id = ?", ctx.now(), reason, ctx.now(), id);
    ctx.db.run("UPDATE cn_changes SET status = 'rejected', decided_at = ?, decide_note = ? WHERE project_id = ? AND status = 'pending'", ctx.now(), reason, id);
    eventTx(ctx, actor, id, 'cancel', { reason });
    ctx.audit(actor, 'project.cancel', 'project', id, { code: p.code, reason });
  });
  ctx.notify('project');
  return getProject(ctx, actor, id);
}
