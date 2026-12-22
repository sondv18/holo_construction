// SPDX-License-Identifier: GPL-3.0-or-later
// Phần chung: phương thức thanh toán, ca thu tiền và đối soát, khoảng ngày báo cáo, nhật ký thao tác.
import { z } from 'zod';

const str = (max: number) => z.string().trim().max(max);
const money = z.coerce.number().int().min(0).max(100_000_000_000);

export const PAY_METHODS = ['cash', 'transfer', 'qr', 'card'] as const;
export type PayMethod = (typeof PAY_METHODS)[number];
export const PAY_METHOD_LABELS: Record<PayMethod, string> = { cash: 'Tiền mặt', transfer: 'Chuyển khoản', qr: 'Quét QR', card: 'Thẻ' };

// ---------- ca thu tiền & đối soát
export const OpenShiftInput = z.object({ openingCash: money.default(0), note: str(200).default('') });
export const CloseShiftInput = z.object({ countedCash: money, note: str(300).default('') });
export interface ShiftSummaryDto {
  cashIn: number;
  cashRefund: number;
  transfer: number;
  qr: number;
  card: number;
  receipts: number; // số khoản thu trong ca
  refunds: number; // số khoản hoàn trong ca
  cashOut: number; // chi tiền mặt: thầu phụ, trả công, chi phí khác
  payouts: number; // số khoản chi trong ca
  expectedCash: number;
}
export interface ShiftDto {
  id: string;
  code: string;
  status: 'open' | 'closed';
  openingCash: number;
  countedCash: number | null;
  expectedCash: number | null;
  diff: number | null;
  note: string;
  openedBy: string;
  openedAt: number;
  closedBy: string | null;
  closedAt: number | null;
  summary: ShiftSummaryDto;
}

export const RangeQuery = z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) });

export const AuditQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  kind: z.enum(['all', 'cancel', 'payment', 'refund', 'edit', 'stock', 'site', 'change']).default('all'),
  limit: z.coerce.number().int().min(1).max(5000).default(500),
});
export interface AuditRowDto {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  user: string;
  reason: string;
  detail: string;
  createdAt: number;
}

/** Tên thao tác trong nhật ký (cả màn hình và file Excel). */
export const AUDIT_LABELS: Record<string, string> = {
  'project.create': 'Tạo công trình',
  'project.edit': 'Sửa công trình',
  'project.start': 'Khởi công, chốt dự toán',
  'project.complete': 'Hoàn thành, bàn giao',
  'project.settle': 'Quyết toán công trình',
  'project.cancel': 'Hủy công trình',
  'task.update': 'Sửa hạng mục dự toán',
  'task.delete': 'Xóa hạng mục dự toán',
  'task.plan': 'Đổi kế hoạch hạng mục',
  'milestone.update': 'Sửa mốc thanh toán',
  'milestone.bill': 'Đề nghị thanh toán mốc',
  'phase.accept': 'Nghiệm thu giai đoạn',
  'phase.accept_short': 'Nghiệm thu khi chưa đủ khối lượng',
  'phase.accept_fail': 'Nghiệm thu không đạt',
  'progress.over': 'Khối lượng vượt dự toán',
  'change.request': 'Đề xuất phát sinh',
  'change.approve': 'Duyệt phát sinh',
  'change.reject': 'Từ chối phát sinh',
  'receipt.payment': 'Thu tiền chủ đầu tư',
  'receipt.refund': 'Hoàn tiền chủ đầu tư',
  'retention.release': 'Giải tỏa giữ lại bảo hành',
  'sub.create': 'Hợp đồng thầu phụ',
  'sub.accept': 'Nghiệm thu thầu phụ',
  'sub.pay': 'Thanh toán thầu phụ',
  'expense.create': 'Ghi chi phí',
  'expense.cancel': 'Hủy khoản chi',
  'wage.pay': 'Trả công',
  'attendance.delete': 'Xóa chấm công',
  'item.update': 'Sửa vật tư',
  'stock.in': 'Nhập kho',
  'stock.scrap': 'Hao hụt / hủy trong kho',
  'stock.count': 'Kiểm kê',
  'stock.over_issue': 'Xuất vượt định mức',
};
export const AUDIT_KIND_LABELS: Record<z.infer<typeof AuditQuery>['kind'], string> = {
  all: 'Tất cả',
  cancel: 'Hủy công trình, khoản chi, chấm công',
  payment: 'Thu, chi tiền',
  refund: 'Hoàn tiền',
  edit: 'Sửa công trình, dự toán, vật tư',
  stock: 'Kho, vật tư',
  site: 'Hiện trường, nghiệm thu',
  change: 'Phát sinh, quyết toán',
};
