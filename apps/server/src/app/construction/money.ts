// SPDX-License-Identifier: GPL-3.0-or-later
// Nguồn lực và tiền của công trình (docs/02-dac-ta.md A7, A8):
//   vật tư: xuất theo lô cho công trình / hạng mục, vượt định mức phải có lý do (BR-C12), trả về đúng lô (BR-C13);
//   nhân công: chấm công (BR-C10, C11), trả công (BR-C23);
//   thầu phụ: hợp đồng, nghiệm thu khối lượng (BR-C20), thanh toán trừ giữ lại (BR-C21);
//   chi phí khác (BR-C22); đề nghị thanh toán mốc (BR-C24), thu / hoàn tiền (BR-C25), giải tỏa giữ lại bảo hành (BR-C26).
import type { z } from 'zod';
import type {
  AttendanceInput,
  AttendanceQuery,
  AttendanceRowDto,
  BillInput,
  ExpenseDto,
  ExpenseInput,
  IssueInput,
  ProjectDetailDto,
  ProjectReceiptInput,
  ReceiptRowDto,
  ReleaseRetentionInput,
  ReturnInput,
  SubAcceptInput,
  SubcontractInput,
  SubPayInput,
  WagePayInput,
} from '@construction/shared';
import { roleCan } from '@construction/shared';
import type { Actor, AppContext } from '../../core/context.ts';
import type { Param, Row } from '../../db/database.ts';
import { badRequest, conflict, notFound } from '../../core/errors.ts';
import { uuidv7 } from '../../core/ids.ts';
import { requireAny, requirePerm } from '../perm.ts';
import { shopDay } from '../shop.ts';
import { genCode, nextDailySeq, userName } from '../common.ts';
import { bpOf, calcProject } from './calc.ts';
import { eventTx, getProject, requireNotLocked, requireProject, requireRunning } from './projects.ts';
import { moveLotTx, pickLots, requireItem } from './stock.ts';

const MAX_UNITS_PER_DAY = 1500; // 1,5 công / người / ngày (cộng mọi công trình)

export function moneyLists(ctx: AppContext, projectId: string): { expenses: ExpenseDto[]; receipts: ReceiptRowDto[] } {
  return {
    expenses: ctx.db
      .all<Row>('SELECT e.*, t.name AS task_name FROM cn_expenses e LEFT JOIN cn_tasks t ON t.id = e.task_id WHERE e.project_id = ? ORDER BY e.day DESC, e.created_at DESC', projectId)
      .map((r) => ({
        id: r.id,
        kind: r.kind,
        taskId: r.task_id ?? null,
        taskName: r.task_name ?? '',
        payee: r.payee,
        amount: r.amount,
        method: r.method,
        day: r.day,
        note: r.note,
        cancelled: !!r.cancelled_at,
        cancelReason: r.cancel_reason,
        user: userName(ctx, r.user_id),
        createdAt: r.created_at,
      })),
    receipts: ctx.db
      .all<Row>('SELECT * FROM cn_receipts WHERE project_id = ? ORDER BY created_at DESC', projectId)
      .map((r) => ({ id: r.id, kind: r.kind, method: r.method, amount: r.amount, ref: r.ref, reason: r.reason, user: userName(ctx, r.user_id), createdAt: r.created_at })),
  };
}

function requireTaskOf(ctx: AppContext, projectId: string, taskId: string | null): Row | null {
  if (!taskId) return null;
  const t = ctx.db.get<Row>('SELECT * FROM cn_tasks WHERE id = ? AND project_id = ?', taskId, projectId);
  if (!t) throw badRequest('Hạng mục không thuộc công trình');
  return t;
}

// ---------------------------------------------------------------- vật tư công trình

/** Xuất vật tư cho công trình theo lô nhập trước. Tổng xuất ròng vượt định mức dự toán phải có lý do (BR-C12). */
export function issueMaterial(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof IssueInput>): ProjectDetailDto {
  requirePerm(actor, 'stock.issue');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_moves WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    requireRunning(p);
    const item = requireItem(ctx, i.itemId);
    requireTaskOf(ctx, projectId, i.taskId);
    const row = calcProject(ctx, p).materials.find((m) => m.itemId === i.itemId);
    const budget = row?.budgetMilli ?? 0;
    const after = (row?.issuedMilli ?? 0) + i.qtyMilli;
    const over = after > budget;
    if (over && !i.reason) throw conflict('OVER_NORM', `Xuất vượt định mức dự toán ${item.name}: định mức ${budget / 1000}, sau khi xuất ${after / 1000} ${item.unit}. Nhập lý do`, { budgetMilli: budget, afterMilli: after });
    let amount = 0;
    const picks = pickLots(ctx, i.itemId, i.qtyMilli, i.lotId);
    picks.forEach((pk, n) => {
      amount -= moveLotTx(ctx, actor, pk.lot, -pk.qty, { kind: 'issue', projectId, taskId: i.taskId, reason: i.reason, clientKey: n === 0 ? i.clientKey : null });
    });
    eventTx(ctx, actor, projectId, 'issue', { detail: `${item.name} ${i.qtyMilli / 1000} ${item.unit}`, amount, reason: i.reason });
    if (over) ctx.audit(actor, 'stock.over_issue', 'project', projectId, { item: item.name, qty: i.qtyMilli, std: budget, actual: after, reason: i.reason });
  });
  ctx.notify('stock', 'project');
  return getProject(ctx, actor, projectId);
}

/** Trả vật tư thừa về kho, về đúng các lô đã xuất cho công trình (lô xuất gần nhất trước), không quá số đã xuất (BR-C13). */
export function returnMaterial(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof ReturnInput>): ProjectDetailDto {
  requirePerm(actor, 'stock.issue');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_moves WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    if (p.status === 'settled') throw conflict('LOCKED', 'Công trình đã quyết toán, số liệu đã khóa');
    const item = requireItem(ctx, i.itemId);
    requireTaskOf(ctx, projectId, i.taskId);
    const lots = ctx.db.all<Row>(
      `SELECT l.*, -SUM(m.qty_milli) AS net, MAX(m.created_at) AS last FROM cn_moves m JOIN cn_lots l ON l.id = m.lot_id
       WHERE m.project_id = ? AND m.item_id = ? AND m.kind IN ('issue','return') GROUP BY l.id HAVING net > 0 ORDER BY last DESC`,
      projectId,
      i.itemId,
    );
    const total = lots.reduce((s, l) => s + (l.net as number), 0);
    if (i.qtyMilli > total) throw conflict('OVER_RETURN', `Chỉ trả được tối đa ${total / 1000} ${item.unit} đã xuất cho công trình`);
    let need = i.qtyMilli;
    let amount = 0;
    let first = true;
    for (const l of lots) {
      if (need <= 0) break;
      const take = Math.min(need, l.net as number);
      amount += moveLotTx(ctx, actor, l, take, { kind: 'return', projectId, taskId: i.taskId, reason: i.reason, clientKey: first ? i.clientKey : null });
      first = false;
      need -= take;
    }
    eventTx(ctx, actor, projectId, 'return', { detail: `${item.name} ${i.qtyMilli / 1000} ${item.unit}`, amount, reason: i.reason });
  });
  ctx.notify('stock', 'project');
  return getProject(ctx, actor, projectId);
}

// ---------------------------------------------------------------- nhân công

/**
 * Chấm công một ngày cho nhiều người (BR-C10, C11): công trình đang thi công, không chấm ngày tương lai, công nhân đang
 * làm, tối đa 1,5 công / người / ngày cộng mọi công trình, không chấm trùng cùng người cùng ngày cùng hạng mục.
 * Đơn giá công chốt theo đơn giá hiện tại của công nhân.
 */
export function addAttendance(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof AttendanceInput>): ProjectDetailDto {
  requirePerm(actor, 'labor.attend');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_attendance WHERE batch_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    requireRunning(p);
    if (i.day > shopDay(ctx)) throw badRequest('Không chấm công cho ngày trong tương lai');
    requireTaskOf(ctx, projectId, i.taskId);
    const seen = new Set<string>();
    for (const e of i.entries) {
      if (e.unitsMilli <= 0) continue;
      if (seen.has(e.workerId)) throw badRequest('Một người chỉ một dòng trong lần chấm');
      seen.add(e.workerId);
      const w = ctx.db.get<Row>('SELECT * FROM cn_workers WHERE id = ?', e.workerId);
      if (!w || !w.active) throw badRequest('Công nhân không tồn tại hoặc đã nghỉ');
      if (ctx.db.get('SELECT 1 FROM cn_attendance WHERE worker_id = ? AND day = ? AND project_id = ? AND COALESCE(task_id, \'\') = ?', e.workerId, i.day, projectId, i.taskId ?? ''))
        throw conflict('DUPLICATE', `${w.name} đã được chấm công ngày ${i.day} cho hạng mục này`);
      const used = ctx.db.get<Row>('SELECT COALESCE(SUM(units_milli), 0) AS u FROM cn_attendance WHERE worker_id = ? AND day = ?', e.workerId, i.day)!.u as number;
      if (used + e.unitsMilli > MAX_UNITS_PER_DAY) throw conflict('OVER_DAY', `${w.name} vượt 1,5 công trong ngày ${i.day} (đã chấm ${used / 1000})`);
      const amount = Math.round((e.unitsMilli * w.daily_wage) / 1000);
      ctx.db.run(
        'INSERT INTO cn_attendance(id, project_id, task_id, worker_id, day, units_milli, wage, amount, note, batch_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
        uuidv7(),
        projectId,
        i.taskId,
        e.workerId,
        i.day,
        e.unitsMilli,
        w.daily_wage,
        amount,
        i.note,
        i.clientKey,
        actor.userId,
        ctx.now(),
      );
    }
    if (!seen.size) throw badRequest('Chưa chấm công cho ai');
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

export function listAttendance(ctx: AppContext, actor: Actor, q: z.infer<typeof AttendanceQuery>): AttendanceRowDto[] {
  requireAny(actor, ['labor.attend', 'cost.view']);
  const where: string[] = [];
  const args: Param[] = [];
  if (q.projectId) {
    where.push('a.project_id = ?');
    args.push(q.projectId);
  }
  if (q.from) {
    where.push('a.day >= ?');
    args.push(q.from);
  }
  if (q.to) {
    where.push('a.day <= ?');
    args.push(q.to);
  }
  const showMoney = roleCan(actor.role, 'cost.view');
  return ctx.db
    .all<Row>(
      `SELECT a.*, p.code AS project_code, w.name AS worker_name, c.name AS crew_name, t.name AS task_name
       FROM cn_attendance a JOIN cn_projects p ON p.id = a.project_id JOIN cn_workers w ON w.id = a.worker_id
       LEFT JOIN cn_crews c ON c.id = w.crew_id LEFT JOIN cn_tasks t ON t.id = a.task_id
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY a.day DESC, w.name LIMIT 2000`,
      ...args,
    )
    .map((r) => ({
      id: r.id,
      projectId: r.project_id,
      projectCode: r.project_code,
      day: r.day,
      workerId: r.worker_id,
      workerName: r.worker_name,
      crewName: r.crew_name ?? '',
      taskName: r.task_name ?? '',
      unitsMilli: r.units_milli,
      wage: showMoney ? r.wage : 0,
      amount: showMoney ? r.amount : 0,
      user: userName(ctx, r.user_id),
      createdAt: r.created_at,
    }));
}

/** Xóa một dòng chấm công nhầm: bắt buộc lý do; công trình chưa quyết toán; đã trả công thì không xóa quá số còn nợ. */
export function deleteAttendance(ctx: AppContext, actor: Actor, id: string, reason: string): { ok: true } {
  requirePerm(actor, 'labor.attend');
  let pid = '';
  ctx.db.tx(() => {
    const a = ctx.db.get<Row>('SELECT a.*, w.name FROM cn_attendance a JOIN cn_workers w ON w.id = a.worker_id WHERE a.id = ?', id);
    if (!a) throw notFound('Chấm công');
    pid = a.project_id;
    requireNotLocked(requireProject(ctx, pid));
    const due = ctx.db.get<Row>(
      `SELECT COALESCE((SELECT SUM(amount) FROM cn_attendance WHERE worker_id = ? AND project_id = ?), 0)
            - COALESCE((SELECT SUM(amount) FROM cn_wage_payments WHERE worker_id = ? AND project_id = ?), 0) AS d`,
      a.worker_id,
      pid,
      a.worker_id,
      pid,
    )!.d as number;
    if (due - a.amount < 0) throw conflict('PAID', 'Đã trả công cho phần này, không xóa được');
    ctx.db.run('DELETE FROM cn_attendance WHERE id = ?', id);
    eventTx(ctx, actor, pid, 'attendance_delete', { detail: `${a.name} ${a.day} ${a.units_milli / 1000}`, amount: a.amount, reason });
    ctx.audit(actor, 'attendance.delete', 'attendance', id, { name: a.name, qty: a.units_milli, amount: a.amount, reason });
  });
  ctx.notify('project');
  return { ok: true };
}

/** Trả công: không vượt số còn nợ của người đó tại công trình (BR-C23). */
export function payWage(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof WagePayInput>): ProjectDetailDto {
  requirePerm(actor, 'payment.pay');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_wage_payments WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    if (p.status === 'cancelled') throw conflict('CANCELLED', 'Công trình đã hủy');
    const row = calcProject(ctx, p).labor.find((l) => l.workerId === i.workerId);
    const due = row?.due ?? 0;
    if (i.amount > due) throw conflict('OVER_DUE', `Chỉ còn nợ công ${due}`);
    ctx.db.run('INSERT INTO cn_wage_payments(id, project_id, worker_id, amount, method, note, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)', uuidv7(), projectId, i.workerId, i.amount, i.method, i.note, i.clientKey, actor.userId, ctx.now());
    eventTx(ctx, actor, projectId, 'wage_pay', { detail: row?.workerName ?? '', amount: i.amount });
    ctx.audit(actor, 'wage.pay', 'project', projectId, { name: row?.workerName, amount: i.amount, method: i.method });
  });
  ctx.notify('project', 'money');
  return getProject(ctx, actor, projectId);
}

// ---------------------------------------------------------------- thầu phụ

export function createSub(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof SubcontractInput>): ProjectDetailDto {
  requirePerm(actor, 'sub.manage');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_subcontracts WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    if (p.status !== 'draft' && p.status !== 'active') throw conflict('NOT_RUNNING', 'Công trình không còn đang thi công');
    requireTaskOf(ctx, projectId, i.taskId);
    const id = uuidv7();
    const day = shopDay(ctx);
    const code = genCode('TP', day, nextDailySeq(ctx, 'sub', day));
    ctx.db.run(
      'INSERT INTO cn_subcontracts(id, code, project_id, client_key, partner, phone, scope, task_id, value, retention_bp, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      code,
      projectId,
      i.clientKey,
      i.partner,
      i.phone,
      i.scope,
      i.taskId,
      i.value,
      i.retentionBp,
      actor.userId,
      ctx.now(),
    );
    eventTx(ctx, actor, projectId, 'sub_create', { detail: `${code} ${i.partner}`, amount: i.value });
    ctx.audit(actor, 'sub.create', 'subcontract', id, { code, name: i.partner, amount: i.value });
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

function requireSub(ctx: AppContext, id: string): Row {
  const s = ctx.db.get<Row>('SELECT * FROM cn_subcontracts WHERE id = ?', id);
  if (!s) throw notFound('Hợp đồng thầu phụ');
  return s;
}

/** Nghiệm thu khối lượng thầu phụ: cộng dồn không vượt giá trị hợp đồng thầu phụ (BR-C20). */
export function acceptSub(ctx: AppContext, actor: Actor, subId: string, i: z.infer<typeof SubAcceptInput>): ProjectDetailDto {
  requirePerm(actor, 'sub.manage');
  const s = requireSub(ctx, subId);
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_sub_accepts WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, s.project_id);
    requireRunning(p);
    if (i.day > shopDay(ctx)) throw badRequest('Không ghi cho ngày trong tương lai');
    const acc = ctx.db.get<Row>('SELECT COALESCE(SUM(amount), 0) AS s FROM cn_sub_accepts WHERE sub_id = ?', subId)!.s as number;
    if (acc + i.amount > s.value) throw conflict('OVER_VALUE', `Vượt giá trị hợp đồng thầu phụ (còn ${s.value - acc})`);
    ctx.db.run('INSERT INTO cn_sub_accepts(id, sub_id, day, amount, note, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', uuidv7(), subId, i.day, i.amount, i.note, i.clientKey, actor.userId, ctx.now());
    eventTx(ctx, actor, s.project_id, 'sub_accept', { detail: `${s.code} ${s.partner}`, amount: i.amount, reason: i.note });
    ctx.audit(actor, 'sub.accept', 'subcontract', subId, { code: s.code, amount: i.amount });
  });
  ctx.notify('project');
  return getProject(ctx, actor, s.project_id);
}

/** Thanh toán thầu phụ: không vượt phần đã nghiệm thu trừ tiền giữ lại chưa giải tỏa (BR-C21). */
export function paySub(ctx: AppContext, actor: Actor, subId: string, i: z.infer<typeof SubPayInput>): ProjectDetailDto {
  requirePerm(actor, 'payment.pay');
  const s = requireSub(ctx, subId);
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_sub_payments WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, s.project_id);
    if (p.status === 'cancelled') throw conflict('CANCELLED', 'Công trình đã hủy');
    const row = calcProject(ctx, p).subcontracts.find((x) => x.id === subId)!;
    if (i.amount > row.payable) throw conflict('OVER_PAYABLE', `Chỉ được trả tối đa ${row.payable} (đã nghiệm thu ${row.accepted}, giữ lại ${row.retentionReleased ? 0 : row.retentionHeld}, đã trả ${row.paid})`);
    ctx.db.run('INSERT INTO cn_sub_payments(id, sub_id, amount, method, note, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', uuidv7(), subId, i.amount, i.method, i.note, i.clientKey, actor.userId, ctx.now());
    eventTx(ctx, actor, s.project_id, 'sub_pay', { detail: `${s.code} ${s.partner}`, amount: i.amount });
    ctx.audit(actor, 'sub.pay', 'subcontract', subId, { code: s.code, amount: i.amount, method: i.method });
  });
  ctx.notify('project', 'money');
  return getProject(ctx, actor, s.project_id);
}

// ---------------------------------------------------------------- chi phí khác

export function addExpense(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof ExpenseInput>): ProjectDetailDto {
  requirePerm(actor, 'payment.pay');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_expenses WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    requireNotLocked(p);
    if (p.status === 'draft') throw conflict('NOT_RUNNING', 'Công trình chưa khởi công');
    if (i.day > shopDay(ctx)) throw badRequest('Không ghi cho ngày trong tương lai');
    requireTaskOf(ctx, projectId, i.taskId);
    const id = uuidv7();
    ctx.db.run(
      'INSERT INTO cn_expenses(id, project_id, task_id, kind, payee, amount, method, day, note, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      projectId,
      i.taskId,
      i.kind,
      i.payee,
      i.amount,
      i.method,
      i.day,
      i.note,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
    eventTx(ctx, actor, projectId, 'expense', { detail: i.note, amount: i.amount });
    ctx.audit(actor, 'expense.create', 'expense', id, { name: i.note, amount: i.amount, method: i.method });
  });
  ctx.notify('project', 'money');
  return getProject(ctx, actor, projectId);
}

/** Hủy khoản chi ghi nhầm: bắt buộc lý do, công trình chưa quyết toán (BR-C22). */
export function cancelExpense(ctx: AppContext, actor: Actor, id: string, reason: string): ProjectDetailDto {
  requirePerm(actor, 'payment.pay');
  let pid = '';
  ctx.db.tx(() => {
    const e = ctx.db.get<Row>('SELECT * FROM cn_expenses WHERE id = ?', id);
    if (!e) throw notFound('Khoản chi');
    pid = e.project_id;
    requireNotLocked(requireProject(ctx, pid));
    if (e.cancelled_at) return;
    ctx.db.run('UPDATE cn_expenses SET cancelled_at = ?, cancel_reason = ? WHERE id = ?', ctx.now(), reason, id);
    eventTx(ctx, actor, pid, 'expense_cancel', { detail: e.note, amount: e.amount, reason });
    ctx.audit(actor, 'expense.cancel', 'expense', id, { name: e.note, amount: e.amount, reason });
  });
  ctx.notify('project', 'money');
  return getProject(ctx, actor, pid);
}

// ---------------------------------------------------------------- mốc thanh toán, thu tiền, giữ lại bảo hành

/** Đề nghị thanh toán một mốc: đủ điều kiện (giai đoạn gắn với mốc đã nghiệm thu), giữ lại theo tỷ lệ, một lần (BR-C24). */
export function billMilestone(ctx: AppContext, actor: Actor, projectId: string, mid: string, i: z.infer<typeof BillInput>): ProjectDetailDto {
  requirePerm(actor, 'payment.receive');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_milestones WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    const m = ctx.db.get<Row>('SELECT * FROM cn_milestones WHERE id = ? AND project_id = ?', mid, projectId);
    if (!m) throw notFound('Mốc thanh toán');
    if (m.billed_at) throw conflict('BILLED', 'Mốc đã đề nghị thanh toán');
    const st = calcProject(ctx, p).milestones.find((x) => x.id === mid)!;
    if (st.status !== 'ready') throw conflict('NOT_READY', m.phase_id ? 'Giai đoạn gắn với mốc chưa nghiệm thu' : 'Công trình chưa khởi công');
    const retention = bpOf(m.amount, p.retention_bp);
    ctx.db.run('UPDATE cn_milestones SET billed_at = ?, billed_by = ?, retention = ?, client_key = ? WHERE id = ?', ctx.now(), actor.userId, retention, i.clientKey, mid);
    eventTx(ctx, actor, projectId, 'bill', { detail: m.name, amount: m.amount - retention, reason: i.reason });
    ctx.audit(actor, 'milestone.bill', 'milestone', mid, { name: m.name, amount: m.amount, retention });
  });
  ctx.notify('project', 'money');
  return getProject(ctx, actor, projectId);
}

/** Thu tiền: không vượt còn phải thu; hoàn tiền cần quyền + lý do, không vượt đã thu (BR-C25). Cộng vào ca quỹ. */
export function receive(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof ProjectReceiptInput>): ProjectDetailDto {
  requirePerm(actor, i.kind === 'refund' ? 'payment.refund' : 'payment.receive');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_receipts WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    if (p.status === 'cancelled') throw conflict('CANCELLED', 'Công trình đã hủy');
    const m = calcProject(ctx, p).money;
    if (i.kind === 'payment' && i.amount > m.receivable) throw conflict('OVER_RECEIVABLE', `Chỉ còn phải thu ${Math.max(0, m.receivable)}: đề nghị thanh toán mốc trước`);
    if (i.kind === 'refund') {
      if (!i.reason) throw badRequest('Nhập lý do hoàn tiền');
      if (i.amount > m.received) throw conflict('OVER_REFUND', 'Hoàn vượt số đã thu');
    }
    const id = uuidv7();
    ctx.db.run('INSERT INTO cn_receipts(id, project_id, kind, method, amount, ref, reason, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)', id, projectId, i.kind, i.method, i.amount, i.ref, i.reason, i.clientKey, actor.userId, ctx.now());
    eventTx(ctx, actor, projectId, i.kind === 'refund' ? 'refund' : 'receipt', { amount: i.amount, reason: i.reason, detail: i.ref });
    ctx.audit(actor, `receipt.${i.kind}`, 'project', projectId, { code: p.code, amount: i.amount, method: i.method, reason: i.reason });
  });
  ctx.notify('project', 'money', 'shift');
  return getProject(ctx, actor, projectId);
}

/** Giải tỏa tiền giữ lại bảo hành (cả chủ đầu tư và thầu phụ): sau bàn giao; trước hết hạn bảo hành phải có lý do (BR-C26). */
export function releaseRetention(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof ReleaseRetentionInput>): ProjectDetailDto {
  requirePerm(actor, 'retention.release');
  ctx.db.tx(() => {
    const p = requireProject(ctx, projectId);
    if (p.retention_released_at) return;
    if (p.status !== 'completed' && p.status !== 'settled') throw conflict('NOT_COMPLETED', 'Chỉ giải tỏa giữ lại sau khi bàn giao');
    if (p.warranty_until && ctx.now() < p.warranty_until && !i.reason) throw conflict('IN_WARRANTY', 'Chưa hết hạn bảo hành: nhập lý do để giải tỏa sớm');
    const held = calcProject(ctx, p).money.retentionHeld;
    ctx.db.run('UPDATE cn_projects SET retention_released_at = ?, updated_at = ? WHERE id = ?', ctx.now(), ctx.now(), projectId);
    eventTx(ctx, actor, projectId, 'release_retention', { amount: held, reason: i.reason });
    ctx.audit(actor, 'retention.release', 'project', projectId, { code: p.code, amount: held, reason: i.reason });
  });
  ctx.notify('project', 'money');
  return getProject(ctx, actor, projectId);
}

