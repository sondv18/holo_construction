// SPDX-License-Identifier: GPL-3.0-or-later
// Xuất Excel chứng từ thu chi hằng ngày (dùng khuôn Excel đơn của các app HOLO), cất cạnh bản sao lưu (tùy chọn trong Cài đặt › Dữ liệu, mặc định bật).
// File Excel đọc được bằng Excel/Google Sheets mà không cần phần mềm: phòng khi máy hỏng hoặc cần đối chiếu nhanh.
//
// KHUÔN CHUNG cho các app HOLO (bản mẫu: HOLO POS): phần riêng của từng ngành chỉ là hàm dailyOrderSheets() bên dưới
// (đơn là gì, cột nào). Phần còn lại (lịch xuất, tên file, giữ 5 bản, tải về) giữ nguyên.
// App này chưa có thư mục sao lưu ngoài nên file chỉ nằm trong <thư mục sao lưu>/excel/.
import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import type { AppContext } from '../core/context.ts';
import { backupOptions } from '../core/backup.ts';
import { badRequest, notFound } from '../core/errors.ts';
import type { Row } from '../db/database.ts';
import { dayStartMs } from './reports.ts';
import { getShop, shopDay } from './shop.ts';

/** Số file Excel giữ lại. */
export const ORDERS_EXCEL_KEEP = 5;
/** Khi máy tắt nhiều ngày, lúc bật lại xuất bù tối đa từng này ngày gần nhất. */
const CATCH_UP_DAYS = ORDERS_EXCEL_KEEP;
const PREFIX = 'DonHang_';
const NAME_RE = /^DonHang_\d{4}-\d{2}-\d{2}\.xlsx$/;
const SETTING = 'backupOrdersExcel';
const META_LAST = 'orders_excel_last_day';

export interface SheetColumn {
  key: string;
  header: string;
  type?: 'text' | 'money' | 'number' | 'datetime';
}
export interface Sheet {
  title: string;
  columns: SheetColumn[];
  rows: Record<string, string | number | null | undefined>[];
}

export function ordersExcelEnabled(ctx: AppContext): boolean {
  return ctx.getSetting<boolean>(SETTING, true);
}
export function setOrdersExcelEnabled(ctx: AppContext, on: boolean): void {
  ctx.setSetting(SETTING, on);
}

export function ordersExcelDir(ctx: AppContext): string {
  const d = path.join(backupOptions(ctx.opts.dataDir).dir, 'excel');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

const fileName = (day: string) => `${PREFIX}${day}.xlsx`;
/** Cộng / trừ ngày trên lịch (yyyy-mm-dd), không phụ thuộc múi giờ. */
const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
};
/** Khoảng [00:00, 24:00) của một ngày theo múi giờ của đơn vị. */
function dayRange(ctx: AppContext, day: string): [number, number] {
  const tz = getShop(ctx).timezone || undefined;
  return [dayStartMs(day, tz), dayStartMs(addDays(day, 1), tz)];
}
/** Giờ dạng hh:mm dd/mm/yyyy theo múi giờ của đơn vị. */
function fmtTime(ctx: AppContext, ms: number | null | undefined): string {
  if (!ms) return '';
  const tz = getShop(ctx).timezone || undefined;
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).formatToParts(ms);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${g('hour')}:${g('minute')} ${g('day')}/${g('month')}/${g('year')}`;
}

/**
 * PHẦN RIÊNG TỪNG APP: các trang tính cho một ngày làm việc của đơn vị thi công, xếp theo công trình.
 * HOLO Construction: Phiếu thu (thu / hoàn tiền chủ đầu tư ghi trong ngày) + Mốc thanh toán (mốc lập đề nghị thanh toán trong ngày)
 * + Phiếu chi (chi phí khác ghi trong ngày, cả khoản đã hủy kèm lý do) + Xuất vật tư (xuất / trả vật tư cho công trình trong ngày).
 * Phiếu chi lọc theo giờ ghi phiếu (không theo ngày chi tự nhập) để khoản ghi lùi ngày không bị sót khỏi file.
 */
export function dailyOrderSheets(ctx: AppContext, day: string): Sheet[] {
  const [from, to] = dayRange(ctx, day);
  const method: Record<string, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', qr: 'Quét QR', card: 'Thẻ' };
  const expenseKind: Record<string, string> = { machine: 'Máy thi công', transport: 'Vận chuyển', site: 'Chi phí chung công trường', other: 'Khác' };
  const receipts = ctx.db.all<Row>(
    `SELECT r.*, p.code AS p_code, p.name AS p_name, p.client_name, u.full_name AS user_name
     FROM cn_receipts r JOIN cn_projects p ON p.id = r.project_id LEFT JOIN users u ON u.id = r.user_id
     WHERE r.created_at >= ? AND r.created_at < ? ORDER BY p.code, r.created_at`,
    from,
    to,
  );
  const milestones = ctx.db.all<Row>(
    `SELECT m.*, p.code AS p_code, p.name AS p_name, p.client_name, u.full_name AS user_name
     FROM cn_milestones m JOIN cn_projects p ON p.id = m.project_id LEFT JOIN users u ON u.id = m.billed_by
     WHERE m.billed_at >= ? AND m.billed_at < ? ORDER BY p.code, m.billed_at`,
    from,
    to,
  );
  const expenses = ctx.db.all<Row>(
    `SELECT e.*, p.code AS p_code, p.name AS p_name, t.code AS t_code, t.name AS t_name, u.full_name AS user_name
     FROM cn_expenses e JOIN cn_projects p ON p.id = e.project_id LEFT JOIN cn_tasks t ON t.id = e.task_id LEFT JOIN users u ON u.id = e.user_id
     WHERE e.created_at >= ? AND e.created_at < ? ORDER BY p.code, e.created_at`,
    from,
    to,
  );
  const moves = ctx.db.all<Row>(
    `SELECT m.*, p.code AS p_code, p.name AS p_name, t.code AS t_code, t.name AS t_name, i.code AS i_code, i.name AS i_name, i.unit, l.code AS lot_code, u.full_name AS user_name
     FROM cn_moves m JOIN cn_projects p ON p.id = m.project_id JOIN cn_items i ON i.id = m.item_id JOIN cn_lots l ON l.id = m.lot_id
          LEFT JOIN cn_tasks t ON t.id = m.task_id LEFT JOIN users u ON u.id = m.user_id
     WHERE m.kind IN ('issue','return') AND m.created_at >= ? AND m.created_at < ? ORDER BY p.code, m.created_at`,
    from,
    to,
  );
  const task = (r: Row) => (r.t_code ? `${r.t_code} ${r.t_name}` : '');
  const dmy = (d: string | null | undefined) => String(d ?? '').split('-').reverse().join('/');
  return [
    {
      title: 'Phiếu thu',
      columns: [
        { key: 'project', header: 'Mã công trình' },
        { key: 'projectName', header: 'Công trình' },
        { key: 'client', header: 'Chủ đầu tư' },
        { key: 'at', header: 'Giờ ghi', type: 'datetime' },
        { key: 'kind', header: 'Loại' },
        { key: 'method', header: 'Hình thức' },
        { key: 'amount', header: 'Số tiền', type: 'money' },
        { key: 'ref', header: 'Số chứng từ' },
        { key: 'user', header: 'Người ghi' },
        { key: 'reason', header: 'Lý do / ghi chú' },
      ],
      rows: receipts.map((r) => ({
        project: r.p_code,
        projectName: r.p_name,
        client: r.client_name,
        at: fmtTime(ctx, r.created_at),
        kind: r.kind === 'refund' ? 'Hoàn tiền' : 'Thu tiền',
        method: method[r.method] ?? r.method,
        amount: r.kind === 'refund' ? -r.amount : r.amount, // hoàn tiền ghi số âm để cộng cột ra số thực thu
        ref: r.ref,
        user: r.user_name ?? '',
        reason: r.reason,
      })),
    },
    {
      title: 'Mốc thanh toán',
      columns: [
        { key: 'project', header: 'Mã công trình' },
        { key: 'projectName', header: 'Công trình' },
        { key: 'client', header: 'Chủ đầu tư' },
        { key: 'name', header: 'Mốc thanh toán' },
        { key: 'at', header: 'Giờ đề nghị', type: 'datetime' },
        { key: 'dueDay', header: 'Hạn' },
        { key: 'amount', header: 'Giá trị mốc', type: 'money' },
        { key: 'retention', header: 'Giữ lại bảo hành', type: 'money' },
        { key: 'payable', header: 'Đề nghị thanh toán', type: 'money' },
        { key: 'user', header: 'Người lập' },
      ],
      rows: milestones.map((m) => ({
        project: m.p_code,
        projectName: m.p_name,
        client: m.client_name,
        name: m.name,
        at: fmtTime(ctx, m.billed_at),
        dueDay: dmy(m.due_day),
        amount: m.amount,
        retention: m.retention,
        payable: m.amount - m.retention,
        user: m.user_name ?? '',
      })),
    },
    {
      title: 'Phiếu chi',
      columns: [
        { key: 'project', header: 'Mã công trình' },
        { key: 'projectName', header: 'Công trình' },
        { key: 'at', header: 'Giờ ghi', type: 'datetime' },
        { key: 'day', header: 'Ngày chi' },
        { key: 'kind', header: 'Loại chi' },
        { key: 'task', header: 'Hạng mục' },
        { key: 'payee', header: 'Người nhận' },
        { key: 'method', header: 'Hình thức' },
        { key: 'amount', header: 'Số tiền', type: 'money' },
        { key: 'status', header: 'Trạng thái' },
        { key: 'note', header: 'Nội dung / lý do hủy' },
        { key: 'user', header: 'Người ghi' },
      ],
      rows: expenses.map((e) => ({
        project: e.p_code,
        projectName: e.p_name,
        at: fmtTime(ctx, e.created_at),
        day: dmy(e.day),
        kind: expenseKind[e.kind] ?? e.kind,
        task: task(e),
        payee: e.payee,
        method: method[e.method] ?? e.method,
        amount: e.amount,
        status: e.cancelled_at ? 'Đã hủy' : 'Hiệu lực',
        note: e.cancelled_at ? `${e.note} · Hủy: ${e.cancel_reason}` : e.note,
        user: e.user_name ?? '',
      })),
    },
    {
      title: 'Xuất vật tư',
      columns: [
        { key: 'project', header: 'Mã công trình' },
        { key: 'projectName', header: 'Công trình' },
        { key: 'at', header: 'Giờ xuất', type: 'datetime' },
        { key: 'kind', header: 'Loại' },
        { key: 'task', header: 'Hạng mục' },
        { key: 'itemCode', header: 'Mã vật tư' },
        { key: 'item', header: 'Vật tư' },
        { key: 'unit', header: 'Đơn vị' },
        { key: 'lot', header: 'Lô' },
        { key: 'qty', header: 'Số lượng', type: 'number' },
        { key: 'unitCost', header: 'Đơn giá', type: 'money' },
        { key: 'amount', header: 'Thành tiền', type: 'money' },
        { key: 'reason', header: 'Lý do' },
        { key: 'user', header: 'Người xuất' },
      ],
      rows: moves.map((m) => ({
        project: m.p_code,
        projectName: m.p_name,
        at: fmtTime(ctx, m.created_at),
        kind: m.kind === 'return' ? 'Trả về kho' : 'Xuất cho công trình',
        task: task(m),
        itemCode: m.i_code,
        item: m.i_name,
        unit: m.unit,
        lot: m.lot_code,
        qty: -m.qty_milli / 1000, // xuất = số dương, trả về kho = số âm
        unitCost: m.unit_cost,
        amount: -m.amount,
        reason: m.reason,
        user: m.user_name ?? '',
      })),
    },
  ];
}

async function sheetsToXlsx(sheets: Sheet[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = wb.addWorksheet(s.title.slice(0, 31), { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({
      header: c.header,
      key: c.key,
      width: c.type === 'money' || c.type === 'number' ? 14 : c.type === 'datetime' ? 18 : Math.max(14, c.header.length + 4),
      style: c.type === 'money' ? { numFmt: '#,##0' } : c.type === 'number' ? { numFmt: '#,##0.###' } : {},
    }));
    const h = ws.getRow(1);
    h.font = { bold: true };
    h.eachCell((c) => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    });
    for (const r of s.rows) ws.addRow(r);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function prune(dir: string): void {
  const files = fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse();
  for (const f of files.slice(ORDERS_EXCEL_KEEP)) fs.rmSync(path.join(dir, f), { force: true });
}

/** Ghi file Excel của một ngày yyyy-mm-dd (ghi đè nếu đã có). Ngày không có đơn thì không tạo file. Trả tên file hoặc null. */
export async function exportOrdersExcel(ctx: AppContext, day: string): Promise<string | null> {
  const sheets = dailyOrderSheets(ctx, day);
  if (sheets.every((s) => s.rows.length === 0)) return null;
  const name = fileName(day);
  const dir = ordersExcelDir(ctx);
  fs.writeFileSync(path.join(dir, name), await sheetsToXlsx(sheets));
  prune(dir);
  return name;
}

/**
 * Gọi định kỳ. Xuất các ngày đã kết thúc (theo múi giờ của đơn vị) chưa xuất, tối đa CATCH_UP_DAYS ngày gần nhất.
 * Ngày hôm nay chưa xuất vì còn đang làm.
 */
export async function runDailyOrdersExcel(ctx: AppContext): Promise<string[]> {
  if (!ordersExcelEnabled(ctx)) return [];
  const today = shopDay(ctx);
  const yesterday = addDays(today, -1);
  const last = ctx.getMeta(META_LAST) ?? '';
  if (last >= yesterday) return [];
  const done: string[] = [];
  for (let back = CATCH_UP_DAYS; back >= 1; back--) {
    const day = addDays(today, -back);
    if (day <= last) continue;
    const name = await exportOrdersExcel(ctx, day);
    if (name) done.push(name);
  }
  ctx.setMeta(META_LAST, yesterday);
  return done;
}

/** Kiểm tra mỗi giờ (cùng nhịp sao lưu hằng ngày). */
export function scheduleDailyOrdersExcel(ctx: AppContext, log: (msg: string, err?: unknown) => void): NodeJS.Timeout {
  const tick = () => {
    runDailyOrdersExcel(ctx).then(
      (files) => files.length && log(`orders excel ok: ${files.join(', ')}`),
      (e) => log('daily orders excel failed', e),
    );
  };
  setTimeout(tick, 90_000).unref();
  const t = setInterval(tick, 3600_000);
  t.unref();
  return t;
}

export function listOrdersExcel(ctx: AppContext): { name: string; size: number; createdAt: number }[] {
  const dir = ordersExcelDir(ctx);
  return fs
    .readdirSync(dir)
    .filter((f) => NAME_RE.test(f))
    .sort()
    .reverse()
    .map((f) => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, createdAt: st.mtimeMs };
    });
}

export function readOrdersExcel(ctx: AppContext, name: string): Buffer {
  if (!NAME_RE.test(name)) throw badRequest('Tên file không hợp lệ');
  const f = path.join(ordersExcelDir(ctx), name);
  if (!fs.existsSync(f)) throw notFound('File');
  return fs.readFileSync(f);
}
