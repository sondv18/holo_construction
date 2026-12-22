// SPDX-License-Identifier: GPL-3.0-or-later
// Phát sinh (docs/02-dac-ta.md A6, BR-C18): đề xuất có lý do → người có quyền duyệt → áp vào dự toán (tăng / giảm khối
// lượng hạng mục có sẵn, thêm hạng mục mới) và giá trị hợp đồng. Dự toán gốc lúc khởi công giữ nguyên để so sánh.
import type { z } from 'zod';
import type { ChangeDto, ChangeInput, ChangeLineDto, DecideInput, ProjectDetailDto, TaskInput } from '@construction/shared';
import type { Actor, AppContext } from '../../core/context.ts';
import type { Row } from '../../db/database.ts';
import { badRequest, conflict, notFound } from '../../core/errors.ts';
import { uuidv7 } from '../../core/ids.ts';
import { requirePerm } from '../perm.ts';
import { shopDay } from '../shop.ts';
import { genCode, nextDailySeq, userName, valueOf } from '../common.ts';
import { eventTx, getProject, requireProject, requireRunning, writeTaskTx } from './projects.ts';

interface StoredLine {
  taskId: string | null;
  deltaQtyMilli: number;
  task: z.infer<typeof TaskInput> | null;
  // chốt lúc đề xuất để hiển thị
  code: string;
  name: string;
  unit: string;
  unitPrice: number;
  unitCost: number;
}

function unitCostOf(ctx: AppContext, t: { laborCost: number; subCost: number; otherCost: number; materials: { itemId: string; perUnitMilli: number }[] }): number {
  let mat = 0;
  for (const m of t.materials) {
    const i = ctx.db.get<Row>('SELECT std_cost FROM cn_items WHERE id = ?', m.itemId);
    if (!i) throw badRequest('Vật tư không tồn tại');
    mat += valueOf(m.perUnitMilli, i.std_cost);
  }
  return mat + t.laborCost + t.subCost + t.otherCost;
}
function taskUnitCost(ctx: AppContext, taskId: string, t: Row): number {
  const mat = ctx.db.all<Row>('SELECT per_unit_milli, std_unit_cost FROM cn_task_materials WHERE task_id = ?', taskId).reduce((s, m) => s + valueOf(m.per_unit_milli, m.std_unit_cost), 0);
  return mat + t.labor_cost + t.sub_cost + t.other_cost;
}

const lineDto = (l: StoredLine): ChangeLineDto => {
  const isNew = !l.taskId;
  const delta = isNew ? l.task!.qtyMilli : l.deltaQtyMilli;
  return {
    taskId: l.taskId,
    taskCode: l.code,
    taskName: l.name,
    unit: l.unit,
    deltaQtyMilli: delta,
    unitPrice: l.unitPrice,
    unitCost: l.unitCost,
    valueDelta: valueOf(delta, l.unitPrice),
    costDelta: valueOf(delta, l.unitCost),
    isNew,
  };
};

function changeDto(ctx: AppContext, r: Row): ChangeDto {
  const lines = (JSON.parse(r.lines_json) as StoredLine[]).map(lineDto);
  return {
    id: r.id,
    code: r.code,
    title: r.title,
    reason: r.reason,
    status: r.status,
    valueDelta: r.value_delta,
    costDelta: r.cost_delta,
    lines,
    createdBy: userName(ctx, r.created_by),
    createdAt: r.created_at,
    decidedBy: userName(ctx, r.decided_by),
    decidedAt: r.decided_at ?? null,
    decideNote: r.decide_note,
  };
}

export function listChanges(ctx: AppContext, projectId: string): ChangeDto[] {
  return ctx.db.all<Row>('SELECT * FROM cn_changes WHERE project_id = ? ORDER BY created_at DESC', projectId).map((r) => changeDto(ctx, r));
}

/** Kiểm từng dòng phát sinh với dự toán hiện hành (dùng lúc đề xuất và lúc duyệt). */
function checkLines(ctx: AppContext, projectId: string, lines: StoredLine[]): void {
  const newCodes = new Set<string>();
  for (const l of lines) {
    if (l.taskId) {
      const t = ctx.db.get<Row>('SELECT t.*, ph.accepted_at FROM cn_tasks t JOIN cn_phases ph ON ph.id = t.phase_id WHERE t.id = ? AND t.project_id = ?', l.taskId, projectId);
      if (!t) throw badRequest('Hạng mục không thuộc công trình');
      if (l.deltaQtyMilli === 0) throw badRequest(`Dòng ${t.code}: nhập khối lượng tăng / giảm`);
      if (t.accepted_at) throw conflict('PHASE_ACCEPTED', `Hạng mục ${t.code} thuộc giai đoạn đã nghiệm thu`);
      const done = ctx.db.get<Row>('SELECT COALESCE(SUM(qty_milli), 0) AS q FROM cn_progress WHERE task_id = ?', l.taskId)!.q as number;
      if (t.qty_milli + l.deltaQtyMilli < done) throw conflict('BELOW_DONE', `Hạng mục ${t.code}: không giảm dưới khối lượng đã thực hiện (${done / 1000} ${t.unit})`);
    } else {
      if (!l.task) throw badRequest('Dòng phát sinh thiếu hạng mục');
      const code = l.task.code.toLowerCase();
      if (newCodes.has(code) || ctx.db.get('SELECT 1 FROM cn_tasks WHERE project_id = ? AND code = ? COLLATE NOCASE', projectId, l.task.code)) throw conflict('DUPLICATE', `Đã có hạng mục mã ${l.task.code}`);
      newCodes.add(code);
      const ph = ctx.db.get<Row>('SELECT accepted_at FROM cn_phases WHERE id = ? AND project_id = ?', l.task.phaseId, projectId);
      if (!ph) throw badRequest('Giai đoạn không thuộc công trình');
      if (ph.accepted_at) throw conflict('PHASE_ACCEPTED', 'Không thêm hạng mục vào giai đoạn đã nghiệm thu');
    }
  }
}

export function requestChange(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof ChangeInput>): ProjectDetailDto {
  requirePerm(actor, 'change.request');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_changes WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    requireRunning(p);
    const lines: StoredLine[] = i.lines.map((l) => {
      if (l.taskId) {
        const t = ctx.db.get<Row>('SELECT * FROM cn_tasks WHERE id = ? AND project_id = ?', l.taskId, projectId);
        if (!t) throw badRequest('Hạng mục không thuộc công trình');
        return { taskId: t.id, deltaQtyMilli: l.deltaQtyMilli, task: null, code: t.code, name: t.name, unit: t.unit, unitPrice: t.unit_price, unitCost: taskUnitCost(ctx, t.id, t) };
      }
      if (!l.task) throw badRequest('Dòng phát sinh thiếu hạng mục');
      return { taskId: null, deltaQtyMilli: l.task.qtyMilli, task: l.task, code: l.task.code, name: l.task.name, unit: l.task.unit, unitPrice: l.task.unitPrice, unitCost: unitCostOf(ctx, l.task) };
    });
    checkLines(ctx, projectId, lines);
    const dtos = lines.map(lineDto);
    const valueDelta = dtos.reduce((s, l) => s + l.valueDelta, 0);
    const costDelta = dtos.reduce((s, l) => s + l.costDelta, 0);
    const id = uuidv7();
    const day = shopDay(ctx);
    const code = genCode('PS', day, nextDailySeq(ctx, 'change', day));
    ctx.db.run(
      'INSERT INTO cn_changes(id, code, project_id, client_key, title, reason, status, lines_json, value_delta, cost_delta, created_by, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      id,
      code,
      projectId,
      i.clientKey,
      i.title,
      i.reason,
      'pending',
      JSON.stringify(lines),
      valueDelta,
      costDelta,
      actor.userId,
      ctx.now(),
    );
    eventTx(ctx, actor, projectId, 'change_request', { detail: `${code} ${i.title}`, reason: i.reason, amount: valueDelta });
    ctx.audit(actor, 'change.request', 'change', id, { code, amount: valueDelta, reason: i.reason });
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

/** Duyệt / từ chối phát sinh. Duyệt áp vào dự toán hiện hành (BR-C18). */
export function decideChange(ctx: AppContext, actor: Actor, changeId: string, i: z.infer<typeof DecideInput>): ProjectDetailDto {
  requirePerm(actor, 'change.approve');
  let projectId = '';
  ctx.db.tx(() => {
    const c = ctx.db.get<Row>('SELECT * FROM cn_changes WHERE id = ?', changeId);
    if (!c) throw notFound('Phát sinh');
    projectId = c.project_id;
    if (c.status !== 'pending') throw conflict('DECIDED', 'Phát sinh đã được xử lý');
    const p = requireProject(ctx, projectId);
    if (!i.approve) {
      if (!i.note) throw badRequest('Nhập lý do từ chối');
      ctx.db.run("UPDATE cn_changes SET status = 'rejected', decided_by = ?, decided_at = ?, decide_note = ? WHERE id = ?", actor.userId, ctx.now(), i.note, changeId);
      eventTx(ctx, actor, projectId, 'change_reject', { detail: c.code, reason: i.note });
      ctx.audit(actor, 'change.reject', 'change', changeId, { code: c.code, reason: i.note });
      return;
    }
    requireRunning(p);
    const lines = JSON.parse(c.lines_json) as StoredLine[];
    checkLines(ctx, projectId, lines);
    for (const l of lines) {
      if (l.taskId) ctx.db.run('UPDATE cn_tasks SET qty_milli = qty_milli + ? WHERE id = ?', l.deltaQtyMilli, l.taskId);
      else writeTaskTx(ctx, projectId, null, l.task!, 'change', changeId);
    }
    ctx.db.run("UPDATE cn_changes SET status = 'approved', decided_by = ?, decided_at = ?, decide_note = ? WHERE id = ?", actor.userId, ctx.now(), i.note, changeId);
    eventTx(ctx, actor, projectId, 'change_approve', { detail: `${c.code} ${c.title}`, amount: c.value_delta, reason: i.note });
    ctx.audit(actor, 'change.approve', 'change', changeId, { code: c.code, amount: c.value_delta, reason: i.note });
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}
