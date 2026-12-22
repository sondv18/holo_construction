// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ đội thi công: mỗi mã BR-Cxx trong docs/02-dac-ta.md mục A11 có ít nhất một kiểm thử mang tên mã.
// Giờ giả lập cố định (2025-12-29), không phụ thuộc múi giờ máy chạy test.
import { describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../apps/server/src/core/context.ts';
import type { ItemDto, LotDto, ProjectDetailDto, TaskDto } from '../packages/shared/src/index.ts';
import { Client, makeApp, setupOwner } from './helpers.ts';

let seq = 0;
const key = () => `k${++seq}-${Math.random().toString(36).slice(2)}`;
const TODAY = '2025-12-29';

interface W {
  app: FastifyInstance;
  ctx: AppContext;
  c: Client;
  a: ItemDto; // xi măng: lô 1 10 bao @ 90.000 (nhập trước), lô 2 20 bao @ 110.000; dự toán 100.000
  b: ItemDto; // thép: 1.000 kg @ 20.000
  lotA1: LotDto;
  lotA2: LotDto;
  crew: string;
  w1: string; // 400.000 / công
  w2: string; // 300.000 / công
  p: ProjectDetailDto; // đã khởi công
  t1: TaskDto; // Móng: 10 m3 × 2.000.000; chi phí / m3 = 7 bao × 100.000 + 300.000 công + 50.000 khác = 1.050.000
  t2: TaskDto; // Thân: 100 kg × 30.000; chi phí / kg = 1,05 kg × 20.000 + 5.000 công = 26.000
  ph1: string;
  ph2: string;
  m1: string; // tạm ứng 5.000.000 (không gắn giai đoạn)
  m2: string; // sau móng 10.000.000 (gắn giai đoạn Móng)
}

const projectBody = (extra: Record<string, unknown> = {}) => ({
  clientKey: key(),
  name: 'Nhà thử',
  clientName: 'Chủ đầu tư thử',
  startDay: '2025-12-01',
  endDay: '2026-02-28',
  retentionBp: 500,
  warrantyMonths: 12,
  ...extra,
});

async function draftProject(c: Client, a: ItemDto, b: ItemDto, crew: string) {
  let p = await c.ok<ProjectDetailDto>('POST', '/projects', projectBody());
  const ph1 = p.phases[0]!.id;
  await c.ok('PUT', `/projects/${p.project.id}/phases/${ph1}`, { name: 'Móng', sort: 10 });
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${p.project.id}/phases`, { name: 'Thân', sort: 20 });
  const ph2 = p.phases.find((x) => x.name === 'Thân')!.id;
  await c.ok('POST', `/projects/${p.project.id}/tasks`, {
    phaseId: ph1,
    code: 'T1',
    name: 'Bê tông móng',
    unit: 'm3',
    qtyMilli: 10_000,
    unitPrice: 2_000_000,
    laborCost: 300_000,
    otherCost: 50_000,
    planStart: '2025-12-01',
    planEnd: '2025-12-20',
    crewId: crew,
    materials: [{ itemId: a.id, perUnitMilli: 7000 }],
  });
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${p.project.id}/tasks`, {
    phaseId: ph2,
    code: 'T2',
    name: 'Cốt thép cột',
    unit: 'kg',
    qtyMilli: 100_000,
    unitPrice: 30_000,
    laborCost: 5_000,
    planStart: '2025-12-15',
    planEnd: '2026-01-31',
    materials: [{ itemId: b.id, perUnitMilli: 1050 }],
  });
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${p.project.id}/milestones`, { name: 'Tạm ứng', amount: 5_000_000, sort: 1 });
  p = await c.ok<ProjectDetailDto>('POST', `/projects/${p.project.id}/milestones`, { name: 'Sau móng', amount: 10_000_000, phaseId: ph1, sort: 2 });
  return { p, ph1, ph2 };
}

async function makeSite(): Promise<W> {
  const { app, ctx } = await makeApp();
  let t = Date.UTC(2025, 11, 29, 5, 0, 0);
  ctx.opts.now = () => (t += 1000);
  const c = await setupOwner(app);
  const a = await c.ok<ItemDto>('POST', '/items', { code: 'XM', name: 'Xi măng', unit: 'bao', stdCost: 100_000, minMilli: 5000 });
  const b = await c.ok<ItemDto>('POST', '/items', { code: 'THEP', name: 'Thép', unit: 'kg', stdCost: 20_000 });
  const lotA1 = await c.ok<LotDto>('POST', '/lots', { clientKey: key(), itemId: a.id, qtyMilli: 10_000, unitCost: 90_000, supplier: 'NCC 1' });
  const lotA2 = await c.ok<LotDto>('POST', '/lots', { clientKey: key(), itemId: a.id, qtyMilli: 20_000, unitCost: 110_000, supplier: 'NCC 1' });
  await c.ok('POST', '/lots', { clientKey: key(), itemId: b.id, qtyMilli: 1_000_000, unitCost: 20_000 });
  const crew = (await c.ok<{ id: string }>('POST', '/crews', { code: 'D1', name: 'Đội 1' })).id;
  const w1 = (await c.ok<{ id: string }>('POST', '/workers', { code: 'W1', name: 'Thợ 1', crewId: crew, dailyWage: 400_000 })).id;
  const w2 = (await c.ok<{ id: string }>('POST', '/workers', { code: 'W2', name: 'Thợ 2', crewId: crew, dailyWage: 300_000 })).id;
  const d = await draftProject(c, a, b, crew);
  const p = await c.ok<ProjectDetailDto>('POST', `/projects/${d.p.project.id}/start`);
  const tasks = p.phases.flatMap((x) => x.tasks);
  return {
    app,
    ctx,
    c,
    a,
    b,
    lotA1,
    lotA2,
    crew,
    w1,
    w2,
    p,
    t1: tasks.find((x) => x.code === 'T1')!,
    t2: tasks.find((x) => x.code === 'T2')!,
    ph1: d.ph1,
    ph2: d.ph2,
    m1: p.milestones.find((m) => m.name === 'Tạm ứng')!.id,
    m2: p.milestones.find((m) => m.name === 'Sau móng')!.id,
  };
}

async function loginAs(w: W, username: string, role: string): Promise<Client> {
  // Mật khẩu chỉ dùng trong test (cơ sở dữ liệu tạm trong bộ nhớ)
  const password = `${username}-${Math.random().toString(36).slice(2)}`;
  await w.c.ok('POST', '/users', { username, fullName: username, role, password });
  const cl = new Client(w.app);
  await cl.login(username, password);
  return cl;
}

const pid = (w: W) => w.p.project.id;
const progress = (w: W, taskId: string, qtyMilli: number, day = TODAY) => w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/progress`, { clientKey: key(), taskId, day, qtyMilli });
const get = (w: W) => w.c.ok<ProjectDetailDto>('GET', `/projects/${pid(w)}`);

/** Làm xong hết khối lượng, nghiệm thu hai giai đoạn, bàn giao. */
async function finish(w: W): Promise<ProjectDetailDto> {
  await progress(w, w.t1.id, 10_000);
  await progress(w, w.t2.id, 100_000);
  await w.c.ok('POST', `/projects/${pid(w)}/phases/${w.ph1}/accept`, { clientKey: key(), passed: true, participants: 'Chủ đầu tư, tư vấn giám sát' });
  await w.c.ok('POST', `/projects/${pid(w)}/phases/${w.ph2}/accept`, { clientKey: key(), passed: true });
  return w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/complete`, {});
}

describe('Vật tư & kho theo lô', () => {
  it('BR-C01 mã vật tư không trùng; tồn = tổng các lô theo giá lô', async () => {
    const w = await makeSite();
    expect((await w.c.req('POST', '/items', { code: 'xm', name: 'Trùng', unit: 'bao' })).statusCode).toBe(409);
    const a = (await w.c.ok<ItemDto[]>('GET', '/items')).find((i) => i.id === w.a.id)!;
    expect(a.stockMilli).toBe(30_000);
    expect(a.value).toBe(10 * 90_000 + 20 * 110_000);
  });

  it('BR-C03 không lô nào âm; BR-C05 hao hụt / kiểm kê trong kho bắt buộc lý do', async () => {
    const w = await makeSite();
    expect((await w.c.req('POST', `/lots/${w.lotA1.id}/adjust`, { clientKey: key(), kind: 'scrap', qtyMilli: 1000, reason: '' })).statusCode).toBe(422);
    expect((await w.c.req('POST', `/lots/${w.lotA1.id}/adjust`, { clientKey: key(), kind: 'scrap', qtyMilli: 11_000, reason: 'Vỡ bao' })).statusCode).toBe(409);
    expect((await w.c.ok<LotDto>('POST', `/lots/${w.lotA1.id}/adjust`, { clientKey: key(), kind: 'scrap', qtyMilli: 1000, reason: 'Vỡ bao' })).qtyLeftMilli).toBe(9000);
    expect((await w.c.ok<LotDto>('POST', `/lots/${w.lotA1.id}/adjust`, { clientKey: key(), kind: 'count', qtyMilli: 8500, reason: 'Kiểm kê' })).qtyLeftMilli).toBe(8500);
    const audit = await w.c.ok<{ action: string }[]>('GET', '/audit?kind=stock');
    expect(audit.map((x) => x.action)).toEqual(expect.arrayContaining(['stock.scrap', 'stock.count']));
  });

  it('BR-C04 xuất cho công trình theo lô nhập trước, giá vật tư thực tế theo giá lô', async () => {
    const w = await makeSite();
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 15_000, taskId: w.t1.id });
    const m = p.materials.find((x) => x.itemId === w.a.id)!;
    expect(m.issuedMilli).toBe(15_000);
    expect(m.issuedValue).toBe(10 * 90_000 + 5 * 110_000);
    const lots = await w.c.ok<LotDto[]>('GET', `/lots?itemId=${w.a.id}&all=1`);
    expect(lots.find((l) => l.id === w.lotA1.id)!.qtyLeftMilli).toBe(0);
    expect(lots.find((l) => l.id === w.lotA2.id)!.qtyLeftMilli).toBe(15_000);
    const line = p.costLines.find((l) => l.taskId === w.t1.id)!;
    expect(line.actualMat).toBe(1_450_000);
  });
});

describe('Công trình, dự toán, tiến độ', () => {
  it('BR-C06 dự toán chỉ sửa khi đang lập; mã hạng mục không trùng; giai đoạn còn hạng mục không xóa', async () => {
    const w = await makeSite();
    const r = await w.c.req('PUT', `/projects/${pid(w)}/tasks/${w.t1.id}`, { phaseId: w.ph1, code: 'T1', name: 'x', unit: 'm3', qtyMilli: 1, unitPrice: 1, planStart: TODAY, planEnd: TODAY });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('BUDGET_LOCKED');
    const d = await draftProject(w.c, w.a, w.b, w.crew);
    const dup = await w.c.req('POST', `/projects/${d.p.project.id}/tasks`, { phaseId: d.ph1, code: 't1', name: 'Trùng', unit: 'm3', qtyMilli: 1000, unitPrice: 1, planStart: TODAY, planEnd: TODAY });
    expect(dup.statusCode).toBe(409);
    expect((await w.c.req('DELETE', `/projects/${d.p.project.id}/phases/${d.ph2}`)).statusCode).toBe(409);
  });

  it('BR-C07 khởi công cần hạng mục, chốt dự toán gốc (giá trị hợp đồng, chi phí dự toán)', async () => {
    const w = await makeSite();
    const empty = await w.c.ok<ProjectDetailDto>('POST', '/projects', projectBody());
    expect((await w.c.req('POST', `/projects/${empty.project.id}/start`)).statusCode).toBe(409);
    const m = w.p.project.money;
    expect(w.p.project.status).toBe('active');
    expect(m.contractValue).toBe(23_000_000);
    expect(m.baseValue).toBe(23_000_000);
    expect(m.budgetCost).toBe(10 * 1_050_000 + 100 * 26_000);
    expect(m.expectedProfit).toBe(23_000_000 - 13_100_000);
    expect(w.t1.baseQtyMilli).toBe(10_000);
    expect(w.t1.unitCost).toBe(1_050_000);
  });

  it('BR-C08 tổng mốc thanh toán không vượt giá trị hợp đồng; mốc đã đề nghị không sửa / xóa', async () => {
    const w = await makeSite();
    expect((await w.c.req('POST', `/projects/${pid(w)}/milestones`, { name: 'Quá', amount: 9_000_000 })).statusCode).toBe(409);
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    expect((await w.c.req('PUT', `/projects/${pid(w)}/milestones/${w.m1}`, { name: 'Sửa', amount: 1_000_000 })).statusCode).toBe(409);
    expect((await w.c.req('DELETE', `/projects/${pid(w)}/milestones/${w.m1}`)).statusCode).toBe(409);
  });

  it('BR-C09 tiến độ: % kế hoạch theo ngày, hạng mục quá hạn chưa xong là trễ; đổi kế hoạch sau khởi công cần lý do', async () => {
    const w = await makeSite();
    expect(w.t1.planProgress).toBe(100);
    expect(w.t1.late).toBe(true);
    expect(w.p.project.late).toBe(true);
    // T2: 15/12 → 31/01 = 48 ngày, tới 29/12 là 15 ngày
    expect(w.t2.planProgress).toBe(31.3);
    expect(w.t2.late).toBe(false);
    const body = { planStart: '2025-12-01', planEnd: '2026-01-10', crewId: w.crew };
    expect((await w.c.req('PUT', `/projects/${pid(w)}/tasks/${w.t1.id}/plan`, body)).statusCode).toBe(422);
    const p = await w.c.ok<ProjectDetailDto>('PUT', `/projects/${pid(w)}/tasks/${w.t1.id}/plan`, { ...body, reason: 'Mưa kéo dài' });
    expect(p.phases[0]!.tasks[0]!.late).toBe(false);
    expect(p.events.some((e) => e.kind === 'task_plan' && e.reason === 'Mưa kéo dài')).toBe(true);
    const audit = await w.c.ok<{ action: string; reason: string }[]>('GET', '/audit?kind=edit');
    expect(audit.find((a) => a.action === 'task.plan')!.reason).toBe('Mưa kéo dài');
  });
});

describe('Nhân công', () => {
  it('BR-C10 chấm công: không ngày tương lai, công nhân đang làm, tối đa 1,5 công / người / ngày', async () => {
    const w = await makeSite();
    const att = (body: Record<string, unknown>) => w.c.req('POST', `/projects/${pid(w)}/attendance`, { clientKey: key(), day: TODAY, ...body });
    expect((await att({ day: '2025-12-30', entries: [{ workerId: w.w1, unitsMilli: 1000 }] })).statusCode).toBe(422);
    await w.c.ok('PUT', `/workers/${w.w2}`, { code: 'W2', name: 'Thợ 2', crewId: w.crew, dailyWage: 300_000, active: false });
    expect((await att({ entries: [{ workerId: w.w2, unitsMilli: 1000 }] })).statusCode).toBe(422);
    expect((await att({ taskId: w.t1.id, entries: [{ workerId: w.w1, unitsMilli: 1000 }] })).statusCode).toBe(200);
    const over = await att({ taskId: w.t2.id, entries: [{ workerId: w.w1, unitsMilli: 1000 }] });
    expect(over.statusCode).toBe(409);
    expect(over.json().code).toBe('OVER_DAY');
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/attendance`, { clientKey: key(), day: TODAY, taskId: w.t2.id, entries: [{ workerId: w.w1, unitsMilli: 500 }] });
    const l = p.labor.find((x) => x.workerId === w.w1)!;
    expect(l.unitsMilli).toBe(1500);
    expect(l.amount).toBe(600_000);
    expect(p.costLines.find((x) => x.taskId === w.t1.id)!.actualLabor).toBe(400_000);
  });

  it('BR-C11 không chấm trùng cùng người, ngày, hạng mục; xóa chấm công cần lý do', async () => {
    const w = await makeSite();
    const body = () => ({ clientKey: key(), day: TODAY, taskId: w.t1.id, entries: [{ workerId: w.w2, unitsMilli: 1000 }] });
    await w.c.ok('POST', `/projects/${pid(w)}/attendance`, body());
    expect((await w.c.req('POST', `/projects/${pid(w)}/attendance`, body())).statusCode).toBe(409);
    const rows = await w.c.ok<{ id: string }[]>('GET', `/attendance?projectId=${pid(w)}`);
    expect((await w.c.req('POST', `/attendance/${rows[0]!.id}/delete`, { reason: '' })).statusCode).toBe(422);
    await w.c.ok('POST', `/attendance/${rows[0]!.id}/delete`, { reason: 'Chấm nhầm người' });
    expect((await get(w)).labor).toHaveLength(0);
    const audit = await w.c.ok<{ action: string }[]>('GET', '/audit?kind=cancel');
    expect(audit[0]!.action).toBe('attendance.delete');
  });

  it('BR-C23 trả công không vượt số còn nợ của người đó tại công trình', async () => {
    const w = await makeSite();
    await w.c.ok('POST', `/projects/${pid(w)}/attendance`, { clientKey: key(), day: TODAY, entries: [{ workerId: w.w1, unitsMilli: 1000 }] });
    expect((await w.c.req('POST', `/projects/${pid(w)}/wages`, { clientKey: key(), workerId: w.w1, amount: 500_000, method: 'cash' })).statusCode).toBe(409);
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/wages`, { clientKey: key(), workerId: w.w1, amount: 400_000, method: 'cash' });
    expect(p.labor[0]!.due).toBe(0);
    expect(p.project.money.laborDue).toBe(0);
  });
});

describe('Vật tư công trình', () => {
  it('BR-C12 xuất vượt định mức dự toán phải có lý do', async () => {
    const w = await makeSite();
    // định mức thép = 1,05 × 100 = 105 kg
    const r = await w.c.req('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.b.id, qtyMilli: 120_000, taskId: w.t2.id });
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('OVER_NORM');
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.b.id, qtyMilli: 120_000, taskId: w.t2.id, reason: 'Cắt nối nhiều' });
    expect(p.materials.find((m) => m.itemId === w.b.id)!.overBudget).toBe(true);
    const audit = await w.c.ok<{ action: string; reason: string }[]>('GET', '/audit?kind=stock');
    expect(audit.find((a) => a.action === 'stock.over_issue')!.reason).toBe('Cắt nối nhiều');
  });

  it('BR-C13 trả vật tư về đúng lô đã xuất, không quá số đã xuất', async () => {
    const w = await makeSite();
    await w.c.ok('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 15_000, taskId: w.t1.id });
    expect((await w.c.req('POST', `/projects/${pid(w)}/return`, { clientKey: key(), itemId: w.a.id, qtyMilli: 16_000 })).statusCode).toBe(409);
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/return`, { clientKey: key(), itemId: w.a.id, qtyMilli: 6000, taskId: w.t1.id });
    const lots = await w.c.ok<LotDto[]>('GET', `/lots?itemId=${w.a.id}&all=1`);
    // lô xuất gần nhất (lô 2: 5 bao) trả trước, phần còn lại về lô 1
    expect(lots.find((l) => l.id === w.lotA2.id)!.qtyLeftMilli).toBe(20_000);
    expect(lots.find((l) => l.id === w.lotA1.id)!.qtyLeftMilli).toBe(1000);
    expect(p.materials.find((m) => m.itemId === w.a.id)!.issuedValue).toBe(9 * 90_000);
  });

  it('BR-C14 hao hụt công trình = xuất ròng − định mức × khối lượng đã thực hiện', async () => {
    const w = await makeSite();
    await w.c.ok('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 15_000, taskId: w.t1.id });
    const p = await progress(w, w.t1.id, 2000);
    const m = p.materials.find((x) => x.itemId === w.a.id)!;
    expect(m).toMatchObject({ budgetMilli: 70_000, normDoneMilli: 14_000, issuedMilli: 15_000, lossMilli: 1000, lossPct: 7.1, overBudget: false });
  });
});

describe('Hiện trường', () => {
  it('BR-C15 khối lượng thực hiện: không vượt dự toán, không ngày tương lai, chỉ khi đang thi công', async () => {
    const w = await makeSite();
    const over = await w.c.req('POST', `/projects/${pid(w)}/progress`, { clientKey: key(), taskId: w.t1.id, day: TODAY, qtyMilli: 10_500 });
    expect(over.statusCode).toBe(409);
    expect(over.json().code).toBe('OVER_BUDGET');
    expect((await w.c.req('POST', `/projects/${pid(w)}/progress`, { clientKey: key(), taskId: w.t1.id, day: '2026-01-05', qtyMilli: 1000 })).statusCode).toBe(422);
    const p = await progress(w, w.t1.id, 4000);
    const t1 = p.phases[0]!.tasks[0]!;
    expect(t1.doneMilli).toBe(4000);
    expect(t1.progress).toBe(40);
    expect(p.project.money.doneValue).toBe(8_000_000);
    expect(p.project.progress).toBe(34.8);
    const d = await draftProject(w.c, w.a, w.b, w.crew);
    const tid = d.p.phases[0]!.tasks[0]!.id;
    expect((await w.c.req('POST', `/projects/${d.p.project.id}/progress`, { clientKey: key(), taskId: tid, day: TODAY, qtyMilli: 1000 })).statusCode).toBe(409);
  });

  it('BR-C16 nhật ký và ảnh hiện trường: chỉ khi thi công / bảo hành, ảnh kiểm định dạng thật', async () => {
    const w = await makeSite();
    let p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/diaries`, { clientKey: key(), day: TODAY, weather: 'Nắng', headcount: 6, content: 'Đổ bê tông móng' });
    const diary = p.diaries[0]!;
    expect(diary).toMatchObject({ weather: 'Nắng', headcount: 6, user: 'Chủ' });
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221bc330000000049454e44ae426082', 'hex');
    const fake = `data:image/png;base64,${Buffer.from('not an image').toString('base64')}`;
    expect((await w.c.req('POST', `/projects/${pid(w)}/photos`, { clientKey: key(), dataUrl: fake })).statusCode).toBe(422);
    p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/photos`, { clientKey: key(), dataUrl: `data:image/png;base64,${png.toString('base64')}`, caption: 'Móng trục A', diaryId: diary.id });
    expect(p.diaries[0]!.photos).toHaveLength(1);
    const img = await w.c.req('GET', `/photos/${p.photos[0]!.id}`);
    expect(img.statusCode).toBe(200);
    expect(img.headers['content-type']).toBe('image/png');
    expect(img.rawPayload.equals(png)).toBe(true);
    const d = await draftProject(w.c, w.a, w.b, w.crew);
    expect((await w.c.req('POST', `/projects/${d.p.project.id}/diaries`, { clientKey: key(), day: TODAY, content: 'x' })).statusCode).toBe(409);
  });

  it('BR-C17 nghiệm thu giai đoạn: đủ khối lượng mới đạt (thiếu cần quyền duyệt + lý do), không đạt cần lý do, đạt thì khóa khối lượng', async () => {
    const w = await makeSite();
    await progress(w, w.t1.id, 8000);
    const url = `/projects/${pid(w)}/phases/${w.ph1}/accept`;
    const eng = await loginAs(w, 'kt1', 'engineer');
    expect((await eng.req('POST', url, { clientKey: key(), passed: true, reason: 'Cho qua' })).statusCode).toBe(409);
    expect((await eng.req('POST', url, { clientKey: key(), passed: false })).statusCode).toBe(422);
    await eng.ok('POST', url, { clientKey: key(), passed: false, reason: 'Rỗ mặt bê tông' });
    expect((await w.c.req('POST', url, { clientKey: key(), passed: true })).json().code).toBe('NOT_DONE');
    let p = await w.c.ok<ProjectDetailDto>('POST', url, { clientKey: key(), passed: true, reason: 'Phần còn lại chuyển giai đoạn sau', participants: 'Tư vấn giám sát' });
    expect(p.phases[0]!.accepted).toBe(true);
    expect(p.events.map((e) => e.kind)).toEqual(expect.arrayContaining(['accept', 'accept_fail']));
    expect((await w.c.req('POST', `/projects/${pid(w)}/progress`, { clientKey: key(), taskId: w.t1.id, day: TODAY, qtyMilli: 1000 })).json().code).toBe('PHASE_ACCEPTED');
    expect((await w.c.req('POST', url, { clientKey: key(), passed: true })).statusCode).toBe(409);
    const audit = await w.c.ok<{ action: string }[]>('GET', '/audit?kind=site');
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['phase.accept', 'phase.accept_short', 'phase.accept_fail']));
    // giai đoạn đạt → mốc gắn giai đoạn đủ điều kiện đề nghị thanh toán
    p = await get(w);
    expect(p.milestones.find((m) => m.id === w.m2)!.status).toBe('ready');
  });
});

describe('Phát sinh', () => {
  it('BR-C18 phát sinh: đề xuất có lý do, chỉ người có quyền duyệt; duyệt mới cập nhật dự toán, giữ dự toán gốc', async () => {
    const w = await makeSite();
    await progress(w, w.t1.id, 5000);
    const foreman = await loginAs(w, 'dt1', 'foreman');
    const eng = await loginAs(w, 'kt2', 'engineer');
    const body = {
      clientKey: key(),
      title: 'Mở rộng móng',
      reason: 'Địa chất yếu hơn khảo sát',
      lines: [
        { taskId: w.t1.id, deltaQtyMilli: 2000 },
        { task: { phaseId: w.ph2, code: 'N1', name: 'Chống thấm sàn mái', unit: 'm2', qtyMilli: 50_000, unitPrice: 120_000, laborCost: 30_000, planStart: TODAY, planEnd: '2026-01-15' } },
      ],
    };
    expect((await foreman.req('POST', `/projects/${pid(w)}/changes`, body)).statusCode).toBe(403);
    let p = await eng.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/changes`, body);
    const ch = p.changes[0]!;
    expect(ch).toMatchObject({ status: 'pending', valueDelta: 2 * 2_000_000 + 50 * 120_000, costDelta: 2 * 1_050_000 + 50 * 30_000 });
    expect(p.project.money.contractValue).toBe(23_000_000);
    expect((await eng.req('POST', `/changes/${ch.id}/decide`, { approve: true })).statusCode).toBe(403);
    p = await w.c.ok<ProjectDetailDto>('POST', `/changes/${ch.id}/decide`, { approve: true, note: 'Đồng ý' });
    expect(p.project.money).toMatchObject({ contractValue: 33_000_000, baseValue: 23_000_000, changeValue: 10_000_000 });
    const t1 = p.phases[0]!.tasks.find((t) => t.code === 'T1')!;
    expect([t1.qtyMilli, t1.baseQtyMilli]).toEqual([12_000, 10_000]);
    expect(p.phases[1]!.tasks.find((t) => t.code === 'N1')!.origin).toBe('change');
    expect((await w.c.req('POST', `/changes/${ch.id}/decide`, { approve: true })).statusCode).toBe(409);
    // giảm dưới khối lượng đã làm thì chặn; từ chối cần lý do
    const down = await eng.req('POST', `/projects/${pid(w)}/changes`, { clientKey: key(), title: 'Giảm', reason: 'Đổi thiết kế', lines: [{ taskId: w.t1.id, deltaQtyMilli: -8000 }] });
    expect(down.json().code).toBe('BELOW_DONE');
    p = await eng.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/changes`, { clientKey: key(), title: 'Giảm', reason: 'Đổi thiết kế', lines: [{ taskId: w.t1.id, deltaQtyMilli: -1000 }] });
    const ch2 = p.changes.find((c) => c.status === 'pending')!;
    expect((await w.c.req('POST', `/changes/${ch2.id}/decide`, { approve: false })).statusCode).toBe(422);
    p = await w.c.ok<ProjectDetailDto>('POST', `/changes/${ch2.id}/decide`, { approve: false, note: 'Giữ thiết kế cũ' });
    expect(p.project.money.contractValue).toBe(33_000_000);
  });
  it('BR-C19 hạng mục mới trong phát sinh: mã không trùng, không vào giai đoạn đã nghiệm thu; còn phát sinh chờ duyệt thì chưa bàn giao', async () => {
    const w = await makeSite();
    const newTask = (phaseId: string, code: string) => ({ phaseId, code, name: 'Hạng mục thêm', unit: 'm2', qtyMilli: 10_000, unitPrice: 100_000, planStart: TODAY, planEnd: TODAY });
    const dup = await w.c.req('POST', `/projects/${pid(w)}/changes`, { clientKey: key(), title: 'Thêm', reason: 'Chủ đầu tư yêu cầu', lines: [{ task: newTask(w.ph2, 'T1') }] });
    expect(dup.json().code).toBe('DUPLICATE');
    await progress(w, w.t1.id, 10_000);
    await w.c.ok('POST', `/projects/${pid(w)}/phases/${w.ph1}/accept`, { clientKey: key(), passed: true });
    const closed = await w.c.req('POST', `/projects/${pid(w)}/changes`, { clientKey: key(), title: 'Thêm', reason: 'Chủ đầu tư yêu cầu', lines: [{ task: newTask(w.ph1, 'N9') }] });
    expect(closed.json().code).toBe('PHASE_ACCEPTED');
    // đề xuất chưa duyệt không đổi dự toán, và chặn bàn giao
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/changes`, { clientKey: key(), title: 'Thêm', reason: 'Chủ đầu tư yêu cầu', lines: [{ task: newTask(w.ph2, 'N9') }] });
    expect(p.phases.flatMap((x) => x.tasks).some((t) => t.code === 'N9')).toBe(false);
    await progress(w, w.t2.id, 100_000);
    await w.c.ok('POST', `/projects/${pid(w)}/phases/${w.ph2}/accept`, { clientKey: key(), passed: true });
    expect((await w.c.req('POST', `/projects/${pid(w)}/complete`, {})).json().code).toBe('CHANGES_PENDING');
  });
});

describe('Thầu phụ, chi phí', () => {
  it('BR-C20 nghiệm thu khối lượng thầu phụ không vượt giá trị hợp đồng thầu phụ', async () => {
    const w = await makeSite();
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/subcontracts`, { clientKey: key(), partner: 'Thầu phụ điện', scope: 'Điện', value: 10_000_000, retentionBp: 1000, taskId: w.t2.id });
    const s = p.subcontracts[0]!;
    expect(s.code).toMatch(/^TP/);
    await w.c.ok('POST', `/subcontracts/${s.id}/accept`, { clientKey: key(), amount: 6_000_000, day: TODAY });
    expect((await w.c.req('POST', `/subcontracts/${s.id}/accept`, { clientKey: key(), amount: 5_000_000, day: TODAY })).statusCode).toBe(409);
    const q = await get(w);
    expect(q.subcontracts[0]).toMatchObject({ accepted: 6_000_000, retentionHeld: 600_000, payable: 5_400_000 });
    expect(q.costLines.find((l) => l.taskId === w.t2.id)!.actualSub).toBe(6_000_000);
  });

  it('BR-C21 thanh toán thầu phụ không vượt phần đã nghiệm thu trừ giữ lại', async () => {
    const w = await makeSite();
    const s = (await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/subcontracts`, { clientKey: key(), partner: 'TP', scope: 'Sơn', value: 10_000_000, retentionBp: 500 })).subcontracts[0]!;
    await w.c.ok('POST', `/subcontracts/${s.id}/accept`, { clientKey: key(), amount: 4_000_000, day: TODAY });
    expect((await w.c.req('POST', `/subcontracts/${s.id}/pay`, { clientKey: key(), amount: 3_900_000, method: 'transfer' })).statusCode).toBe(409);
    const p = await w.c.ok<ProjectDetailDto>('POST', `/subcontracts/${s.id}/pay`, { clientKey: key(), amount: 3_800_000, method: 'transfer' });
    expect(p.subcontracts[0]).toMatchObject({ paid: 3_800_000, payable: 0, retentionHeld: 200_000 });
  });

  it('BR-C22 chi phí khác bắt buộc nội dung; hủy khoản chi cần lý do và không tính vào chi phí', async () => {
    const w = await makeSite();
    const base = { clientKey: key(), kind: 'machine', amount: 2_000_000, method: 'cash', day: TODAY, taskId: w.t1.id };
    expect((await w.c.req('POST', `/projects/${pid(w)}/expenses`, { ...base, note: '' })).statusCode).toBe(422);
    let p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/expenses`, { ...base, note: 'Thuê máy đầm' });
    expect(p.costLines.find((l) => l.taskId === w.t1.id)!.actualOther).toBe(2_000_000);
    const e = p.expenses[0]!;
    expect((await w.c.req('POST', `/expenses/${e.id}/cancel`, { reason: '' })).statusCode).toBe(422);
    p = await w.c.ok<ProjectDetailDto>('POST', `/expenses/${e.id}/cancel`, { reason: 'Ghi nhầm công trình' });
    expect(p.expenses[0]!.cancelled).toBe(true);
    expect(p.project.money.actualCost).toBe(0);
  });
});

describe('Thu tiền, giữ lại bảo hành, bàn giao, quyết toán', () => {
  it('BR-C24 đề nghị thanh toán mốc: đủ điều kiện, giữ lại theo tỷ lệ, một lần', async () => {
    const w = await makeSite();
    expect((await w.c.req('POST', `/projects/${pid(w)}/milestones/${w.m2}/bill`, { clientKey: key() })).json().code).toBe('NOT_READY');
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    expect(p.milestones.find((m) => m.id === w.m1)).toMatchObject({ status: 'billed', retention: 250_000, net: 4_750_000 });
    expect(p.project.money).toMatchObject({ billed: 5_000_000, retentionHeld: 250_000, receivable: 4_750_000 });
    expect((await w.c.req('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() })).statusCode).toBe(409);
  });

  it('BR-C25 thu không vượt còn phải thu; hoàn tiền cần quyền, lý do, không vượt đã thu', async () => {
    const w = await makeSite();
    const pay = (body: Record<string, unknown>) => w.c.req('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), method: 'transfer', ...body });
    expect((await pay({ amount: 1_000_000 })).json().code).toBe('OVER_RECEIVABLE');
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    expect((await pay({ amount: 4_800_000 })).statusCode).toBe(409);
    expect((await pay({ amount: 4_750_000 })).statusCode).toBe(200);
    let p = await get(w);
    expect(p.milestones.find((m) => m.id === w.m1)!.status).toBe('paid');
    expect(p.project.money.receivable).toBe(0);
    expect((await pay({ kind: 'refund', amount: 100_000 })).statusCode).toBe(422);
    expect((await pay({ kind: 'refund', amount: 5_000_000, reason: 'Trả nhầm' })).statusCode).toBe(409);
    const acc = await loginAs(w, 'ketoan2', 'accountant');
    const eng = await loginAs(w, 'kt3', 'engineer');
    expect((await eng.req('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), kind: 'refund', method: 'cash', amount: 100_000, reason: 'x' })).statusCode).toBe(403);
    await acc.ok('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), kind: 'refund', method: 'transfer', amount: 100_000, reason: 'Chuyển thừa' });
    p = await get(w);
    expect(p.project.money).toMatchObject({ received: 4_650_000, receivable: 100_000 });
  });

  it('BR-C26 giữ lại bảo hành: giải tỏa sau bàn giao, trước hạn bảo hành cần lý do, giải tỏa cả thầu phụ', async () => {
    const w = await makeSite();
    const s = (await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/subcontracts`, { clientKey: key(), partner: 'TP', scope: 'Điện', value: 2_000_000, retentionBp: 500 })).subcontracts[0]!;
    await w.c.ok('POST', `/subcontracts/${s.id}/accept`, { clientKey: key(), amount: 2_000_000, day: TODAY });
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    expect((await w.c.req('POST', `/projects/${pid(w)}/release-retention`, { clientKey: key() })).json().code).toBe('NOT_COMPLETED');
    const done = await finish(w);
    expect(done.project.status).toBe('completed');
    expect(done.project.warrantyUntil).toBeGreaterThan(w.ctx.now());
    expect((await w.c.req('POST', `/projects/${pid(w)}/release-retention`, { clientKey: key() })).json().code).toBe('IN_WARRANTY');
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/release-retention`, { clientKey: key(), reason: 'Chủ đầu tư đồng ý giải tỏa sớm' });
    expect(p.project.money).toMatchObject({ retentionReleased: true, receivable: 5_000_000 });
    expect(p.subcontracts[0]!.payable).toBe(2_000_000);
  });

  it('BR-C27 bàn giao cần mọi giai đoạn đã nghiệm thu; hủy cần lý do, chưa thu tiền, vật tư đã trả về kho', async () => {
    const w = await makeSite();
    expect((await w.c.req('POST', `/projects/${pid(w)}/complete`, {})).json().code).toBe('PHASES_OPEN');
    await w.c.ok('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 2000, taskId: w.t1.id });
    expect((await w.c.req('POST', `/projects/${pid(w)}/cancel`, { reason: '' })).statusCode).toBe(422);
    expect((await w.c.req('POST', `/projects/${pid(w)}/cancel`, { reason: 'Chủ đầu tư dừng' })).json().code).toBe('MATERIALS_OUT');
    await w.c.ok('POST', `/projects/${pid(w)}/return`, { clientKey: key(), itemId: w.a.id, qtyMilli: 2000 });
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    expect((await w.c.req('POST', `/projects/${pid(w)}/cancel`, { reason: 'Chủ đầu tư dừng' })).json().code).toBe('HAS_MONEY');
    const d = await draftProject(w.c, w.a, w.b, w.crew);
    const c = await w.c.ok<ProjectDetailDto>('POST', `/projects/${d.p.project.id}/cancel`, { reason: 'Không ký hợp đồng' });
    expect(c.project).toMatchObject({ status: 'cancelled', cancelReason: 'Không ký hợp đồng' });
  });

  it('BR-C28 quyết toán: sau bàn giao, còn công nợ cần lý do; chốt số liệu và khóa chi phí', async () => {
    const w = await makeSite();
    expect((await w.c.req('POST', `/projects/${pid(w)}/settle`, { clientKey: key() })).json().code).toBe('NOT_COMPLETED');
    await w.c.ok('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 70_000 - 40_000, taskId: w.t1.id }).catch(() => undefined);
    await w.c.ok('POST', `/projects/${pid(w)}/attendance`, { clientKey: key(), day: TODAY, taskId: w.t1.id, entries: [{ workerId: w.w1, unitsMilli: 1000 }] });
    await finish(w);
    const r = await w.c.req('POST', `/projects/${pid(w)}/settle`, { clientKey: key() });
    expect(r.json().code).toBe('OPEN_BALANCES');
    const p = await w.c.ok<ProjectDetailDto>('POST', `/projects/${pid(w)}/settle`, { clientKey: key(), reason: 'Công nợ theo dõi tiếp' });
    expect(p.project.status).toBe('settled');
    expect(p.project.money.doneValue).toBe(23_000_000);
    expect(p.project.money.profit).toBe(23_000_000 - p.project.money.actualCost);
    expect((await w.c.req('POST', `/projects/${pid(w)}/expenses`, { clientKey: key(), kind: 'other', amount: 1, method: 'cash', day: TODAY, note: 'x' })).json().code).toBe('LOCKED');
    expect((await w.c.req('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 1000 })).statusCode).toBe(409);
    expect((await w.c.req('POST', `/projects/${pid(w)}/attendance`, { clientKey: key(), day: TODAY, entries: [{ workerId: w.w2, unitsMilli: 1000 }] })).statusCode).toBe(409);
    // vẫn thu được tiền và trả nợ công sau quyết toán
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    await w.c.ok('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), method: 'transfer', amount: 1_000_000 });
    await w.c.ok('POST', `/projects/${pid(w)}/wages`, { clientKey: key(), workerId: w.w1, amount: 400_000, method: 'cash' });
  });
});

describe('Kiểm soát chung, báo cáo', () => {
  it('BR-C29 ca quỹ: tiền mặt dự kiến = đầu ca + thu − hoàn − chi tiền mặt, ghi chênh lệch', async () => {
    const w = await makeSite();
    await w.c.ok('POST', '/shifts/open', { openingCash: 1_000_000 });
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    await w.c.ok('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), method: 'cash', amount: 2_000_000 });
    await w.c.ok('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), method: 'transfer', amount: 1_000_000 });
    await w.c.ok('POST', `/projects/${pid(w)}/expenses`, { clientKey: key(), kind: 'transport', amount: 300_000, method: 'cash', day: TODAY, note: 'Chở cát' });
    await w.c.ok('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), kind: 'refund', method: 'cash', amount: 100_000, reason: 'Thu thừa' });
    const cur = await w.c.ok<{ shift: { expectedCash: number; summary: Record<string, number> } }>('GET', '/shifts/current');
    expect(cur.shift.expectedCash).toBe(1_000_000 + 2_000_000 - 100_000 - 300_000);
    expect(cur.shift.summary).toMatchObject({ transfer: 1_000_000, receipts: 2, refunds: 1, cashOut: 300_000, payouts: 1 });
    const closed = await w.c.ok<{ diff: number }>('POST', '/shifts/close', { countedCash: 2_590_000, note: 'Thiếu 10.000' });
    expect(closed.diff).toBe(-10_000);
  });

  it('BR-C30 cùng client_key không tạo trùng công trình, khối lượng, xuất vật tư, chấm công, khoản thu, chi', async () => {
    const w = await makeSite();
    const pk = key();
    const a = await w.c.ok<ProjectDetailDto>('POST', '/projects', projectBody({ clientKey: pk }));
    const b = await w.c.ok<ProjectDetailDto>('POST', '/projects', projectBody({ clientKey: pk }));
    expect(b.project.id).toBe(a.project.id);
    const same = async (url: string, body: Record<string, unknown>) => {
      const k = key();
      await w.c.ok('POST', url, { ...body, clientKey: k });
      return w.c.ok<ProjectDetailDto>('POST', url, { ...body, clientKey: k });
    };
    let p = await same(`/projects/${pid(w)}/progress`, { taskId: w.t1.id, day: TODAY, qtyMilli: 1000 });
    expect(p.phases[0]!.tasks[0]!.doneMilli).toBe(1000);
    p = await same(`/projects/${pid(w)}/issue`, { itemId: w.a.id, qtyMilli: 12_000 });
    expect(p.materials.find((m) => m.itemId === w.a.id)!.issuedMilli).toBe(12_000);
    p = await same(`/projects/${pid(w)}/attendance`, { day: TODAY, entries: [{ workerId: w.w1, unitsMilli: 1000 }] });
    expect(p.labor[0]!.unitsMilli).toBe(1000);
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    p = await same(`/projects/${pid(w)}/receipts`, { method: 'cash', amount: 1_000_000 });
    expect(p.project.money.received).toBe(1_000_000);
    p = await same(`/projects/${pid(w)}/expenses`, { kind: 'other', amount: 50_000, method: 'cash', day: TODAY, note: 'Nước uống' });
    expect(p.expenses).toHaveLength(1);
  });

  it('BR-C31 nhật ký thao tác ghi người, thời điểm, lý do; nhân viên không xem được nhật ký', async () => {
    const w = await makeSite();
    await w.c.ok('PUT', `/projects/${pid(w)}`, { ...projectBody(), clientKey: undefined, endDay: '2026-03-31', reason: 'Gia hạn theo phụ lục' });
    const rows = await w.c.ok<{ action: string; user: string; reason: string }[]>('GET', '/audit');
    expect(rows.find((r) => r.action === 'project.edit')).toMatchObject({ user: 'Chủ', reason: 'Gia hạn theo phụ lục' });
    expect(rows.find((r) => r.action === 'project.start')).toBeTruthy();
    const foreman = await loginAs(w, 'dt2', 'foreman');
    expect((await foreman.req('GET', '/audit')).statusCode).toBe(403);
    expect((await w.c.req('GET', '/audit/export')).statusCode).toBe(200);
    // sau khởi công: sửa thông tin công trình bắt buộc lý do
    expect((await w.c.req('PUT', `/projects/${pid(w)}`, { ...projectBody(), clientKey: undefined })).statusCode).toBe(422);
  });

  it('BR-C02 phân quyền theo vai trò ở máy chủ; người không xem chi phí không thấy giá vốn', async () => {
    const w = await makeSite();
    const foreman = await loginAs(w, 'dt3', 'foreman');
    expect((await foreman.req('POST', '/projects', projectBody())).statusCode).toBe(403);
    expect((await foreman.req('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 1000 })).statusCode).toBe(403);
    expect((await foreman.req('GET', '/reports?from=2025-12-01&to=2025-12-31')).statusCode).toBe(403);
    expect((await foreman.req('POST', `/projects/${pid(w)}/progress`, { clientKey: key(), taskId: w.t1.id, day: TODAY, qtyMilli: 1000 })).statusCode).toBe(200);
    const seen = await foreman.ok<ProjectDetailDto>('GET', `/projects/${pid(w)}`);
    expect(seen.costLines).toHaveLength(0);
    expect(seen.project.money.budgetCost).toBe(0);
    const store = await loginAs(w, 'kho', 'storekeeper');
    expect((await store.req('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 1000 })).statusCode).toBe(200);
    expect((await store.req('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() })).statusCode).toBe(403);
    const acc = await loginAs(w, 'ketoan', 'accountant');
    expect((await acc.req('POST', `/projects/${pid(w)}/start`)).statusCode).toBe(403);
    expect((await acc.req('GET', '/reports?from=2025-12-01&to=2025-12-31')).statusCode).toBe(200);
  });

  it('BR-C32 báo cáo: dự toán so thực tế, tiến độ, công nợ, dòng tiền, lãi công trình; xuất Excel', async () => {
    const w = await makeSite();
    await w.c.ok('POST', `/projects/${pid(w)}/issue`, { clientKey: key(), itemId: w.a.id, qtyMilli: 15_000, taskId: w.t1.id });
    await progress(w, w.t1.id, 2000);
    await w.c.ok('POST', `/projects/${pid(w)}/attendance`, { clientKey: key(), day: TODAY, taskId: w.t1.id, entries: [{ workerId: w.w1, unitsMilli: 1000 }] });
    await w.c.ok('POST', `/projects/${pid(w)}/expenses`, { clientKey: key(), kind: 'site', amount: 100_000, method: 'cash', day: TODAY, note: 'Lán trại' });
    await w.c.ok('POST', `/projects/${pid(w)}/milestones/${w.m1}/bill`, { clientKey: key() });
    await w.c.ok('POST', `/projects/${pid(w)}/receipts`, { clientKey: key(), method: 'transfer', amount: 3_000_000 });
    const p = await get(w);
    const line = p.costLines.find((l) => l.taskId === w.t1.id)!;
    expect(line).toMatchObject({ budget: 10_500_000, earnedBudget: 2_100_000, actualMat: 1_450_000, actualLabor: 400_000, actual: 1_850_000, variance: 1_850_000 - 2_100_000 });
    expect(p.costLines.find((l) => l.taskId === null)!.actualOther).toBe(100_000);
    expect(p.project.money).toMatchObject({ doneValue: 4_000_000, actualCost: 1_950_000, profit: 2_050_000, receivable: 1_750_000, laborDue: 400_000, cashIn: 3_000_000, cashOut: 1_550_000 });
    const r = await w.c.ok<any>('GET', '/reports?from=2025-12-01&to=2025-12-31');
    expect(r.projects[0]).toMatchObject({ code: p.project.code, profit: 2_050_000, cashIn: 3_000_000, cashOut: 100_000, late: true });
    expect(r.totals.cashIn).toBe(3_000_000);
    expect(r.cashflow.find((c: any) => c.day === TODAY)).toMatchObject({ cashIn: 3_000_000 });
    expect(r.debts.map((d: any) => d.kind).sort()).toEqual(['client', 'labor']);
    expect(r.materials.find((m: any) => m.itemCode === 'XM')).toMatchObject({ issuedMilli: 15_000, issuedValue: 1_450_000 });
    const dash = await w.c.ok<any>('GET', '/dashboard');
    expect(dash).toMatchObject({ activeProjects: 1, lateProjects: 1, lateTasks: 1, receivable: 1_750_000 });
    const x = await w.c.req('GET', '/reports/export?from=2025-12-01&to=2025-12-31');
    expect(x.statusCode).toBe(200);
    expect(x.headers['content-type']).toContain('spreadsheetml');
  });

  it('dữ liệu mẫu tạo được một lần: công trình đang thi công có khối lượng, vật tư, chấm công', async () => {
    const { app } = await makeApp();
    const c = await setupOwner(app);
    const r = await c.ok<{ items: number }>('POST', '/demo/seed');
    expect(r.items).toBe(7);
    expect((await c.req('POST', '/demo/seed')).statusCode).toBe(409);
    const list = await c.ok<{ id: string; status: string }[]>('GET', '/projects');
    expect(list.map((p) => p.status).sort()).toEqual(['active', 'draft']);
    const p = await c.ok<ProjectDetailDto>('GET', `/projects/${list.find((x) => x.status === 'active')!.id}`);
    expect(p.progress.length).toBe(3);
    expect(p.labor.length).toBe(3);
    expect(p.materials.some((m) => m.issuedMilli > 0)).toBe(true);
    expect(p.milestones.find((m) => m.name === 'Tạm ứng khởi công')!.status).toBe('ready');
  });
});
