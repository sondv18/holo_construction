// SPDX-License-Identifier: GPL-3.0-or-later
// Thành phần dùng chung cho các màn công trình: nhãn trạng thái, hộp nhập lý do, số lượng theo đơn vị.
import { useState, type ReactNode } from 'react';
import {
  CHANGE_STATUS_LABELS,
  MILESTONE_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  type ChangeStatus,
  type MilestoneStatus,
  type ProjectStatus,
} from '@construction/shared';
import { t } from '../lib/i18n.ts';
import { fmtMilli, fmtNum } from '../lib/format.ts';
import { Badge, Button, Field, Input, Modal } from './ui.tsx';

const PROJECT_COLOR: Record<ProjectStatus, string> = { draft: 'amber', active: 'sky', completed: 'teal', settled: 'emerald', cancelled: 'red' };
export const ProjectBadge = ({ s }: { s: ProjectStatus }) => <Badge color={PROJECT_COLOR[s]}>{t(PROJECT_STATUS_LABELS[s])}</Badge>;
const MS_COLOR: Record<MilestoneStatus, string> = { waiting: 'slate', ready: 'amber', billed: 'sky', paid: 'emerald' };
export const MilestoneBadge = ({ s }: { s: MilestoneStatus }) => <Badge color={MS_COLOR[s]}>{t(MILESTONE_STATUS_LABELS[s])}</Badge>;
const CH_COLOR: Record<ChangeStatus, string> = { pending: 'amber', approved: 'emerald', rejected: 'red' };
export const ChangeBadge = ({ s }: { s: ChangeStatus }) => <Badge color={CH_COLOR[s]}>{t(CHANGE_STATUS_LABELS[s])}</Badge>;
export const LateBadge = () => <Badge color="red">{t('Trễ')}</Badge>;

/** Số lượng kho (milli) kèm đơn vị: 1500 kg → 1,5 kg. */
export const Q = ({ m, unit }: { m: number; unit: string }) => (
  <span className="tabular-nums">
    {fmtMilli(m)} <span className="text-slate-400">{unit}</span>
  </span>
);
/** Số nguyên kèm đơn vị. */
export const N = ({ n, unit }: { n: number; unit?: string }) => (
  <span className="tabular-nums">
    {fmtNum(n)}
    {unit ? <span className="text-slate-400"> {unit}</span> : null}
  </span>
);

/** Thanh tiến độ 0..100; plan = vạch % kế hoạch tới hôm nay. */
export const Progress = ({ v, plan }: { v: number; plan?: number }) => (
  <div className="relative h-1.5 w-full min-w-16 overflow-hidden rounded-full bg-slate-200">
    <div className={v >= 100 ? 'h-full bg-emerald-500' : plan !== undefined && v < plan ? 'h-full bg-amber-500' : 'h-full bg-brand-500'} style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
    {plan !== undefined && plan > 0 && plan < 100 && <div className="absolute inset-y-0 w-0.5 bg-slate-700" style={{ left: `${plan}%` }} />}
  </div>
);
/** Phần trăm: 31,3%. */
export const Pct = ({ v }: { v: number }) => <span className="tabular-nums">{fmtNum(v)}%</span>;

/** Hộp nhập lý do trước một thao tác phải ghi lý do (hủy, sửa, hoàn tiền…). */
export function ReasonModal({
  title,
  label,
  confirm,
  danger,
  busy,
  onClose,
  onOk,
  children,
}: {
  title: string;
  label?: string;
  confirm?: string;
  danger?: boolean;
  busy?: boolean;
  onClose: () => void;
  onOk: (reason: string) => void;
  children?: ReactNode;
}) {
  const [reason, setReason] = useState('');
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={!reason.trim()} onClick={() => onOk(reason.trim())}>
            {confirm ?? t('Xác nhận')}
          </Button>
        </>
      }
    >
      {children}
      <Field label={label ?? t('Lý do')}>
        <Input autoFocus value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && reason.trim() && onOk(reason.trim())} />
      </Field>
    </Modal>
  );
}

/** Ô một dòng "nhãn — giá trị" trong thẻ chi tiết. */
export const L = ({ a, b, big, tone }: { a: ReactNode; b: ReactNode; big?: boolean; tone?: string }) => (
  <div className="flex justify-between gap-3 border-b border-slate-100 py-1.5 text-sm last:border-0">
    <span className="text-slate-600">{a}</span>
    <span className={[big ? 'font-bold' : '', 'text-right tabular-nums', tone ?? ''].join(' ')}>{b}</span>
  </div>
);

/** Ô số liệu nhanh. */
export const Stat = ({ label, value, tone, hint }: { label: string; value: ReactNode; tone?: string; hint?: ReactNode }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="text-xs text-slate-500">{label}</div>
    <div className={['mt-1 text-xl font-bold tabular-nums', tone ?? ''].join(' ')}>{value}</div>
    {hint && <div className="mt-0.5 text-xs text-slate-500">{hint}</div>}
  </div>
);

/** Bảng đơn giản: thead + tbody, tràn ngang trên màn hẹp. */
export function Table({ head, children, right = [] }: { head: ReactNode[]; children: ReactNode; right?: number[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-slate-500">
          <tr>
            {head.map((h, i) => (
              <th key={i} className={['px-3 py-2 font-medium whitespace-nowrap', right.includes(i) ? 'text-right' : ''].join(' ')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ children, r, className }: { children?: ReactNode; r?: boolean; className?: string }) => (
  <td className={['px-3 py-2', r ? 'text-right tabular-nums' : '', className ?? ''].join(' ')}>{children}</td>
);
