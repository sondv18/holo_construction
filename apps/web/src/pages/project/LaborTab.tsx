// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Nhân công: tổng công, tiền công, đã trả, còn nợ theo từng người; chấm công; trả công
// (không vượt còn nợ); các dòng chấm công của công trình, xóa dòng nhầm có lý do.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, Trash2, Wallet } from 'lucide-react';
import type { AttendanceRowDto, LaborRowDto, PayMethod, ProjectDetailDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtDate, fmtMilli, fmtVnd } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { useApp } from '../../lib/store.ts';
import { Button, Card, Empty, Field, Input } from '../../components/ui.tsx';
import { ReasonModal, Table, Td } from '../../components/cn.tsx';
import { FormModal, MethodSelect, money } from './forms.tsx';
import { AttendanceForm } from './AttendanceForm.tsx';
import { useCall } from './common.ts';

export function LaborTab({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const call = useCall();
  const p = d.project;
  const [attend, setAttend] = useState(false);
  const [pay, setPay] = useState<LaborRowDto | null>(null);
  const [del, setDel] = useState<AttendanceRowDto | null>(null);
  const showCost = can('cost.view');
  const rows = useQuery({ queryKey: ['attendance', p.id], queryFn: () => api.get<AttendanceRowDto[]>(`/attendance?projectId=${p.id}`), enabled: can('labor.attend') || showCost });
  return (
    <div className="space-y-4">
      {can('labor.attend') && p.status === 'active' && (
        <div className="flex justify-end" data-tour="labor-actions">
          <Button onClick={() => setAttend(true)}>
            <CalendarCheck size={16} /> {t('Chấm công')}
          </Button>
        </div>
      )}
      <Card title={t('Công theo người')} flush tour="labor-table">
        {d.labor.length === 0 ? (
          <div className="p-4">
            <Empty title={t('Chưa chấm công ai')} />
          </div>
        ) : (
          <Table head={[t('Công nhân'), t('Đội'), t('Số công'), ...(showCost ? [t('Tiền công'), t('Đã trả'), t('Còn nợ')] : []), '']} right={showCost ? [2, 3, 4, 5] : [2]}>
            {d.labor.map((l) => (
              <tr key={l.workerId}>
                <Td>
                  {l.workerCode} · {l.workerName}
                </Td>
                <Td>{l.crewName}</Td>
                <Td r>{fmtMilli(l.unitsMilli)}</Td>
                {showCost && (
                  <>
                    <Td r>{fmtVnd(l.amount)}</Td>
                    <Td r>{fmtVnd(l.paid)}</Td>
                    <Td r className={l.due > 0 ? 'font-semibold text-amber-700' : undefined}>
                      {fmtVnd(l.due)}
                    </Td>
                  </>
                )}
                <Td className="text-right">
                  {can('payment.pay') && l.due > 0 && p.status !== 'cancelled' && (
                    <Button size="xs" variant="ghost" onClick={() => setPay(l)}>
                      <Wallet size={14} /> {t('Trả công')}
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {rows.data && (
        <Card title={t('Các lần chấm công')} flush>
          {rows.data.length === 0 ? (
            <div className="p-4">
              <Empty title={t('Chưa có')} />
            </div>
          ) : (
            <Table head={[t('Ngày'), t('Công nhân'), t('Hạng mục'), t('Công'), ...(showCost ? [t('Thành tiền')] : []), t('Người chấm'), '']} right={showCost ? [3, 4] : [3]}>
              {rows.data.map((a) => (
                <tr key={a.id}>
                  <Td className="whitespace-nowrap">{fmtDate(a.day)}</Td>
                  <Td>
                    {a.workerName}
                    <div className="text-xs text-slate-500">{a.crewName}</div>
                  </Td>
                  <Td className="text-xs">{a.taskName || t('Chung')}</Td>
                  <Td r>{fmtMilli(a.unitsMilli)}</Td>
                  {showCost && <Td r>{fmtVnd(a.amount)}</Td>}
                  <Td className="text-xs">{a.user}</Td>
                  <Td className="text-right">
                    {can('labor.attend') && p.status !== 'settled' && (
                      <Button size="xs" variant="ghost" onClick={() => setDel(a)} aria-label={t('Xóa')}>
                        <Trash2 size={14} />
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      )}
      {attend && (
        <AttendanceForm
          title={t('Chấm công · {c}', { c: p.code })}
          phases={d.phases}
          busy={call.isPending}
          onClose={() => setAttend(false)}
          onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/attendance`, v), ok: t('Đã chấm công'), done: () => setAttend(false) })}
        />
      )}
      {pay && <PayForm row={pay} busy={call.isPending} onClose={() => setPay(null)} onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/wages`, v), ok: t('Đã trả công'), done: () => setPay(null) })} />}
      {del && (
        <ReasonModal
          title={t('Xóa chấm công {n} ngày {d}', { n: del.workerName, d: fmtDate(del.day) })}
          danger
          busy={call.isPending}
          onClose={() => setDel(null)}
          onOk={(reason) => call.mutate({ run: () => api.post(`/attendance/${del.id}/delete`, { reason }), ok: t('Đã xóa'), done: () => setDel(null) })}
        />
      )}
    </div>
  );
}

function PayForm({ row, busy, onClose, onSave }: { row: LaborRowDto; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const [f, setF] = useState({ amount: row.due, method: 'cash' as PayMethod, note: '' });
  return (
    <FormModal title={t('Trả công {n}', { n: row.workerName })} busy={busy} disabled={f.amount <= 0 || f.amount > row.due} onClose={onClose} onSave={() => onSave({ clientKey: key, workerId: row.workerId, ...f })}>
      <p className="mb-3 text-sm text-slate-600">
        {t('Còn nợ')}: <b>{fmtVnd(row.due)}</b>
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
