// SPDX-License-Identifier: GPL-3.0-or-later
// API riêng của đội thi công: vật tư & kho theo lô, đội & công nhân, công trình (dự toán, mốc, vòng đời), hiện trường
// (khối lượng, nhật ký, ảnh, nghiệm thu), phát sinh, vật tư công trình, chấm công, thầu phụ, chi phí, thu tiền, báo cáo.
// Quyền kiểm ở tầng nghiệp vụ (app/construction/*).
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  AcceptInput,
  AttendanceInput,
  AttendanceQuery,
  BillInput,
  ChangeInput,
  CompleteInput,
  CrewInput,
  DecideInput,
  DiaryInput,
  ExpenseInput,
  IssueInput,
  ItemInput,
  LotAdjustInput,
  LotQuery,
  MilestoneInput,
  MoveQuery,
  PhaseInput,
  PhotoInput,
  ProgressInput,
  ProjectEditInput,
  ProjectInput,
  ProjectQuery,
  ProjectReceiptInput,
  RangeQuery,
  ReasonInput,
  ReceiptInput,
  ReleaseRetentionInput,
  ReturnInput,
  SettleInput,
  SubAcceptInput,
  SubcontractInput,
  SubPayInput,
  TaskInput,
  TaskPlanInput,
  WagePayInput,
  WorkerInput,
} from '@construction/shared';
import type { Actor, AppContext } from '../core/context.ts';
import { unauthorized } from '../core/errors.ts';
import * as stock from '../app/construction/stock.ts';
import * as crews from '../app/construction/crews.ts';
import * as projects from '../app/construction/projects.ts';
import * as site from '../app/construction/site.ts';
import * as changes from '../app/construction/changes.ts';
import * as money from '../app/construction/money.ts';
import * as creports from '../app/construction/reports.ts';
import * as demo from '../app/demo.ts';
import { reqLang } from './app.ts';

const actorOf = (req: FastifyRequest): Actor => {
  if (!req.actor) throw unauthorized();
  return req.actor;
};
const Id = z.object({ id: z.string().min(1).max(64) });
const Sub = z.object({ id: z.string().min(1).max(64), sub: z.string().min(1).max(64) });
const xlsx = (reply: FastifyReply, name: string, buf: Buffer) =>
  reply
    .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(name)}`)
    .send(buf);

export async function registerConstructionRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const P = '/api/v1';
  const id = (req: FastifyRequest) => Id.parse(req.params).id;
  const sub = (req: FastifyRequest) => Sub.parse(req.params).sub;

  // ---------- vật tư & kho theo lô
  app.get(`${P}/items`, async (req) => stock.listItems(ctx, actorOf(req), z.object({ q: z.string().max(60).optional() }).parse(req.query)));
  app.post(`${P}/items`, async (req) => stock.saveItem(ctx, actorOf(req), null, ItemInput.parse(req.body)));
  app.put(`${P}/items/:id`, async (req) => stock.saveItem(ctx, actorOf(req), id(req), ItemInput.parse(req.body)));
  app.get(`${P}/lots`, async (req) => stock.listLots(ctx, actorOf(req), LotQuery.parse(req.query)));
  app.post(`${P}/lots`, async (req) => stock.receipt(ctx, actorOf(req), ReceiptInput.parse(req.body)));
  app.post(`${P}/lots/:id/adjust`, async (req) => stock.adjustLot(ctx, actorOf(req), id(req), LotAdjustInput.parse(req.body)));
  app.get(`${P}/moves`, async (req) => stock.listMoves(ctx, actorOf(req), MoveQuery.parse(req.query)));

  // ---------- đội & công nhân
  app.get(`${P}/crews`, async (req) => crews.listCrews(ctx, actorOf(req)));
  app.post(`${P}/crews`, async (req) => crews.saveCrew(ctx, actorOf(req), null, CrewInput.parse(req.body)));
  app.put(`${P}/crews/:id`, async (req) => crews.saveCrew(ctx, actorOf(req), id(req), CrewInput.parse(req.body)));
  app.get(`${P}/workers`, async (req) => crews.listWorkers(ctx, actorOf(req), z.object({ crewId: z.string().max(64).optional() }).parse(req.query).crewId));
  app.post(`${P}/workers`, async (req) => crews.saveWorker(ctx, actorOf(req), null, WorkerInput.parse(req.body)));
  app.put(`${P}/workers/:id`, async (req) => crews.saveWorker(ctx, actorOf(req), id(req), WorkerInput.parse(req.body)));

  // ---------- công trình
  app.get(`${P}/projects`, async (req) => projects.listProjects(ctx, actorOf(req), ProjectQuery.parse(req.query)));
  app.post(`${P}/projects`, async (req) => projects.createProject(ctx, actorOf(req), ProjectInput.parse(req.body)));
  app.get(`${P}/projects/:id`, async (req) => projects.getProject(ctx, actorOf(req), id(req)));
  app.put(`${P}/projects/:id`, async (req) => projects.editProject(ctx, actorOf(req), id(req), ProjectEditInput.parse(req.body)));
  app.post(`${P}/projects/:id/start`, async (req) => projects.startProject(ctx, actorOf(req), id(req)));
  app.post(`${P}/projects/:id/complete`, async (req) => projects.completeProject(ctx, actorOf(req), id(req), CompleteInput.parse(req.body)));
  app.post(`${P}/projects/:id/settle`, async (req) => projects.settleProject(ctx, actorOf(req), id(req), SettleInput.parse(req.body)));
  app.post(`${P}/projects/:id/cancel`, async (req) => projects.cancelProject(ctx, actorOf(req), id(req), ReasonInput.parse(req.body).reason));
  // dự toán
  app.post(`${P}/projects/:id/phases`, async (req) => projects.savePhase(ctx, actorOf(req), id(req), null, PhaseInput.parse(req.body)));
  app.put(`${P}/projects/:id/phases/:sub`, async (req) => projects.savePhase(ctx, actorOf(req), id(req), sub(req), PhaseInput.parse(req.body)));
  app.delete(`${P}/projects/:id/phases/:sub`, async (req) => projects.deletePhase(ctx, actorOf(req), id(req), sub(req)));
  app.post(`${P}/projects/:id/tasks`, async (req) => projects.saveTask(ctx, actorOf(req), id(req), null, TaskInput.parse(req.body)));
  app.put(`${P}/projects/:id/tasks/:sub`, async (req) => projects.saveTask(ctx, actorOf(req), id(req), sub(req), TaskInput.parse(req.body)));
  app.delete(`${P}/projects/:id/tasks/:sub`, async (req) => projects.deleteTask(ctx, actorOf(req), id(req), sub(req)));
  app.put(`${P}/projects/:id/tasks/:sub/plan`, async (req) => projects.planTask(ctx, actorOf(req), id(req), sub(req), TaskPlanInput.parse(req.body)));
  // mốc thanh toán
  app.post(`${P}/projects/:id/milestones`, async (req) => projects.saveMilestone(ctx, actorOf(req), id(req), null, MilestoneInput.parse(req.body)));
  app.put(`${P}/projects/:id/milestones/:sub`, async (req) => projects.saveMilestone(ctx, actorOf(req), id(req), sub(req), MilestoneInput.parse(req.body)));
  app.delete(`${P}/projects/:id/milestones/:sub`, async (req) => projects.deleteMilestone(ctx, actorOf(req), id(req), sub(req)));
  app.post(`${P}/projects/:id/milestones/:sub/bill`, async (req) => money.billMilestone(ctx, actorOf(req), id(req), sub(req), BillInput.parse(req.body)));

  // ---------- hiện trường
  app.post(`${P}/projects/:id/progress`, async (req) => site.addProgress(ctx, actorOf(req), id(req), ProgressInput.parse(req.body)));
  app.post(`${P}/projects/:id/diaries`, async (req) => site.addDiary(ctx, actorOf(req), id(req), DiaryInput.parse(req.body)));
  app.post(`${P}/projects/:id/photos`, async (req) => site.addPhoto(ctx, actorOf(req), id(req), PhotoInput.parse(req.body)));
  app.get(`${P}/photos/:id`, async (req, reply) => {
    const p = site.readPhoto(ctx, actorOf(req), id(req));
    return reply.header('Content-Type', p.mime).header('Cache-Control', 'private, max-age=86400').header('X-Content-Type-Options', 'nosniff').send(p.data);
  });
  app.post(`${P}/projects/:id/phases/:sub/accept`, async (req) => site.acceptPhase(ctx, actorOf(req), id(req), sub(req), AcceptInput.parse(req.body)));

  // ---------- phát sinh
  app.post(`${P}/projects/:id/changes`, async (req) => changes.requestChange(ctx, actorOf(req), id(req), ChangeInput.parse(req.body)));
  app.post(`${P}/changes/:id/decide`, async (req) => changes.decideChange(ctx, actorOf(req), id(req), DecideInput.parse(req.body)));

  // ---------- vật tư công trình
  app.post(`${P}/projects/:id/issue`, async (req) => money.issueMaterial(ctx, actorOf(req), id(req), IssueInput.parse(req.body)));
  app.post(`${P}/projects/:id/return`, async (req) => money.returnMaterial(ctx, actorOf(req), id(req), ReturnInput.parse(req.body)));

  // ---------- nhân công
  app.get(`${P}/attendance`, async (req) => money.listAttendance(ctx, actorOf(req), AttendanceQuery.parse(req.query)));
  app.post(`${P}/projects/:id/attendance`, async (req) => money.addAttendance(ctx, actorOf(req), id(req), AttendanceInput.parse(req.body)));
  app.post(`${P}/attendance/:id/delete`, async (req) => money.deleteAttendance(ctx, actorOf(req), id(req), ReasonInput.parse(req.body).reason));
  app.post(`${P}/projects/:id/wages`, async (req) => money.payWage(ctx, actorOf(req), id(req), WagePayInput.parse(req.body)));

  // ---------- thầu phụ, chi phí, thu tiền
  app.post(`${P}/projects/:id/subcontracts`, async (req) => money.createSub(ctx, actorOf(req), id(req), SubcontractInput.parse(req.body)));
  app.post(`${P}/subcontracts/:id/accept`, async (req) => money.acceptSub(ctx, actorOf(req), id(req), SubAcceptInput.parse(req.body)));
  app.post(`${P}/subcontracts/:id/pay`, async (req) => money.paySub(ctx, actorOf(req), id(req), SubPayInput.parse(req.body)));
  app.post(`${P}/projects/:id/expenses`, async (req) => money.addExpense(ctx, actorOf(req), id(req), ExpenseInput.parse(req.body)));
  app.post(`${P}/expenses/:id/cancel`, async (req) => money.cancelExpense(ctx, actorOf(req), id(req), ReasonInput.parse(req.body).reason));
  app.post(`${P}/projects/:id/receipts`, async (req) => money.receive(ctx, actorOf(req), id(req), ProjectReceiptInput.parse(req.body)));
  app.post(`${P}/projects/:id/release-retention`, async (req) => money.releaseRetention(ctx, actorOf(req), id(req), ReleaseRetentionInput.parse(req.body)));

  // ---------- báo cáo
  app.get(`${P}/dashboard`, async (req) => creports.constructionToday(ctx, actorOf(req)));
  app.get(`${P}/reports`, async (req) => {
    const r = RangeQuery.parse(req.query);
    return creports.constructionReport(ctx, actorOf(req), r.from, r.to);
  });
  app.get(`${P}/reports/export`, async (req, reply) => {
    const r = RangeQuery.parse(req.query);
    return xlsx(reply, `bao-cao-cong-trinh_${r.from}_${r.to}.xlsx`, await creports.constructionReportXlsx(ctx, actorOf(req), r.from, r.to, reqLang(req)));
  });

  app.post(`${P}/demo/seed`, async (req) => demo.seedDemo(ctx, actorOf(req)));
}
