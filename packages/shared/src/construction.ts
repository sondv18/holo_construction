// SPDX-License-Identifier: GPL-3.0-or-later
// Nghiệp vụ đội thi công xây dựng (docs/02-dac-ta.md phần A):
//   vật tư theo lô (cn_items, cn_lots, cn_moves) — đội & công nhân (cn_crews, cn_workers) — công trình
//   (cn_projects) với giai đoạn (cn_phases), hạng mục dự toán (cn_tasks + định mức vật tư cn_task_materials),
//   mốc thanh toán (cn_milestones) — khối lượng thực hiện (cn_progress), nhật ký + ảnh (cn_diaries, cn_photos),
//   nghiệm thu giai đoạn — phát sinh phải duyệt (cn_changes) — chấm công (cn_attendance), trả công (cn_wage_payments)
//   — thầu phụ (cn_subcontracts, cn_sub_accepts, cn_sub_payments) — chi phí khác (cn_expenses) — thu tiền
//   (cn_receipts), giữ lại bảo hành, quyết toán.
// Tiền: số nguyên đồng. Khối lượng, số lượng vật tư, số công: số nguyên phần nghìn (milli, 1,5 m3 = 1500).
// Tỷ lệ giữ lại: phần vạn (bp, 5% = 500). Ngày kế hoạch: chuỗi yyyy-mm-dd theo múi giờ của đơn vị.
// Thời gian: mili-giây UTC, hiển thị theo giờ máy.
import { z } from 'zod';
import { PAY_METHODS } from './common.ts';

const str = (max: number) => z.string().trim().max(max);
const money = z.coerce.number().int().min(0).max(1_000_000_000_000);
const milli = z.coerce.number().int().min(0).max(1_000_000_000_000);
const pos = milli.refine((n) => n > 0, 'Số lượng phải lớn hơn 0');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ');
const key = str(64).min(1);
const reason = str(200).default('');

// ======================================================================== vật tư & kho theo lô
export const ItemInput = z.object({
  code: str(30).min(1, 'Nhập mã'),
  name: str(120).min(1, 'Nhập tên'),
  unit: str(20).min(1, 'Nhập đơn vị'),
  minMilli: milli.default(0), // tồn tối thiểu (cảnh báo)
  stdCost: money.default(0), // đơn giá dự toán / 1 đơn vị
  note: str(300).default(''),
  active: z.boolean().default(true),
});
export interface ItemDto {
  id: string;
  code: string;
  name: string;
  unit: string;
  stockMilli: number; // tổng còn của các lô trong kho
  value: number; // giá trị tồn theo giá lô
  avgCost: number;
  minMilli: number;
  low: boolean;
  stdCost: number;
  note: string;
  active: boolean;
}

export const LOT_SOURCES = ['purchase', 'opening', 'return'] as const;
export type LotSource = (typeof LOT_SOURCES)[number];
export const LOT_SOURCE_LABELS: Record<LotSource, string> = { purchase: 'Nhập mua', opening: 'Tồn đầu kỳ', return: 'Trả từ công trình' };

/** Nhập kho một lô (mua về hoặc tồn đầu kỳ). */
export const ReceiptInput = z.object({
  clientKey: key,
  itemId: key,
  qtyMilli: pos,
  unitCost: money,
  source: z.enum(['purchase', 'opening']).default('purchase'),
  supplier: str(120).default(''),
  supplierRef: str(60).default(''), // số hóa đơn / phiếu giao của nhà cung cấp
  note: str(200).default(''),
});
/** Hao hụt / hủy (trừ đi) hoặc kiểm kê (đặt lại theo số đếm) một lô trong kho — bắt buộc lý do. */
export const LotAdjustInput = z.object({
  clientKey: key,
  kind: z.enum(['scrap', 'count']),
  qtyMilli: milli,
  reason: str(200).min(1, 'Nhập lý do'),
});
export const LotQuery = z.object({
  itemId: str(64).optional(),
  all: z.coerce.boolean().default(false),
  q: str(60).optional(),
});
export interface LotDto {
  id: string;
  code: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  qtyInMilli: number;
  qtyLeftMilli: number;
  unitCost: number;
  source: LotSource;
  supplier: string;
  supplierRef: string;
  receivedAt: number;
  note: string;
}

export const MOVE_KINDS = ['in', 'issue', 'return', 'scrap', 'count'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];
export const MOVE_KIND_LABELS: Record<MoveKind, string> = {
  in: 'Nhập kho',
  issue: 'Xuất cho công trình',
  return: 'Trả về kho',
  scrap: 'Hao hụt / hủy',
  count: 'Kiểm kê',
};
export const MoveQuery = z.object({
  itemId: str(64).optional(),
  projectId: str(64).optional(),
  kind: z.enum(MOVE_KINDS).optional(),
  from: day.optional(),
  to: day.optional(),
  limit: z.coerce.number().int().min(1).max(5000).default(300),
});
export interface MoveDto {
  id: string;
  itemId: string;
  itemName: string;
  unit: string;
  lotId: string;
  lotCode: string;
  kind: MoveKind;
  qtyMilli: number; // có dấu: + vào kho, − ra kho
  unitCost: number;
  amount: number;
  refCode: string; // mã công trình / nhà cung cấp
  taskName: string;
  reason: string;
  user: string;
  createdAt: number;
}

// ======================================================================== đội & công nhân
export const CrewInput = z.object({
  code: str(20).min(1, 'Nhập mã'),
  name: str(80).min(1, 'Nhập tên đội'),
  leader: str(80).default(''),
  phone: str(30).default(''),
  note: str(200).default(''),
  active: z.boolean().default(true),
});
export interface CrewDto {
  id: string;
  code: string;
  name: string;
  leader: string;
  phone: string;
  note: string;
  active: boolean;
  workers: number;
}
export const WorkerInput = z.object({
  code: str(20).min(1, 'Nhập mã'),
  name: str(80).min(1, 'Nhập tên'),
  phone: str(30).default(''),
  crewId: str(64).nullable().default(null),
  skill: str(60).default(''), // thợ nề, thợ sắt, phụ hồ…
  dailyWage: money.default(0), // đơn giá một công
  active: z.boolean().default(true),
});
export interface WorkerDto {
  id: string;
  code: string;
  name: string;
  phone: string;
  crewId: string | null;
  crewName: string;
  skill: string;
  dailyWage: number;
  active: boolean;
}

// ======================================================================== công trình
export const PROJECT_STATUSES = ['draft', 'active', 'completed', 'settled', 'cancelled'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];
export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  draft: 'Lập dự toán',
  active: 'Đang thi công',
  completed: 'Đã bàn giao',
  settled: 'Đã quyết toán',
  cancelled: 'Đã hủy',
};

export const ProjectInput = z.object({
  clientKey: key,
  name: str(160).min(1, 'Nhập tên công trình'),
  clientName: str(120).min(1, 'Nhập tên chủ đầu tư'),
  clientPhone: str(30).default(''),
  address: str(300).default(''),
  contractNo: str(60).default(''),
  startDay: day,
  endDay: day,
  retentionBp: z.coerce.number().int().min(0).max(3000).default(500), // giữ lại bảo hành, phần vạn (5% = 500)
  warrantyMonths: z.coerce.number().int().min(0).max(120).default(12),
  managerName: str(80).default(''), // chỉ huy trưởng
  note: str(500).default(''),
});
export const ProjectEditInput = ProjectInput.omit({ clientKey: true }).extend({ reason });
export const ProjectQuery = z.object({
  status: z.enum([...PROJECT_STATUSES, 'all', 'open']).default('open'),
  q: str(60).optional(),
  late: z.coerce.boolean().default(false),
  limit: z.coerce.number().int().min(1).max(1000).default(300),
});
export const ReasonInput = z.object({ reason: str(300).min(1, 'Nhập lý do') });
export const CompleteInput = z.object({ reason });
export const SettleInput = z.object({ clientKey: key, reason });

export const PhaseInput = z.object({ name: str(120).min(1, 'Nhập tên giai đoạn'), sort: z.coerce.number().int().min(0).max(999).default(0) });

/** Hạng mục dự toán: khối lượng × đơn giá hợp đồng; chi phí dự toán / 1 đơn vị khối lượng. */
export const TaskInput = z.object({
  phaseId: key,
  code: str(20).min(1, 'Nhập mã hạng mục'),
  name: str(160).min(1, 'Nhập tên hạng mục'),
  unit: str(20).min(1, 'Nhập đơn vị'),
  qtyMilli: pos, // khối lượng dự toán
  unitPrice: money, // đơn giá hợp đồng / 1 đơn vị
  laborCost: money.default(0), // nhân công dự toán / 1 đơn vị
  subCost: money.default(0), // thầu phụ dự toán / 1 đơn vị
  otherCost: money.default(0), // máy, chi phí khác / 1 đơn vị
  planStart: day,
  planEnd: day,
  crewId: str(64).nullable().default(null), // phân đội
  sort: z.coerce.number().int().min(0).max(9999).default(0),
  materials: z.array(z.object({ itemId: key, perUnitMilli: pos })).max(60).default([]), // định mức vật tư / 1 đơn vị
});
/** Sau khởi công: chỉ đổi kế hoạch tiến độ và phân đội (khối lượng / đơn giá chỉ đổi qua phát sinh được duyệt). */
export const TaskPlanInput = z.object({ planStart: day, planEnd: day, crewId: str(64).nullable().default(null), reason });

export const MilestoneInput = z.object({
  name: str(120).min(1, 'Nhập tên mốc'),
  amount: money.refine((n) => n > 0, 'Số tiền phải lớn hơn 0'),
  phaseId: str(64).nullable().default(null), // mốc gắn với nghiệm thu giai đoạn
  dueDay: day.nullable().default(null),
  sort: z.coerce.number().int().min(0).max(999).default(0),
});
export const MILESTONE_STATUSES = ['waiting', 'ready', 'billed', 'paid'] as const;
export type MilestoneStatus = (typeof MILESTONE_STATUSES)[number];
export const MILESTONE_STATUS_LABELS: Record<MilestoneStatus, string> = {
  waiting: 'Chờ nghiệm thu',
  ready: 'Đủ điều kiện',
  billed: 'Đã đề nghị',
  paid: 'Đã thu đủ',
};
export const BillInput = z.object({ clientKey: key, reason });

// ---------- hiện trường
export const ProgressInput = z.object({
  clientKey: key,
  taskId: key,
  day,
  qtyMilli: pos,
  note: str(300).default(''),
});
export const DiaryInput = z.object({
  clientKey: key,
  day,
  weather: str(60).default(''),
  headcount: z.coerce.number().int().min(0).max(10000).default(0),
  content: str(3000).min(1, 'Nhập nội dung nhật ký'),
  issues: str(1000).default(''),
});
export const PhotoInput = z.object({
  clientKey: key,
  dataUrl: z.string().max(4_000_000).regex(/^data:image\/(jpeg|png|webp);base64,/, 'Chỉ nhận ảnh JPEG, PNG hoặc WebP'),
  caption: str(200).default(''),
  diaryId: str(64).nullable().default(null),
  taskId: str(64).nullable().default(null),
});
export const AcceptInput = z.object({
  clientKey: key,
  passed: z.boolean(),
  participants: str(300).default(''),
  note: str(1000).default(''),
  reason, // không đạt, hoặc nghiệm thu khi hạng mục chưa đủ khối lượng
});

// ---------- phát sinh
export const ChangeLineInput = z.object({
  taskId: str(64).nullable().default(null), // null = hạng mục mới
  deltaQtyMilli: z.coerce.number().int().min(-1_000_000_000_000).max(1_000_000_000_000).default(0), // tăng / giảm khối lượng hạng mục có sẵn
  task: TaskInput.nullable().default(null), // hạng mục mới
});
export const ChangeInput = z.object({
  clientKey: key,
  title: str(160).min(1, 'Nhập nội dung phát sinh'),
  reason: str(500).min(1, 'Nhập lý do phát sinh'),
  lines: z.array(ChangeLineInput).min(1, 'Thêm ít nhất một dòng').max(50),
});
export const CHANGE_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ChangeStatus = (typeof CHANGE_STATUSES)[number];
export const CHANGE_STATUS_LABELS: Record<ChangeStatus, string> = { pending: 'Chờ duyệt', approved: 'Đã duyệt', rejected: 'Từ chối' };
export const DecideInput = z.object({ approve: z.boolean(), note: str(300).default('') });

// ---------- vật tư công trình
export const IssueInput = z.object({
  clientKey: key,
  itemId: key,
  qtyMilli: pos,
  taskId: str(64).nullable().default(null),
  lotId: str(64).nullable().default(null),
  reason, // bắt buộc khi xuất vượt định mức dự toán
});
export const ReturnInput = z.object({ clientKey: key, itemId: key, qtyMilli: pos, taskId: str(64).nullable().default(null), reason });

// ---------- nhân công
export const AttendanceInput = z.object({
  clientKey: key,
  day,
  taskId: str(64).nullable().default(null),
  entries: z.array(z.object({ workerId: key, unitsMilli: z.coerce.number().int().min(0).max(3000) })).min(1).max(300), // 1000 = 1 công
  note: str(200).default(''),
});
export const AttendanceQuery = z.object({ projectId: str(64).optional(), from: day.optional(), to: day.optional() });
export const WagePayInput = z.object({ clientKey: key, workerId: key, amount: money.refine((n) => n > 0, 'Số tiền phải lớn hơn 0'), method: z.enum(PAY_METHODS), note: str(200).default('') });

// ---------- thầu phụ & chi phí
export const SubcontractInput = z.object({
  clientKey: key,
  partner: str(120).min(1, 'Nhập tên nhà thầu phụ'),
  phone: str(30).default(''),
  scope: str(300).min(1, 'Nhập phạm vi công việc'),
  taskId: str(64).nullable().default(null),
  value: money.refine((n) => n > 0, 'Nhập giá trị hợp đồng'),
  retentionBp: z.coerce.number().int().min(0).max(3000).default(500),
});
export const SubAcceptInput = z.object({ clientKey: key, amount: money.refine((n) => n > 0, 'Nhập giá trị nghiệm thu'), day, note: str(300).default(''), reason });
export const SubPayInput = z.object({ clientKey: key, amount: money.refine((n) => n > 0, 'Số tiền phải lớn hơn 0'), method: z.enum(PAY_METHODS), note: str(200).default('') });

export const EXPENSE_KINDS = ['machine', 'transport', 'site', 'other'] as const;
export type ExpenseKind = (typeof EXPENSE_KINDS)[number];
export const EXPENSE_KIND_LABELS: Record<ExpenseKind, string> = { machine: 'Máy thi công', transport: 'Vận chuyển', site: 'Chi phí chung công trường', other: 'Khác' };
export const ExpenseInput = z.object({
  clientKey: key,
  kind: z.enum(EXPENSE_KINDS),
  taskId: str(64).nullable().default(null),
  payee: str(120).default(''),
  amount: money.refine((n) => n > 0, 'Số tiền phải lớn hơn 0'),
  method: z.enum(PAY_METHODS),
  day,
  note: str(300).min(1, 'Nhập nội dung chi'),
});

// ---------- thu tiền
export const ProjectReceiptInput = z.object({
  clientKey: key,
  kind: z.enum(['payment', 'refund']).default('payment'),
  method: z.enum(PAY_METHODS),
  amount: money.refine((n) => n > 0, 'Số tiền phải lớn hơn 0'),
  ref: str(80).default(''),
  reason,
});
export const ReleaseRetentionInput = z.object({ clientKey: key, reason });

// ======================================================================== DTO
export interface TaskMaterialDto {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  perUnitMilli: number;
  stdUnitCost: number;
}
export interface TaskDto {
  id: string;
  phaseId: string;
  code: string;
  name: string;
  unit: string;
  qtyMilli: number; // khối lượng dự toán hiện hành (gốc + phát sinh đã duyệt)
  baseQtyMilli: number; // khối lượng dự toán gốc lúc khởi công
  doneMilli: number; // khối lượng đã thực hiện
  unitPrice: number;
  matCost: number; // vật tư dự toán / 1 đơn vị (từ định mức)
  laborCost: number;
  subCost: number;
  otherCost: number;
  unitCost: number; // tổng chi phí dự toán / 1 đơn vị
  value: number; // giá trị dự toán = khối lượng × đơn giá
  budgetCost: number; // chi phí dự toán = khối lượng × chi phí / 1 đơn vị
  doneValue: number; // giá trị thực hiện
  progress: number; // % khối lượng
  planProgress: number; // % kế hoạch tới hôm nay
  planStart: string;
  planEnd: string;
  late: boolean;
  crewId: string | null;
  crewName: string;
  origin: 'base' | 'change';
  sort: number;
  materials: TaskMaterialDto[];
}
export interface PhaseDto {
  id: string;
  name: string;
  sort: number;
  accepted: boolean;
  acceptedAt: number | null;
  acceptedBy: string;
  participants: string;
  acceptNote: string;
  value: number;
  doneValue: number;
  progress: number;
  tasks: TaskDto[];
}
export interface MilestoneDto {
  id: string;
  name: string;
  amount: number;
  phaseId: string | null;
  phaseName: string;
  dueDay: string | null;
  sort: number;
  status: MilestoneStatus;
  billedAt: number | null;
  retention: number; // giữ lại bảo hành trên mốc này
  net: number; // phải thu sau giữ lại
  overdue: boolean;
}
export interface ChangeLineDto {
  taskId: string | null;
  taskCode: string;
  taskName: string;
  unit: string;
  deltaQtyMilli: number;
  unitPrice: number;
  unitCost: number;
  valueDelta: number;
  costDelta: number;
  isNew: boolean;
}
export interface ChangeDto {
  id: string;
  code: string;
  title: string;
  reason: string;
  status: ChangeStatus;
  valueDelta: number;
  costDelta: number;
  lines: ChangeLineDto[];
  createdBy: string;
  createdAt: number;
  decidedBy: string;
  decidedAt: number | null;
  decideNote: string;
}
export interface DiaryDto {
  id: string;
  day: string;
  weather: string;
  headcount: number;
  content: string;
  issues: string;
  user: string;
  createdAt: number;
  photos: PhotoDto[];
}
export interface PhotoDto {
  id: string;
  caption: string;
  diaryId: string | null;
  taskId: string | null;
  url: string;
  createdAt: number;
}
export interface ProgressRowDto {
  id: string;
  taskId: string;
  taskCode: string;
  taskName: string;
  unit: string;
  day: string;
  qtyMilli: number;
  value: number;
  note: string;
  user: string;
  createdAt: number;
}
export interface SubcontractDto {
  id: string;
  code: string;
  partner: string;
  phone: string;
  scope: string;
  taskId: string | null;
  taskName: string;
  value: number;
  retentionBp: number;
  accepted: number; // giá trị khối lượng đã nghiệm thu
  retentionHeld: number; // giữ lại trên phần đã nghiệm thu
  paid: number;
  payable: number; // còn phải trả ngay (không tính phần giữ lại chưa giải tỏa)
  retentionReleased: boolean;
  accepts: { id: string; day: string; amount: number; note: string; user: string; createdAt: number }[];
  payments: { id: string; amount: number; method: string; note: string; user: string; createdAt: number }[];
}
export interface ExpenseDto {
  id: string;
  kind: ExpenseKind;
  taskId: string | null;
  taskName: string;
  payee: string;
  amount: number;
  method: string;
  day: string;
  note: string;
  cancelled: boolean;
  cancelReason: string;
  user: string;
  createdAt: number;
}
export interface ReceiptRowDto {
  id: string;
  kind: 'payment' | 'refund';
  method: string;
  amount: number;
  ref: string;
  reason: string;
  user: string;
  createdAt: number;
}
export interface LaborRowDto {
  workerId: string;
  workerCode: string;
  workerName: string;
  crewName: string;
  unitsMilli: number;
  amount: number;
  paid: number;
  due: number;
}
export interface AttendanceRowDto {
  id: string;
  projectId: string;
  projectCode: string;
  day: string;
  workerId: string;
  workerName: string;
  crewName: string;
  taskName: string;
  unitsMilli: number;
  wage: number;
  amount: number;
  user: string;
  createdAt: number;
}
export interface MaterialRowDto {
  itemId: string;
  itemCode: string;
  itemName: string;
  unit: string;
  budgetMilli: number; // định mức × khối lượng dự toán
  normDoneMilli: number; // định mức × khối lượng đã thực hiện
  issuedMilli: number; // đã xuất − đã trả
  issuedValue: number;
  lossMilli: number; // hao hụt = đã xuất ròng − định mức theo khối lượng đã làm (âm = còn tồn ở công trình / tiết kiệm)
  lossPct: number;
  overBudget: boolean;
}
export interface CostLineDto {
  taskId: string | null;
  code: string;
  name: string;
  budgetMat: number;
  budgetLabor: number;
  budgetSub: number;
  budgetOther: number;
  budget: number;
  actualMat: number;
  actualLabor: number;
  actualSub: number;
  actualOther: number;
  actual: number;
  value: number;
  doneValue: number;
  /** Chi phí dự toán tương ứng khối lượng đã làm, để so sánh công bằng với thực tế. */
  earnedBudget: number;
  variance: number; // thực tế − dự toán theo khối lượng đã làm (dương = vượt)
}
export interface MoneySummaryDto {
  contractValue: number; // giá trị hợp đồng hiện hành (dự toán sau phát sinh)
  baseValue: number; // giá trị lúc khởi công
  changeValue: number; // phát sinh đã duyệt
  budgetCost: number;
  doneValue: number; // giá trị thực hiện
  actualCost: number; // chi phí thực tế
  profit: number; // giá trị thực hiện − chi phí thực tế
  expectedProfit: number; // hợp đồng − chi phí dự toán
  billed: number; // tổng mốc đã đề nghị
  retentionHeld: number; // giữ lại trên các mốc đã đề nghị
  retentionReleased: boolean;
  received: number; // đã thu ròng (thu − hoàn)
  receivable: number; // còn phải thu ngay
  subPayable: number;
  laborDue: number;
  cashIn: number;
  cashOut: number;
  netCash: number;
}
export interface ProjectDto {
  id: string;
  code: string;
  name: string;
  clientName: string;
  clientPhone: string;
  address: string;
  contractNo: string;
  status: ProjectStatus;
  startDay: string;
  endDay: string;
  retentionBp: number;
  warrantyMonths: number;
  warrantyUntil: number | null;
  managerName: string;
  note: string;
  progress: number; // % theo giá trị thực hiện / giá trị dự toán
  planProgress: number;
  late: boolean;
  startedAt: number | null;
  completedAt: number | null;
  settledAt: number | null;
  cancelledAt: number | null;
  cancelReason: string;
  settleNote: string;
  createdAt: number;
  money: MoneySummaryDto;
}
export interface ProjectRowDto {
  id: string;
  code: string;
  name: string;
  clientName: string;
  status: ProjectStatus;
  startDay: string;
  endDay: string;
  contractValue: number;
  progress: number;
  planProgress: number;
  late: boolean;
  receivable: number;
  pendingChanges: number;
}
export interface ProjectEventDto {
  id: string;
  kind: string;
  detail: string;
  reason: string;
  amount: number;
  user: string;
  createdAt: number;
}
export interface ProjectDetailDto {
  project: ProjectDto;
  phases: PhaseDto[];
  milestones: MilestoneDto[];
  changes: ChangeDto[];
  progress: ProgressRowDto[];
  diaries: DiaryDto[];
  photos: PhotoDto[];
  subcontracts: SubcontractDto[];
  expenses: ExpenseDto[];
  receipts: ReceiptRowDto[];
  labor: LaborRowDto[];
  materials: MaterialRowDto[];
  costLines: CostLineDto[];
  events: ProjectEventDto[];
}

// ======================================================================== báo cáo
export interface ConstructionReportDto {
  from: string;
  to: string;
  projects: {
    id: string;
    code: string;
    name: string;
    status: ProjectStatus;
    contractValue: number;
    budgetCost: number;
    doneValue: number;
    actualCost: number;
    profit: number;
    progress: number;
    planProgress: number;
    late: boolean;
    receivable: number;
    retentionHeld: number;
    subPayable: number;
    laborDue: number;
    cashIn: number; // trong kỳ
    cashOut: number; // trong kỳ
  }[];
  cashflow: { day: string; cashIn: number; cashOut: number }[];
  totals: { cashIn: number; cashOut: number; receivable: number; retentionHeld: number; subPayable: number; laborDue: number; doneValue: number; actualCost: number; profit: number };
  debts: { kind: 'client' | 'sub' | 'labor'; projectCode: string; name: string; amount: number }[];
  materials: { itemCode: string; itemName: string; unit: string; issuedMilli: number; issuedValue: number; scrapMilli: number; scrapValue: number }[];
}
export interface ConstructionTodayDto {
  activeProjects: number;
  lateProjects: number;
  lateTasks: number;
  receivable: number;
  retentionHeld: number;
  payable: number;
  cashInMonth: number;
  cashOutMonth: number;
  pendingChanges: number;
  readyMilestones: { projectId: string; projectCode: string; projectName: string; name: string; amount: number; dueDay: string | null; overdue: boolean }[];
  lowItems: { id: string; code: string; name: string; unit: string; stockMilli: number; minMilli: number }[];
  projects: { id: string; code: string; name: string; progress: number; planProgress: number; late: boolean; endDay: string }[];
  todayDiaries: number;
}

export const PROJECT_EVENT_LABELS: Record<string, string> = {
  create: 'Tạo công trình',
  edit: 'Sửa thông tin',
  start: 'Khởi công, chốt dự toán',
  complete: 'Hoàn thành, bàn giao',
  settle: 'Quyết toán',
  cancel: 'Hủy công trình',
  task_plan: 'Đổi kế hoạch hạng mục',
  accept: 'Nghiệm thu giai đoạn',
  accept_fail: 'Nghiệm thu không đạt',
  bill: 'Đề nghị thanh toán mốc',
  receipt: 'Thu tiền',
  refund: 'Hoàn tiền',
  change_request: 'Đề xuất phát sinh',
  change_approve: 'Duyệt phát sinh, cập nhật dự toán',
  change_reject: 'Từ chối phát sinh',
  release_retention: 'Giải tỏa tiền giữ lại bảo hành',
  issue: 'Xuất vật tư',
  return: 'Trả vật tư về kho',
  sub_create: 'Hợp đồng thầu phụ',
  sub_accept: 'Nghiệm thu thầu phụ',
  sub_pay: 'Thanh toán thầu phụ',
  expense: 'Chi phí',
  expense_cancel: 'Hủy khoản chi',
  wage_pay: 'Trả công',
  attendance_delete: 'Xóa chấm công',
};
