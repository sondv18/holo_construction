// SPDX-License-Identifier: GPL-3.0-or-later
// Excel thu chi hằng ngày: tùy chọn sao lưu, mặc định bật, giữ 5 bản gần nhất.
// HOLO Construction: phiếu thu, mốc thanh toán, phiếu chi, vật tư xuất trong ngày theo công trình.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../apps/server/src/core/context.ts';
import type { ProjectDetailDto } from '../packages/shared/src/index.ts';
import { exportOrdersExcel, ordersExcelDir, runDailyOrdersExcel } from '../apps/server/src/app/ordersExcel.ts';
import { Client, makeApp, setupOwner } from './helpers.ts';

const DAY = 86_400_000;
// exceljs là phụ thuộc của apps/server, nạp từ đó để đọc lại file đã xuất.
const ExcelJS = createRequire(new URL('../apps/server/package.json', import.meta.url))('exceljs') as typeof import('exceljs');
let seq = 0;
const key = () => `k${++seq}-${Math.random().toString(36).slice(2)}`;
let tmp: string;
let app: FastifyInstance;
let ctx: AppContext;
let c: Client;
// 10:00 ngày 14/12/2026 giờ Việt Nam; đồng hồ nhích 1 giây mỗi lần đọc
let clock = Date.UTC(2026, 11, 14, 3, 0, 0);

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-xl-'));
  process.env.CN_BACKUP_DIR = tmp;
  clock = Date.UTC(2026, 11, 14, 3, 0, 0);
  ({ app, ctx } = await makeApp());
  ctx.opts.now = () => (clock += 1000);
  ctx.setSetting('shop', { timezone: 'Asia/Ho_Chi_Minh' });
  c = await setupOwner(app);
});
afterEach(async () => {
  await app.close();
  delete process.env.CN_BACKUP_DIR;
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** Công trình đang thi công: đề nghị mốc 5 tr (giữ lại 5%), thu 4,75 tr, chi 2 tr + 1 khoản hủy, xuất 15 bao xi măng (2 lô). */
async function makeDay() {
  const a = await c.ok<{ id: string }>('POST', '/items', { code: 'XM', name: 'Xi măng', unit: 'bao', stdCost: 100_000 });
  await c.ok('POST', '/lots', { clientKey: key(), itemId: a.id, qtyMilli: 10_000, unitCost: 90_000, supplier: 'NCC 1' });
  await c.ok('POST', '/lots', { clientKey: key(), itemId: a.id, qtyMilli: 20_000, unitCost: 110_000, supplier: 'NCC 1' });
  let p = await c.ok<ProjectDetailDto>('POST', '/projects', { clientKey: key(), name: 'Nhà anh Ba', clientName: 'Anh Ba', startDay: '2026-12-01', endDay: '2027-02-28', retentionBp: 500, warrantyMonths: 12 });
  const pid = p.project.id;
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${pid}/tasks`, {
    phaseId: p.phases[0]!.id,
    code: 'T1',
    name: 'Bê tông móng',
    unit: 'm3',
    qtyMilli: 10_000,
    unitPrice: 2_000_000,
    planStart: '2026-12-01',
    planEnd: '2026-12-20',
    materials: [{ itemId: a.id, perUnitMilli: 7000 }],
  });
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${pid}/milestones`, { name: 'Tạm ứng', amount: 5_000_000, sort: 1 });
  const m1 = p.milestones[0]!.id;
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${pid}/start`);
  const t1 = p.phases[0]!.tasks[0]!.id;
  await c.ok('POST', `/projects/${pid}/milestones/${m1}/bill`, { clientKey: key() });
  await c.ok('POST', `/projects/${pid}/receipts`, { clientKey: key(), method: 'cash', amount: 4_750_000 });
  await c.ok('POST', `/projects/${pid}/expenses`, { clientKey: key(), kind: 'machine', amount: 2_000_000, method: 'cash', day: '2026-12-14', taskId: t1, note: 'Thuê máy đầm' });
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${pid}/expenses`, { clientKey: key(), kind: 'transport', amount: 300_000, method: 'cash', day: '2026-12-13', note: 'Chở cát' });
  const wrong = p.expenses.find((e) => e.note === 'Chở cát')!.id;
  await c.ok('POST', `/expenses/${wrong}/cancel`, { reason: 'Ghi nhầm công trình' });
  await c.ok('POST', `/projects/${pid}/issue`, { clientKey: key(), itemId: a.id, qtyMilli: 15_000, taskId: t1 });
  return p;
}

describe('Excel thu chi hằng ngày', () => {
  it('mặc định bật; hôm nay chưa xuất, qua ngày thì xuất đúng 1 file có số liệu đúng; chạy lại không xuất trùng', async () => {
    expect((await c.ok('GET', '/backups/orders-excel')).enabled).toBe(true);
    const p = await makeDay();
    expect(await runDailyOrdersExcel(ctx)).toEqual([]); // ngày đang làm chưa xuất
    clock += DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual(['DonHang_2026-12-14.xlsx']);
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(ordersExcelDir(ctx), 'DonHang_2026-12-14.xlsx'));
    const rec = wb.getWorksheet('Phiếu thu')!;
    expect(rec.rowCount).toBe(2);
    expect(rec.getRow(2).getCell(1).value).toBe(p.project.code);
    expect(rec.getRow(2).getCell(4).value).toMatch(/^10:00 14\/12\/2026$/);
    expect(rec.getRow(2).getCell(6).value).toBe('Tiền mặt');
    expect(rec.getRow(2).getCell(7).value).toBe(4_750_000);
    expect(rec.getColumn(7).numFmt).toBe('#,##0');
    const ms = wb.getWorksheet('Mốc thanh toán')!;
    expect(ms.rowCount).toBe(2);
    expect(ms.getRow(2).getCell(4).value).toBe('Tạm ứng');
    expect(ms.getRow(2).getCell(8).value).toBe(250_000);
    expect(ms.getRow(2).getCell(9).value).toBe(4_750_000);
    const ex = wb.getWorksheet('Phiếu chi')!;
    expect(ex.rowCount).toBe(3);
    expect(ex.getRow(2).getCell(9).value).toBe(2_000_000);
    expect(ex.getRow(2).getCell(10).value).toBe('Hiệu lực');
    expect(ex.getRow(3).getCell(4).value).toBe('13/12/2026'); // ghi lùi ngày vẫn có trong file của ngày ghi
    expect(ex.getRow(3).getCell(10).value).toBe('Đã hủy');
    expect(ex.getRow(3).getCell(11).value).toContain('Ghi nhầm công trình');
    const mv = wb.getWorksheet('Xuất vật tư')!;
    expect(mv.rowCount).toBe(3); // 10 bao lô 1 + 5 bao lô 2
    expect(mv.getRow(2).getCell(10).value).toBe(10);
    expect(mv.getRow(2).getCell(12).value).toBe(900_000);
    expect(mv.getRow(3).getCell(10).value).toBe(5);
    expect(mv.getRow(3).getCell(12).value).toBe(550_000);
  });

  it('API liệt kê và tải về; người không có quyền cài đặt bị chặn; tên file lạ bị chặn', async () => {
    await makeDay();
    clock += DAY;
    await runDailyOrdersExcel(ctx);
    c = new Client(app);
    await c.login('owner', 'owner12345'); // phiên cũ có thể hết hạn sau khi đồng hồ qua ngày
    const list = await c.ok('GET', '/backups/orders-excel');
    expect(list.keep).toBe(5);
    expect(list.items.map((f: { name: string }) => f.name)).toEqual(['DonHang_2026-12-14.xlsx']);
    const dl = await c.req('GET', '/backups/orders-excel/DonHang_2026-12-14.xlsx/download');
    expect(dl.statusCode).toBe(200);
    expect(dl.headers['content-type']).toContain('spreadsheetml');
    expect((await c.req('GET', '/backups/orders-excel/..%2Fcn.db/download')).statusCode).toBe(422);
    // Mật khẩu chỉ dùng trong test (cơ sở dữ liệu tạm trong bộ nhớ)
    await c.ok('POST', '/users', { username: 'quanly', fullName: 'Quản lý', role: 'manager', password: 'manager-test-1' });
    const m = new Client(app);
    await m.login('quanly', 'manager-test-1');
    expect((await m.req('GET', '/backups/orders-excel')).statusCode).toBe(403);
    expect((await m.req('GET', '/backups/orders-excel/DonHang_2026-12-14.xlsx/download')).statusCode).toBe(403);
    expect((await m.req('PUT', '/backups/orders-excel', { enabled: false })).statusCode).toBe(403);
  });

  it('giữ 5 bản gần nhất, không xóa file khác', async () => {
    await makeDay();
    const dir = ordersExcelDir(ctx);
    for (let d = 1; d <= 6; d++) fs.writeFileSync(path.join(dir, `DonHang_2026-12-0${d}.xlsx`), 'x');
    fs.writeFileSync(path.join(dir, 'ghi-chu.txt'), 'không phải file Excel thu chi, không được xóa');
    expect(await exportOrdersExcel(ctx, '2026-12-14')).toBe('DonHang_2026-12-14.xlsx');
    const kept = fs.readdirSync(dir).filter((f) => f.startsWith('DonHang_')).sort();
    expect(kept).toEqual(['DonHang_2026-12-03.xlsx', 'DonHang_2026-12-04.xlsx', 'DonHang_2026-12-05.xlsx', 'DonHang_2026-12-06.xlsx', 'DonHang_2026-12-14.xlsx']);
    expect(fs.existsSync(path.join(dir, 'ghi-chu.txt'))).toBe(true);
  });

  it('ngày không có chứng từ không tạo file; tắt tùy chọn thì không xuất; máy tắt nhiều ngày xuất bù', async () => {
    expect(await exportOrdersExcel(ctx, '2026-12-14')).toBeNull();
    expect((await c.ok('PUT', '/backups/orders-excel', { enabled: false })).enabled).toBe(false);
    expect((await c.ok('GET', '/backups/orders-excel')).enabled).toBe(false);
    await makeDay();
    clock += DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual([]);
    expect(fs.readdirSync(ordersExcelDir(ctx))).toEqual([]);
    ctx.setSetting('backupOrdersExcel', true);
    clock += 3 * DAY;
    expect(await runDailyOrdersExcel(ctx)).toEqual(['DonHang_2026-12-14.xlsx']);
  });
});
