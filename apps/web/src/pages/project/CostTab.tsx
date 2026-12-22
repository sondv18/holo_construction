// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Thầu phụ & chi phí: dự toán so thực tế theo hạng mục (vật tư, nhân công, thầu phụ, khác);
// hợp đồng thầu phụ (nghiệm thu khối lượng, thanh toán, giữ lại); chi phí khác (máy, vận chuyển…).
import { useState } from 'react';
import { Ban, CheckCircle2, Plus, Wallet } from 'lucide-react';
import { EXPENSE_KINDS, EXPENSE_KIND_LABELS, PAY_METHOD_LABELS, type ExpenseDto, type ExpenseKind, type PayMethod, type ProjectDetailDto, type SubcontractDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtDate, fmtVnd, todayIso } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { useApp } from '../../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Select } from '../../components/ui.tsx';
import { ReasonModal, Table, Td } from '../../components/cn.tsx';
import { FormModal, MethodSelect, money, TaskSelect } from './forms.tsx';
import { useCall } from './common.ts';

export function CostTab({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const call = useCall();
  const p = d.project;
  const [dlg, setDlg] = useState<'' | 'sub' | 'expense'>('');
  const [acc, setAcc] = useState<SubcontractDto | null>(null);
  const [pay, setPay] = useState<SubcontractDto | null>(null);
  const [cancel, setCancel] = useState<ExpenseDto | null>(null);
  const showCost = can('cost.view');
  const open = p.status === 'active' || p.status === 'completed';
  return (
    <div className="space-y-4">
      <div className="flex justify-end gap-2" data-tour="cost-actions">
        {can('sub.manage') && p.status === 'active' && (
          <Button variant="outline" onClick={() => setDlg('sub')}>
            <Plus size={16} /> {t('Hợp đồng thầu phụ')}
          </Button>
        )}
        {can('payment.pay') && open && (
          <Button onClick={() => setDlg('expense')}>
            <Plus size={16} /> {t('Chi phí khác')}
          </Button>
        )}
      </div>
      {showCost && (
        <Card title={t('Dự toán so thực tế')} flush tour="cost-lines">
          <Table
            head={[t('Hạng mục'), t('Giá trị thực hiện'), t('Dự toán theo đã làm'), t('Vật tư'), t('Nhân công'), t('Thầu phụ'), t('Khác'), t('Thực tế'), t('Chênh lệch')]}
            right={[1, 2, 3, 4, 5, 6, 7, 8]}
          >
            {d.costLines.map((c) => (
              <tr key={c.taskId ?? 'general'}>
                <Td>{c.taskId ? `${c.code} · ${c.name}` : t('Chi phí chung')}</Td>
                <Td r>{fmtVnd(c.doneValue)}</Td>
                <Td r>{fmtVnd(c.earnedBudget)}</Td>
                <Td r>{fmtVnd(c.actualMat)}</Td>
                <Td r>{fmtVnd(c.actualLabor)}</Td>
                <Td r>{fmtVnd(c.actualSub)}</Td>
                <Td r>{fmtVnd(c.actualOther)}</Td>
                <Td r className="font-semibold">
                  {fmtVnd(c.actual)}
                </Td>
                <Td r className={c.variance > 0 ? 'text-red-600' : 'text-emerald-700'}>
                  {c.variance > 0 ? '+' : ''}
                  {fmtVnd(c.variance)}
                </Td>
              </tr>
            ))}
          </Table>
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">{t('Chênh lệch = chi phí thực tế − chi phí dự toán tương ứng khối lượng đã làm. Dương là vượt dự toán.')}</p>
        </Card>
      )}
      <Card title={t('Thầu phụ')} flush tour="cost-subs">
        {d.subcontracts.length === 0 ? (
          <div className="p-4">
            <Empty title={t('Chưa có hợp đồng thầu phụ')} />
          </div>
        ) : (
          <Table head={[t('Mã'), t('Nhà thầu phụ'), t('Phạm vi'), t('Giá trị'), t('Đã nghiệm thu'), t('Giữ lại'), t('Đã trả'), t('Còn phải trả'), '']} right={[3, 4, 5, 6, 7]}>
            {d.subcontracts.map((s) => (
              <tr key={s.id}>
                <Td className="font-medium">{s.code}</Td>
                <Td>
                  {s.partner}
                  {s.phone && <div className="text-xs text-slate-500">{s.phone}</div>}
                </Td>
                <Td className="text-xs">
                  {s.scope}
                  {s.taskName && <div className="text-slate-500">{s.taskName}</div>}
                </Td>
                <Td r>{fmtVnd(s.value)}</Td>
                <Td r>{fmtVnd(s.accepted)}</Td>
                <Td r>
                  {fmtVnd(s.retentionHeld)}
                  {s.retentionReleased && <div className="text-xs text-emerald-700">{t('đã giải tỏa')}</div>}
                </Td>
                <Td r>{fmtVnd(s.paid)}</Td>
                <Td r className={s.payable > 0 ? 'font-semibold text-amber-700' : undefined}>
                  {fmtVnd(s.payable)}
                </Td>
                <Td className="whitespace-nowrap text-right">
                  {can('sub.manage') && p.status === 'active' && s.accepted < s.value && (
                    <Button size="xs" variant="ghost" onClick={() => setAcc(s)}>
                      <CheckCircle2 size={14} /> {t('Nghiệm thu')}
                    </Button>
                  )}
                  {can('payment.pay') && s.payable > 0 && (
                    <Button size="xs" variant="ghost" onClick={() => setPay(s)}>
                      <Wallet size={14} /> {t('Trả')}
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card title={t('Chi phí khác')} flush tour="cost-expenses">
        {d.expenses.length === 0 ? (
          <div className="p-4">
            <Empty title={t('Chưa có khoản chi nào')} />
          </div>
        ) : (
          <Table head={[t('Ngày'), t('Loại'), t('Nội dung'), t('Hạng mục'), t('Người nhận'), t('Số tiền'), t('Hình thức'), '']} right={[5]}>
            {d.expenses.map((e) => (
              <tr key={e.id} className={e.cancelled ? 'opacity-50' : ''}>
                <Td className="whitespace-nowrap">{fmtDate(e.day)}</Td>
                <Td>{t(EXPENSE_KIND_LABELS[e.kind])}</Td>
                <Td>
                  {e.note}
                  {e.cancelled && (
                    <div className="text-xs text-red-600">
                      {t('Đã hủy')}: {e.cancelReason}
                    </div>
                  )}
                </Td>
                <Td className="text-xs">{e.taskName || t('Chung')}</Td>
                <Td className="text-xs">{e.payee}</Td>
                <Td r className={e.cancelled ? 'line-through' : undefined}>
                  {fmtVnd(e.amount)}
                </Td>
                <Td className="text-xs">{t(PAY_METHOD_LABELS[e.method as PayMethod] ?? e.method)}</Td>
                <Td className="text-right">
                  {can('payment.pay') && !e.cancelled && p.status !== 'settled' && (
                    <Button size="xs" variant="ghost" onClick={() => setCancel(e)} aria-label={t('Hủy')}>
                      <Ban size={14} />
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {dlg === 'sub' && <SubForm d={d} busy={call.isPending} onClose={() => setDlg('')} onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/subcontracts`, v), done: () => setDlg('') })} />}
      {dlg === 'expense' && <ExpenseForm d={d} busy={call.isPending} onClose={() => setDlg('')} onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/expenses`, v), done: () => setDlg('') })} />}
      {acc && <SubAcceptForm s={acc} busy={call.isPending} onClose={() => setAcc(null)} onSave={(v) => call.mutate({ run: () => api.post(`/subcontracts/${acc.id}/accept`, v), ok: t('Đã nghiệm thu thầu phụ'), done: () => setAcc(null) })} />}
      {pay && <SubPayForm s={pay} busy={call.isPending} onClose={() => setPay(null)} onSave={(v) => call.mutate({ run: () => api.post(`/subcontracts/${pay.id}/pay`, v), ok: t('Đã thanh toán thầu phụ'), done: () => setPay(null) })} />}
      {cancel && (
        <ReasonModal
          title={t('Hủy khoản chi {n}', { n: fmtVnd(cancel.amount) })}
          danger
          busy={call.isPending}
          onClose={() => setCancel(null)}
          onOk={(reason) => call.mutate({ run: () => api.post(`/expenses/${cancel.id}/cancel`, { reason }), ok: t('Đã hủy khoản chi'), done: () => setCancel(null) })}
        />
      )}
    </div>
  );
}

function SubForm({ d, busy, onClose, onSave }: { d: ProjectDetailDto; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const [f, setF] = useState({ partner: '', phone: '', scope: '', taskId: '', value: 0, retentionBp: 500 });
  return (
    <FormModal
      title={t('Hợp đồng thầu phụ')}
      busy={busy}
      disabled={!f.partner.trim() || !f.scope.trim() || f.value <= 0}
      onClose={onClose}
      onSave={() => onSave({ clientKey: key, ...f, taskId: f.taskId || null })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Nhà thầu phụ')}>
          <Input autoFocus value={f.partner} onChange={(e) => setF({ ...f, partner: e.target.value })} />
        </Field>
        <Field label={t('Điện thoại')}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label={t('Phạm vi công việc')} className="sm:col-span-2">
          <Input value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} />
        </Field>
        <Field label={t('Hạng mục')} className="sm:col-span-2">
          <TaskSelect phases={d.phases} value={f.taskId} onChange={(v) => setF({ ...f, taskId: v })} />
        </Field>
        <Field label={t('Giá trị hợp đồng')}>
          <Input type="number" min={0} value={f.value || ''} onChange={(e) => setF({ ...f, value: money(e.target.value) })} />
        </Field>
        <Field label={t('Giữ lại bảo hành (%)')}>
          <Input inputMode="decimal" value={String(f.retentionBp / 100)} onChange={(e) => setF({ ...f, retentionBp: Math.round((Number(e.target.value.replace(',', '.')) || 0) * 100) })} />
        </Field>
      </div>
    </FormModal>
  );
}

function SubAcceptForm({ s, busy, onClose, onSave }: { s: SubcontractDto; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const left = s.value - s.accepted;
  const [f, setF] = useState({ amount: left, day: todayIso(), note: '' });
  return (
    <FormModal title={t('Nghiệm thu khối lượng {c}', { c: s.code })} busy={busy} disabled={f.amount <= 0 || f.amount > left} onClose={onClose} onSave={() => onSave({ clientKey: key, ...f, reason: '' })}>
      <p className="mb-3 text-sm text-slate-600">
        {s.partner} · {t('còn chưa nghiệm thu')} <b>{fmtVnd(left)}</b>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Giá trị nghiệm thu')}>
          <Input autoFocus type="number" min={0} value={f.amount || ''} onChange={(e) => setF({ ...f, amount: money(e.target.value) })} />
        </Field>
        <Field label={t('Ngày')}>
          <Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </FormModal>
  );
}

function SubPayForm({ s, busy, onClose, onSave }: { s: SubcontractDto; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const [f, setF] = useState({ amount: s.payable, method: 'transfer' as PayMethod, note: '' });
  return (
    <FormModal title={t('Thanh toán thầu phụ {c}', { c: s.code })} busy={busy} disabled={f.amount <= 0 || f.amount > s.payable} onClose={onClose} onSave={() => onSave({ clientKey: key, ...f })}>
      <p className="mb-3 text-sm text-slate-600">
        {s.partner} · {t('còn phải trả')} <b>{fmtVnd(s.payable)}</b>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Số tiền')}>
          <Input autoFocus type="number" min={0} value={f.amount || ''} onChange={(e) => setF({ ...f, amount: money(e.target.value) })} />
        </Field>
        <Field label={t('Hình thức')}>
          <MethodSelect value={f.method} onChange={(v) => setF({ ...f, method: v })} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </FormModal>
  );
}

function ExpenseForm({ d, busy, onClose, onSave }: { d: ProjectDetailDto; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const [f, setF] = useState({ kind: 'machine' as ExpenseKind, taskId: '', payee: '', amount: 0, method: 'cash' as PayMethod, day: todayIso(), note: '' });
  return (
    <FormModal title={t('Chi phí khác')} busy={busy} disabled={f.amount <= 0 || !f.note.trim()} onClose={onClose} onSave={() => onSave({ clientKey: key, ...f, taskId: f.taskId || null })}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Loại')}>
          <Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as ExpenseKind })}>
            {EXPENSE_KINDS.map((k) => (
              <option key={k} value={k}>
                {t(EXPENSE_KIND_LABELS[k])}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Ngày')}>
          <Input type="date" max={todayIso()} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        </Field>
        <Field label={t('Nội dung chi')} className="sm:col-span-2">
          <Input autoFocus value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        <Field label={t('Hạng mục')} className="sm:col-span-2">
          <TaskSelect phases={d.phases} value={f.taskId} onChange={(v) => setF({ ...f, taskId: v })} />
        </Field>
        <Field label={t('Người nhận')}>
          <Input value={f.payee} onChange={(e) => setF({ ...f, payee: e.target.value })} />
        </Field>
        <Field label={t('Số tiền')}>
          <Input type="number" min={0} value={f.amount || ''} onChange={(e) => setF({ ...f, amount: money(e.target.value) })} />
        </Field>
        <Field label={t('Hình thức')}>
          <MethodSelect value={f.method} onChange={(v) => setF({ ...f, method: v })} />
        </Field>
      </div>
      <p className="mt-3 text-xs text-slate-500">
        <Badge>{t('Lưu ý')}</Badge> {t('Khoản chi đã ghi không sửa được; ghi nhầm thì hủy có lý do rồi ghi lại.')}
      </p>
    </FormModal>
  );
}
