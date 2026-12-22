// SPDX-License-Identifier: GPL-3.0-or-later
// Vai trò và quyền trong đội thi công (docs/02-dac-ta.md mục B).

export type SystemRole = 'owner' | 'manager' | 'engineer' | 'storekeeper' | 'foreman' | 'accountant';
export const SYSTEM_ROLES: SystemRole[] = ['owner', 'manager', 'engineer', 'storekeeper', 'foreman', 'accountant'];

export const ROLE_LABELS: Record<SystemRole, string> = {
  owner: 'Chủ thầu',
  manager: 'Quản lý dự án',
  engineer: 'Chỉ huy trưởng / kỹ thuật',
  storekeeper: 'Thủ kho',
  foreman: 'Đội trưởng',
  accountant: 'Kế toán',
};

/** Quyền. Giao diện ẩn/hiện theo quyền; máy chủ luôn kiểm lại. */
export type Permission =
  | 'catalog.manage' // vật tư, đội, công nhân
  | 'project.view' // xem công trình, dự toán, tiến độ
  | 'project.manage' // tạo / sửa công trình, dự toán khi lập, mốc thanh toán, khởi công, bàn giao, hủy
  | 'project.settle' // quyết toán công trình
  | 'site.log' // nhật ký, ảnh, khối lượng thực hiện
  | 'site.accept' // nghiệm thu giai đoạn
  | 'labor.attend' // chấm công
  | 'change.request' // đề xuất phát sinh
  | 'change.approve' // duyệt phát sinh, nghiệm thu khi chưa đủ khối lượng
  | 'stock.manage' // nhập kho theo lô, hao hụt, kiểm kê
  | 'stock.issue' // xuất / nhận trả vật tư công trình
  | 'sub.manage' // hợp đồng thầu phụ, nghiệm thu khối lượng thầu phụ
  | 'payment.receive' // đề nghị thanh toán mốc, thu tiền chủ đầu tư
  | 'payment.refund' // hoàn tiền
  | 'payment.pay' // chi trả thầu phụ, trả công, chi phí khác
  | 'retention.release' // giải tỏa tiền giữ lại bảo hành
  | 'cost.view' // chi phí, lãi công trình
  | 'report.view' // báo cáo, tổng quan
  | 'settings.manage' // cài đặt đơn vị
  | 'users.manage' // tài khoản đăng nhập
  | 'shift.manage' // mở / đóng ca quỹ, đối soát
  | 'audit.view'; // nhật ký thao tác

const ALL: Permission[] = [
  'catalog.manage',
  'project.view',
  'project.manage',
  'project.settle',
  'site.log',
  'site.accept',
  'labor.attend',
  'change.request',
  'change.approve',
  'stock.manage',
  'stock.issue',
  'sub.manage',
  'payment.receive',
  'payment.refund',
  'payment.pay',
  'retention.release',
  'cost.view',
  'report.view',
  'settings.manage',
  'users.manage',
  'shift.manage',
  'audit.view',
];

const MATRIX: Record<SystemRole, Permission[]> = {
  owner: ALL,
  manager: ALL.filter((p) => p !== 'settings.manage' && p !== 'users.manage'),
  engineer: ['project.view', 'site.log', 'site.accept', 'labor.attend', 'change.request', 'sub.manage'],
  storekeeper: ['project.view', 'catalog.manage', 'stock.manage', 'stock.issue'],
  foreman: ['project.view', 'site.log', 'labor.attend'],
  accountant: ['project.view', 'payment.receive', 'payment.refund', 'payment.pay', 'shift.manage', 'cost.view', 'report.view'],
};

export function roleCan(role: SystemRole, p: Permission): boolean {
  return MATRIX[role]?.includes(p) ?? false;
}

export function permissionsOf(role: SystemRole): Permission[] {
  return [...(MATRIX[role] ?? [])];
}

export const isOwner = (r: SystemRole) => r === 'owner';
