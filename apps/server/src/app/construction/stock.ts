// SPDX-License-Identifier: GPL-3.0-or-later
// Danh mục vật tư và KHO THEO LÔ (docs/02-dac-ta.md A1).
// - Tồn của một vật tư = tổng còn của các lô; không lô nào âm (BR-C03).
// - Nhập mua / tồn đầu kỳ tạo lô mới với giá vốn riêng; xuất cho công trình theo lô nhập trước (BR-C04).
// - Hao hụt / hủy trong kho và kiểm kê theo từng lô, bắt buộc lý do (BR-C05).
// Mọi thao tác ghi có client_key chống gửi trùng.
import type { z } from 'zod';
import type { ItemDto, ItemInput, LotAdjustInput, LotDto, LotQuery, MoveDto, MoveKind, MoveQuery, ReceiptInput } from '@construction/shared';
import type { Actor, AppContext } from '../../core/context.ts';
import type { Param, Row } from '../../db/database.ts';
import { badRequest, conflict, notFound } from '../../core/errors.ts';
import { uuidv7 } from '../../core/ids.ts';
import { requireAny, requirePerm } from '../perm.ts';
import { getShop, shopDay } from '../shop.ts';
import { genCode, nextDailySeq, userName, valueOf } from '../common.ts';
import { dayStartMs } from '../reports.ts';

// ---------------------------------------------------------------- vật tư

const ITEM_SQL = `SELECT i.*,
  COALESCE((SELECT SUM(qty_left_milli) FROM cn_lots l WHERE l.item_id = i.id), 0) AS stock_milli,
  COALESCE((SELECT SUM(qty_left_milli * unit_cost) FROM cn_lots l WHERE l.item_id = i.id), 0) AS value_milli
  FROM cn_items i`;

function itemDto(r: Row): ItemDto {
  const stock = r.stock_milli as number;
  const value = Math.round((r.value_milli as number) / 1000);
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    unit: r.unit,
    stockMilli: stock,
    value,
    avgCost: stock > 0 ? Math.round((value * 1000) / stock) : r.std_cost,
    minMilli: r.min_milli,
    low: r.min_milli > 0 && stock < r.min_milli,
    stdCost: r.std_cost,
    note: r.note,
    active: !!r.active,
  };
}

export function requireItem(ctx: AppContext, id: string): Row {
  const r = ctx.db.get<Row>('SELECT * FROM cn_items WHERE id = ?', id);
  if (!r) throw notFound('Vật tư');
  return r;
}

export function getItem(ctx: AppContext, id: string): ItemDto {
  const r = ctx.db.get<Row>(`${ITEM_SQL} WHERE i.id = ?`, id);
  if (!r) throw notFound('Vật tư');
  return itemDto(r);
}

export function listItems(ctx: AppContext, actor: Actor, q: { q?: string } = {}): ItemDto[] {
  requireAny(actor, ['project.view', 'catalog.manage', 'stock.manage']);
  const where: string[] = [];
  const args: Param[] = [];
  if (q.q) {
    where.push('(i.name LIKE ? OR i.code LIKE ?)');
    args.push(`%${q.q}%`, `%${q.q}%`);
  }
  return ctx.db.all<Row>(`${ITEM_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.active DESC, i.code COLLATE NOCASE`, ...args).map(itemDto);
}

export function saveItem(ctx: AppContext, actor: Actor, id: string | null, i: z.infer<typeof ItemInput>): ItemDto {
  requirePerm(actor, 'catalog.manage');
  const now = ctx.now();
  const iid = id ?? uuidv7();
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_items WHERE code = ? COLLATE NOCASE AND id <> ?', i.code, iid)) throw conflict('DUPLICATE', 'Đã có vật tư cùng mã');
    if (id) {
      const cur = requireItem(ctx, id);
      ctx.db.run(
        'UPDATE cn_items SET code = ?, name = ?, unit = ?, min_milli = ?, std_cost = ?, note = ?, active = ?, updated_at = ? WHERE id = ?',
        i.code,
        i.name,
        i.unit,
        i.minMilli,
        i.stdCost,
        i.note,
        i.active ? 1 : 0,
        now,
        id,
      );
      ctx.audit(actor, 'item.update', 'item', id, { before: { name: cur.name, stdCost: cur.std_cost }, after: { name: i.name, stdCost: i.stdCost } });
    } else {
      ctx.db.run(
        'INSERT INTO cn_items(id, code, name, unit, min_milli, std_cost, note, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
        iid,
        i.code,
        i.name,
        i.unit,
        i.minMilli,
        i.stdCost,
        i.note,
        i.active ? 1 : 0,
        now,
        now,
      );
      ctx.audit(actor, 'item.create', 'item', iid, { code: i.code, name: i.name });
    }
  });
  ctx.notify('catalog');
  return getItem(ctx, iid);
}

// ---------------------------------------------------------------- lô & sổ kho

export function insertLotTx(ctx: AppContext, actor: Actor | null, l: { itemId: string; qtyMilli: number; unitCost: number; source: 'purchase' | 'opening' | 'return'; supplier?: string; supplierRef?: string; note?: string }): string {
  const id = uuidv7();
  const day = shopDay(ctx);
  requireItem(ctx, l.itemId);
  ctx.db.run(
    `INSERT INTO cn_lots(id, code, item_id, qty_in_milli, qty_left_milli, unit_cost, source, supplier, supplier_ref, received_at, note, created_by)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    genCode('LO', day, nextDailySeq(ctx, 'lot', day)),
    l.itemId,
    l.qtyMilli,
    l.qtyMilli,
    l.unitCost,
    l.source,
    l.supplier ?? '',
    l.supplierRef ?? '',
    ctx.now(),
    l.note ?? '',
    actor?.userId ?? null,
  );
  return id;
}

export function insertMoveTx(
  ctx: AppContext,
  actor: Actor | null,
  m: { itemId: string; lotId: string; kind: MoveKind; qtyMilli: number; unitCost: number; projectId?: string | null; taskId?: string | null; reason?: string; clientKey?: string | null },
): number {
  const amount = valueOf(m.qtyMilli, m.unitCost);
  ctx.db.run(
    'INSERT INTO cn_moves(id, item_id, lot_id, kind, qty_milli, unit_cost, amount, project_id, task_id, reason, client_key, user_id, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    uuidv7(),
    m.itemId,
    m.lotId,
    m.kind,
    m.qtyMilli,
    m.unitCost,
    amount,
    m.projectId ?? null,
    m.taskId ?? null,
    m.reason ?? '',
    m.clientKey ?? null,
    actor?.userId ?? null,
    ctx.now(),
  );
  return amount;
}

/** Cộng / trừ một lô và ghi sổ. Không cho lô âm (BR-C03). Trả về giá trị (có dấu). */
export function moveLotTx(ctx: AppContext, actor: Actor | null, lot: Row, delta: number, m: { kind: MoveKind; projectId?: string | null; taskId?: string | null; reason?: string; clientKey?: string | null }): number {
  const cur = ctx.db.get<Row>('SELECT qty_left_milli FROM cn_lots WHERE id = ?', lot.id)!.qty_left_milli as number;
  if (cur + delta < 0) throw conflict('LOT_SHORT', `Lô ${lot.code} chỉ còn ${cur / 1000}`);
  ctx.db.run('UPDATE cn_lots SET qty_left_milli = qty_left_milli + ? WHERE id = ?', delta, lot.id);
  return insertMoveTx(ctx, actor, { itemId: lot.item_id, lotId: lot.id, qtyMilli: delta, unitCost: lot.unit_cost, ...m });
}

/** Chọn lô để lấy ra qtyMilli: lô nhập trước xuất trước (BR-C04); lotId = đúng lô chỉ định. Không đủ thì SHORTAGE (409). */
export function pickLots(ctx: AppContext, itemId: string, qtyMilli: number, lotId?: string | null): { lot: Row; qty: number }[] {
  const item = requireItem(ctx, itemId);
  if (lotId) {
    const lot = ctx.db.get<Row>('SELECT * FROM cn_lots WHERE id = ? AND item_id = ?', lotId, itemId);
    if (!lot) throw badRequest('Lô không đúng vật tư');
    if (lot.qty_left_milli < qtyMilli) throw conflict('SHORTAGE', `Lô ${lot.code} không đủ: còn ${lot.qty_left_milli / 1000} ${item.unit}`);
    return [{ lot, qty: qtyMilli }];
  }
  const lots = ctx.db.all<Row>('SELECT * FROM cn_lots WHERE item_id = ? AND qty_left_milli > 0 ORDER BY received_at, code', itemId);
  const out: { lot: Row; qty: number }[] = [];
  let need = qtyMilli;
  for (const lot of lots) {
    if (need <= 0) break;
    const take = Math.min(need, lot.qty_left_milli);
    out.push({ lot, qty: take });
    need -= take;
  }
  if (need > 0) {
    const have = qtyMilli - need;
    throw conflict('SHORTAGE', `Không đủ ${item.name}: cần ${qtyMilli / 1000}, còn ${have / 1000} ${item.unit}`, [{ itemId, name: item.name, needMilli: qtyMilli, stockMilli: have }]);
  }
  return out;
}

function lotDto(r: Row): LotDto {
  return {
    id: r.id,
    code: r.code,
    itemId: r.item_id,
    itemCode: r.item_code,
    itemName: r.item_name,
    unit: r.unit,
    qtyInMilli: r.qty_in_milli,
    qtyLeftMilli: r.qty_left_milli,
    unitCost: r.unit_cost,
    source: r.source,
    supplier: r.supplier,
    supplierRef: r.supplier_ref,
    receivedAt: r.received_at,
    note: r.note,
  };
}

const LOT_SQL = `SELECT l.*, i.code AS item_code, i.name AS item_name, i.unit FROM cn_lots l JOIN cn_items i ON i.id = l.item_id`;

export function getLot(ctx: AppContext, id: string): LotDto {
  const r = ctx.db.get<Row>(`${LOT_SQL} WHERE l.id = ?`, id);
  if (!r) throw notFound('Lô');
  return lotDto(r);
}

export function listLots(ctx: AppContext, actor: Actor, q: z.infer<typeof LotQuery>): LotDto[] {
  requireAny(actor, ['project.view', 'stock.manage']);
  const where: string[] = [];
  const args: Param[] = [];
  if (!q.all) where.push('l.qty_left_milli > 0');
  if (q.itemId) {
    where.push('l.item_id = ?');
    args.push(q.itemId);
  }
  if (q.q) {
    where.push('(l.code LIKE ? OR i.name LIKE ? OR i.code LIKE ? OR l.supplier_ref LIKE ? OR l.supplier LIKE ?)');
    args.push(...Array<string>(5).fill(`%${q.q}%`));
  }
  return ctx.db.all<Row>(`${LOT_SQL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY i.name, l.received_at DESC LIMIT 1000`, ...args).map(lotDto);
}

/** Nhập kho một lô mua về / tồn đầu kỳ. */
export function receipt(ctx: AppContext, actor: Actor, i: z.infer<typeof ReceiptInput>): LotDto {
  requirePerm(actor, 'stock.manage');
  let lotId = '';
  ctx.db.tx(() => {
    const dup = ctx.db.get<Row>('SELECT lot_id FROM cn_moves WHERE client_key = ?', i.clientKey);
    if (dup) {
      lotId = dup.lot_id;
      return;
    }
    const item = requireItem(ctx, i.itemId);
    lotId = insertLotTx(ctx, actor, { itemId: i.itemId, qtyMilli: i.qtyMilli, unitCost: i.unitCost, source: i.source, supplier: i.supplier, supplierRef: i.supplierRef, note: i.note });
    insertMoveTx(ctx, actor, { itemId: i.itemId, lotId, kind: 'in', qtyMilli: i.qtyMilli, unitCost: i.unitCost, reason: i.supplier || i.note, clientKey: i.clientKey });
    ctx.audit(actor, 'stock.in', 'item', i.itemId, { item: item.name, qty: i.qtyMilli, unitCost: i.unitCost, supplier: i.supplier });
  });
  ctx.notify('stock');
  return getLot(ctx, lotId);
}

/** Hao hụt / hủy hoặc kiểm kê một lô trong kho — bắt buộc lý do (BR-C05). */
export function adjustLot(ctx: AppContext, actor: Actor, id: string, i: z.infer<typeof LotAdjustInput>): LotDto {
  requirePerm(actor, 'stock.manage');
  ctx.db.tx(() => {
    if (ctx.db.get('SELECT 1 FROM cn_moves WHERE client_key = ?', i.clientKey)) return;
    const lot = ctx.db.get<Row>('SELECT * FROM cn_lots WHERE id = ?', id);
    if (!lot) throw notFound('Lô');
    if (i.kind === 'scrap' && i.qtyMilli <= 0) throw badRequest('Số lượng phải lớn hơn 0');
    const delta = i.kind === 'scrap' ? -i.qtyMilli : i.qtyMilli - lot.qty_left_milli;
    if (delta === 0) return;
    const amount = moveLotTx(ctx, actor, lot, delta, { kind: i.kind, reason: i.reason, clientKey: i.clientKey });
    ctx.audit(actor, `stock.${i.kind}`, 'lot', id, { code: lot.code, delta, amount, reason: i.reason });
  });
  ctx.notify('stock');
  return getLot(ctx, id);
}

export function listMoves(ctx: AppContext, actor: Actor, q: z.infer<typeof MoveQuery>): MoveDto[] {
  requireAny(actor, ['project.view', 'stock.manage']);
  const where: string[] = [];
  const args: Param[] = [];
  const tz = getShop(ctx).timezone || undefined;
  if (q.itemId) {
    where.push('m.item_id = ?');
    args.push(q.itemId);
  }
  if (q.projectId) {
    where.push('m.project_id = ?');
    args.push(q.projectId);
  }
  if (q.kind) {
    where.push('m.kind = ?');
    args.push(q.kind);
  }
  if (q.from) {
    where.push('m.created_at >= ?');
    args.push(dayStartMs(q.from, tz));
  }
  if (q.to) {
    where.push('m.created_at < ?');
    args.push(dayStartMs(q.to, tz) + 86_400_000);
  }
  const rows = ctx.db.all<Row>(
    `SELECT m.*, i.name AS item_name, i.unit, l.code AS lot_code, l.supplier, p.code AS project_code, t.name AS task_name
     FROM cn_moves m JOIN cn_items i ON i.id = m.item_id JOIN cn_lots l ON l.id = m.lot_id
     LEFT JOIN cn_projects p ON p.id = m.project_id LEFT JOIN cn_tasks t ON t.id = m.task_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY m.created_at DESC, m.id DESC LIMIT ?`,
    ...args,
    q.limit,
  );
  return rows.map((r) => ({
    id: r.id,
    itemId: r.item_id,
    itemName: r.item_name,
    unit: r.unit,
    lotId: r.lot_id,
    lotCode: r.lot_code,
    kind: r.kind,
    qtyMilli: r.qty_milli,
    unitCost: r.unit_cost,
    amount: r.amount,
    refCode: r.project_code ?? (r.kind === 'in' ? r.supplier : ''),
    taskName: r.task_name ?? '',
    reason: r.reason,
    user: userName(ctx, r.user_id),
    createdAt: r.created_at,
  }));
}
