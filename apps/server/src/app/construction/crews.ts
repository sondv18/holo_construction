// SPDX-License-Identifier: GPL-3.0-or-later
// Đội thi công và công nhân (docs/02-dac-ta.md A2): mã không trùng, đơn giá công dùng khi chấm công.
import type { z } from 'zod';
import type { CrewDto, CrewInput, WorkerDto, WorkerInput } from '@construction/shared';
import type { Actor, AppContext } from '../../core/context.ts';
import type { Row } from '../../db/database.ts';
import { badRequest, conflict, notFound } from '../../core/errors.ts';
import { uuidv7 } from '../../core/ids.ts';
import { requireAny, requirePerm } from '../perm.ts';

const crewDto = (r: Row): CrewDto => ({ id: r.id, code: r.code, name: r.name, leader: r.leader, phone: r.phone, note: r.note, active: !!r.active, workers: r.workers ?? 0 });

export function listCrews(ctx: AppContext, actor: Actor): CrewDto[] {
  requireAny(actor, ['project.view', 'catalog.manage']);
  return ctx.db
    .all<Row>('SELECT c.*, (SELECT COUNT(*) FROM cn_workers w WHERE w.crew_id = c.id AND w.active = 1) AS workers FROM cn_crews c ORDER BY c.active DESC, c.code COLLATE NOCASE')
    .map(crewDto);
}

export function saveCrew(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof CrewInput>): CrewDto {
  requirePerm(actor, 'catalog.manage');
  const cid = id ?? uuidv7();
  const now = ctx.now();
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_crews WHERE code = ? COLLATE NOCASE AND id <> ?', i.code, cid)) throw conflict('DUPLICATE', 'Đã có đội cùng mã');
    if (id) {
      if (!ctx.db.get('SELECT 1 FROM cn_crews WHERE id = ?', id)) throw notFound('Đội');
      ctx.db.run('UPDATE cn_crews SET code = ?, name = ?, leader = ?, phone = ?, note = ?, active = ?, updated_at = ? WHERE id = ?', i.code, i.name, i.leader, i.phone, i.note, i.active ? 1 : 0, now, id);
    } else {
      ctx.db.run('INSERT INTO cn_crews(id, code, name, leader, phone, note, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)', cid, i.code, i.name, i.leader, i.phone, i.note, i.active ? 1 : 0, now, now);
    }
  });
  ctx.notify('catalog');
  return listCrews(ctx, actor).find((c) => c.id === cid)!;
}

const workerDto = (r: Row): WorkerDto => ({
  id: r.id,
  code: r.code,
  name: r.name,
  phone: r.phone,
  crewId: r.crew_id ?? null,
  crewName: r.crew_name ?? '',
  skill: r.skill,
  dailyWage: r.daily_wage,
  active: !!r.active,
});

export function listWorkers(ctx: AppContext, actor: Actor, crewId?: string): WorkerDto[] {
  requireAny(actor, ['project.view', 'catalog.manage']);
  return ctx.db
    .all<Row>(
      `SELECT w.*, c.name AS crew_name FROM cn_workers w LEFT JOIN cn_crews c ON c.id = w.crew_id ${crewId ? 'WHERE w.crew_id = ?' : ''} ORDER BY w.active DESC, c.code, w.name`,
      ...(crewId ? [crewId] : []),
    )
    .map(workerDto);
}

export function saveWorker(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof WorkerInput>): WorkerDto {
  requirePerm(actor, 'catalog.manage');
  const wid = id ?? uuidv7();
  const now = ctx.now();
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_workers WHERE code = ? COLLATE NOCASE AND id <> ?', i.code, wid)) throw conflict('DUPLICATE', 'Đã có công nhân cùng mã');
    if (i.crewId && !ctx.db.get('SELECT 1 FROM cn_crews WHERE id = ?', i.crewId)) throw badRequest('Đội không tồn tại');
    if (id) {
      const cur = ctx.db.get<Row>('SELECT * FROM cn_workers WHERE id = ?', id);
      if (!cur) throw notFound('Công nhân');
      ctx.db.run(
        'UPDATE cn_workers SET code = ?, name = ?, phone = ?, crew_id = ?, skill = ?, daily_wage = ?, active = ?, updated_at = ? WHERE id = ?',
        i.code,
        i.name,
        i.phone,
        i.crewId,
        i.skill,
        i.dailyWage,
        i.active ? 1 : 0,
        now,
        id,
      );
      if (cur.daily_wage !== i.dailyWage) ctx.audit(actor, 'worker.wage', 'worker', id, { name: i.name, before: cur.daily_wage, after: i.dailyWage });
    } else {
      ctx.db.run(
        'INSERT INTO cn_workers(id, code, name, phone, crew_id, skill, daily_wage, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        wid,
        i.code,
        i.name,
        i.phone,
        i.crewId,
        i.skill,
        i.dailyWage,
        i.active ? 1 : 0,
        now,
        now,
      );
    }
  });
  ctx.notify('catalog');
  return listWorkers(ctx, actor).find((w) => w.id === wid)!;
}
