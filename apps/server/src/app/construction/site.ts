// SPDX-License-Identifier: GPL-3.0-or-later
// Hiện trường (docs/02-dac-ta.md A5): khối lượng thực hiện (BR-C15), nhật ký + ảnh (BR-C16), nghiệm thu giai đoạn
// (BR-C17). Ảnh lưu file trong thư mục dữ liệu (photos/<công trình>/<id>.<đuôi>), không nằm trong CSDL.
import fs from 'node:fs';
import path from 'node:path';
import type { z } from 'zod';
import type { AcceptInput, DiaryDto, DiaryInput, PhotoDto, PhotoInput, ProgressInput, ProgressRowDto, ProjectDetailDto } from '@construction/shared';
import type { Actor, AppContext } from '../../core/context.ts';
import type { Row } from '../../db/database.ts';
import { badRequest, conflict, notFound } from '../../core/errors.ts';
import { uuidv7 } from '../../core/ids.ts';
import { requirePerm } from '../perm.ts';
import { roleCan } from '@construction/shared';
import { shopDay } from '../shop.ts';
import { userName, valueOf } from '../common.ts';
import { getProject, requireProject, requireRunning } from './projects.ts';

const MAX_PHOTO = 3 * 1024 * 1024;

function notFuture(ctx: AppContext, day: string): void {
  if (day > shopDay(ctx)) throw badRequest('Không ghi cho ngày trong tương lai');
}

export function siteLists(ctx: AppContext, projectId: string): { progress: ProgressRowDto[]; diaries: DiaryDto[]; photos: PhotoDto[] } {
  const photos: PhotoDto[] = ctx.db
    .all<Row>('SELECT * FROM cn_photos WHERE project_id = ? ORDER BY created_at DESC LIMIT 500', projectId)
    .map((r) => ({ id: r.id, caption: r.caption, diaryId: r.diary_id ?? null, taskId: r.task_id ?? null, url: `/api/v1/photos/${r.id}`, createdAt: r.created_at }));
  const progress: ProgressRowDto[] = ctx.db
    .all<Row>(
      'SELECT g.*, t.code, t.name, t.unit, t.unit_price FROM cn_progress g JOIN cn_tasks t ON t.id = g.task_id WHERE g.project_id = ? ORDER BY g.day DESC, g.created_at DESC LIMIT 500',
      projectId,
    )
    .map((r) => ({
      id: r.id,
      taskId: r.task_id,
      taskCode: r.code,
      taskName: r.name,
      unit: r.unit,
      day: r.day,
      qtyMilli: r.qty_milli,
      value: valueOf(r.qty_milli, r.unit_price),
      note: r.note,
      user: userName(ctx, r.user_id),
      createdAt: r.created_at,
    }));
  const diaries: DiaryDto[] = ctx.db
    .all<Row>('SELECT * FROM cn_diaries WHERE project_id = ? ORDER BY day DESC, created_at DESC LIMIT 300', projectId)
    .map((r) => ({
      id: r.id,
      day: r.day,
      weather: r.weather,
      headcount: r.headcount,
      content: r.content,
      issues: r.issues,
      user: userName(ctx, r.user_id),
      createdAt: r.created_at,
      photos: photos.filter((p) => p.diaryId === r.id),
    }));
  return { progress, diaries, photos };
}

/** Khối lượng thực hiện: cộng dồn không vượt dự toán hiện hành, giai đoạn đã nghiệm thu thì khóa (BR-C15). */
export function addProgress(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof ProgressInput>): ProjectDetailDto {
  requirePerm(actor, 'site.log');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_progress WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    requireRunning(p);
    notFuture(ctx, i.day);
    const t = ctx.db.get<Row>('SELECT t.*, ph.accepted_at FROM cn_tasks t JOIN cn_phases ph ON ph.id = t.phase_id WHERE t.id = ? AND t.project_id = ?', i.taskId, projectId);
    if (!t) throw notFound('Hạng mục');
    if (t.accepted_at) throw conflict('PHASE_ACCEPTED', 'Giai đoạn đã nghiệm thu, không ghi thêm khối lượng');
    const done = ctx.db.get<Row>('SELECT COALESCE(SUM(qty_milli), 0) AS q FROM cn_progress WHERE task_id = ?', i.taskId)!.q as number;
    if (done + i.qtyMilli > t.qty_milli)
      throw conflict('OVER_BUDGET', `Vượt khối lượng dự toán của ${t.code} (còn ${(t.qty_milli - done) / 1000} ${t.unit}); phần vượt phải lập phát sinh`, { remainMilli: t.qty_milli - done });
    ctx.db.run('INSERT INTO cn_progress(id, project_id, task_id, day, qty_milli, note, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)', uuidv7(), projectId, i.taskId, i.day, i.qtyMilli, i.note, i.clientKey, actor.userId, ctx.now());
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

/** Nhật ký công trình: khi đang thi công hoặc trong thời gian bảo hành (BR-C16). */
export function addDiary(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof DiaryInput>): ProjectDetailDto {
  requirePerm(actor, 'site.log');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_diaries WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    if (p.status !== 'active' && p.status !== 'completed') throw conflict('NOT_RUNNING', 'Chỉ ghi nhật ký khi công trình đang thi công hoặc đang bảo hành');
    notFuture(ctx, i.day);
    ctx.db.run(
      'INSERT INTO cn_diaries(id, project_id, day, weather, headcount, content, issues, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      uuidv7(),
      projectId,
      i.day,
      i.weather,
      i.headcount,
      i.content,
      i.issues,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const photoDir = (ctx: AppContext, projectId: string) => path.join(ctx.opts.dataDir, 'photos', projectId);

/** Ảnh hiện trường: chỉ JPEG / PNG / WebP, tối đa 3 MB (BR-C16). */
export function addPhoto(ctx: AppContext, actor: Actor, projectId: string, i: z.infer<typeof PhotoInput>): ProjectDetailDto {
  requirePerm(actor, 'site.log');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_photos WHERE client_key = ?', i.clientKey)) return;
    const p = requireProject(ctx, projectId);
    if (p.status !== 'active' && p.status !== 'completed') throw conflict('NOT_RUNNING', 'Chỉ thêm ảnh khi công trình đang thi công hoặc đang bảo hành');
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.*)$/s.exec(i.dataUrl);
    if (!m) throw badRequest('Chỉ nhận ảnh JPEG, PNG hoặc WebP');
    const buf = Buffer.from(m[2]!, 'base64');
    if (buf.length === 0 || buf.length > MAX_PHOTO) throw badRequest('Ảnh tối đa 3 MB');
    const mime = m[1]!;
    // Kiểm chữ ký file thật, không tin phần khai báo
    const sig = buf.subarray(0, 12);
    const okSig =
      (mime === 'image/jpeg' && sig[0] === 0xff && sig[1] === 0xd8) ||
      (mime === 'image/png' && sig[0] === 0x89 && sig.toString('ascii', 1, 4) === 'PNG') ||
      (mime === 'image/webp' && sig.toString('ascii', 0, 4) === 'RIFF' && sig.toString('ascii', 8, 12) === 'WEBP');
    if (!okSig) throw badRequest('File không phải ảnh hợp lệ');
    if (i.diaryId && !ctx.db.get('SELECT 1 FROM cn_diaries WHERE id = ? AND project_id = ?', i.diaryId, projectId)) throw badRequest('Nhật ký không thuộc công trình');
    if (i.taskId && !ctx.db.get('SELECT 1 FROM cn_tasks WHERE id = ? AND project_id = ?', i.taskId, projectId)) throw badRequest('Hạng mục không thuộc công trình');
    const id = uuidv7();
    const file = `${id}.${EXT[mime]}`;
    fs.mkdirSync(photoDir(ctx, projectId), { recursive: true });
    fs.writeFileSync(path.join(photoDir(ctx, projectId), file), buf);
    ctx.db.run(
      'INSERT INTO cn_photos(id, project_id, diary_id, task_id, file, mime, size, caption, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      id,
      projectId,
      i.diaryId,
      i.taskId,
      file,
      mime,
      buf.length,
      i.caption,
      i.clientKey,
      actor.userId,
      ctx.now(),
    );
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

export function readPhoto(ctx: AppContext, actor: Actor, id: string): { mime: string; data: Buffer } {
  requirePerm(actor, 'project.view');
  const r = ctx.db.get<Row>('SELECT * FROM cn_photos WHERE id = ?', id);
  if (!r) throw notFound('Ảnh');
  const f = path.join(photoDir(ctx, r.project_id), path.basename(r.file));
  if (!fs.existsSync(f)) throw notFound('Ảnh');
  return { mime: r.mime, data: fs.readFileSync(f) };
}

/**
 * Nghiệm thu giai đoạn (BR-C17): đạt cần mọi hạng mục đủ khối lượng — chưa đủ thì cần quyền duyệt phát sinh và lý do;
 * không đạt bắt buộc lý do (ghi lại, giai đoạn vẫn mở); đã nghiệm thu không nghiệm thu lại. Giai đoạn đạt khóa khối
 * lượng và mở mốc thanh toán gắn với giai đoạn.
 */
export function acceptPhase(ctx: AppContext, actor: Actor, projectId: string, phaseId: string, i: z.infer<typeof AcceptInput>): ProjectDetailDto {
  requirePerm(actor, 'site.accept');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_project_events WHERE id = ?', `acc-${i.clientKey}`)) return;
    const p = requireProject(ctx, projectId);
    requireRunning(p);
    const ph = ctx.db.get<Row>('SELECT * FROM cn_phases WHERE id = ? AND project_id = ?', phaseId, projectId);
    if (!ph) throw notFound('Giai đoạn');
    if (ph.accepted_at) throw conflict('ACCEPTED', 'Giai đoạn đã nghiệm thu');
    const tasks = ctx.db.all<Row>('SELECT t.*, COALESCE((SELECT SUM(qty_milli) FROM cn_progress g WHERE g.task_id = t.id), 0) AS done FROM cn_tasks t WHERE t.phase_id = ?', phaseId);
    if (!tasks.length) throw conflict('NO_TASKS', 'Giai đoạn chưa có hạng mục');
    const mark = (kind: string, detail: string, reason: string) =>
      ctx.db.run('INSERT INTO cn_project_events(id, project_id, kind, detail, reason, amount, user_id, created_at) VALUES (?,?,?,?,?,?,?,?)', `acc-${i.clientKey}`, projectId, kind, detail, reason, 0, actor.userId, ctx.now());
    if (!i.passed) {
      if (!i.reason) throw badRequest('Nhập lý do không đạt');
      mark('accept_fail', ph.name, i.reason);
      ctx.audit(actor, 'phase.accept_fail', 'phase', phaseId, { name: ph.name, reason: i.reason });
      return;
    }
    const short = tasks.filter((t) => t.done < t.qty_milli);
    if (short.length) {
      if (!roleCan(actor.role, 'change.approve')) throw conflict('NOT_DONE', `Chưa đủ khối lượng: ${short.map((t) => t.code).join(', ')}`, short.map((t) => t.code));
      if (!i.reason) throw conflict('NOT_DONE', `Chưa đủ khối lượng: ${short.map((t) => t.code).join(', ')}. Nhập lý do để vẫn nghiệm thu`, short.map((t) => t.code));
      ctx.audit(actor, 'phase.accept_short', 'phase', phaseId, { name: ph.name, items: short.map((t) => t.code), reason: i.reason });
    }
    ctx.db.run('UPDATE cn_phases SET accepted_at = ?, accepted_by = ?, participants = ?, accept_note = ? WHERE id = ?', ctx.now(), actor.userId, i.participants, i.note, phaseId);
    mark('accept', ph.name, i.reason);
    ctx.audit(actor, 'phase.accept', 'phase', phaseId, { name: ph.name, reason: i.reason });
  });
  ctx.notify('project');
  return getProject(ctx, actor, projectId);
}

