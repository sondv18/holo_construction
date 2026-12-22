// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Phát sinh: đề xuất tăng / giảm khối lượng hạng mục có sẵn hoặc thêm hạng mục mới (bắt buộc lý do);
// người có quyền duyệt mới duyệt / từ chối; duyệt xong dự toán và giá trị hợp đồng cập nhật ngay.
import { useState } from 'react';
import { Check, Plus, Trash2, X } from 'lucide-react';
import type { ProjectDetailDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtDateTime, fmtMilli, fmtVnd, toMilli } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { useApp } from '../../lib/store.ts';
import { Button, Card, Empty, Field, Input, Select, Textarea } from '../../components/ui.tsx';
import { ChangeBadge, ReasonModal, Table, Td } from '../../components/cn.tsx';
import { emptyTask, FormModal, TaskFields, type TaskFormValue } from './forms.tsx';
import { useCall } from './common.ts';

export function ChangesTab({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const call = useCall();
  const p = d.project;
  const [req, setReq] = useState(false);
  const [reject, setReject] = useState<string | null>(null);
  const showCost = can('cost.view');
  return (
    <div className="space-y-4">
      {can('change.request') && p.status === 'active' && (
        <div className="flex justify-end" data-tour="changes-new">
          <Button onClick={() => setReq(true)}>
            <Plus size={16} /> {t('Đề xuất phát sinh')}
          </Button>
        </div>
      )}
      {d.changes.length === 0 ? (
        <Empty title={t('Chưa có phát sinh')}>{t('Sau khởi công, mọi thay đổi khối lượng hay hạng mục đều đi qua phát sinh để có người duyệt và lưu vết.')}</Empty>
      ) : (
        d.changes.map((c) => (
          <Card
            key={c.id}
            flush
            tour="changes-card"
            title={
              <span className="flex flex-wrap items-center gap-2">
                {c.code} · {c.title} <ChangeBadge s={c.status} />
              </span>
            }
            actions={
              c.status === 'pending' &&
              can('change.approve') && (
                <>
                  <Button size="sm" onClick={() => call.mutate({ run: () => api.post(`/changes/${c.id}/decide`, { approve: true, note: '' }), ok: t('Đã duyệt, dự toán đã cập nhật') })} loading={call.isPending}>
                    <Check size={14} /> {t('Duyệt')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setReject(c.id)}>
                    <X size={14} /> {t('Từ chối')}
                  </Button>
                </>
              )
            }
          >
            <p className="px-4 py-2 text-sm text-slate-600">
              {t('Lý do')}: {c.reason} · {c.createdBy} · {fmtDateTime(c.createdAt)}
              {c.decidedAt && (
                <>
                  <br />
                  {c.status === 'approved' ? t('Duyệt') : t('Từ chối')}: {c.decidedBy} · {fmtDateTime(c.decidedAt)} {c.decideNote && `· ${c.decideNote}`}
                </>
              )}
            </p>
            <Table head={[t('Hạng mục'), t('Thay đổi khối lượng'), t('Đơn giá'), t('Giá trị'), ...(showCost ? [t('Chi phí')] : [])]} right={showCost ? [1, 2, 3, 4] : [1, 2, 3]}>
              {c.lines.map((l, i) => (
                <tr key={i}>
                  <Td>
                    {l.taskCode} · {l.taskName} {l.isNew && <span className="text-xs text-violet-700">({t('hạng mục mới')})</span>}
                  </Td>
                  <Td r className={l.deltaQtyMilli < 0 ? 'text-red-600' : undefined}>
                    {l.deltaQtyMilli > 0 ? '+' : ''}
                    {fmtMilli(l.deltaQtyMilli)} <span className="text-slate-400">{l.unit}</span>
                  </Td>
                  <Td r>{fmtVnd(l.unitPrice)}</Td>
                  <Td r>{fmtVnd(l.valueDelta)}</Td>
                  {showCost && <Td r>{fmtVnd(l.costDelta)}</Td>}
                </tr>
              ))}
              <tr className="font-semibold">
                <Td>{t('Tổng')}</Td>
                <Td />
                <Td />
                <Td r>{fmtVnd(c.valueDelta)}</Td>
                {showCost && <Td r>{fmtVnd(c.costDelta)}</Td>}
              </tr>
            </Table>
          </Card>
        ))
      )}
      {req && <ChangeForm d={d} busy={call.isPending} onClose={() => setReq(false)} onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/changes`, v), ok: t('Đã gửi đề xuất phát sinh'), done: () => setReq(false) })} />}
      {reject && (
        <ReasonModal
          title={t('Từ chối phát sinh')}
          danger
          busy={call.isPending}
          onClose={() => setReject(null)}
          onOk={(note) => call.mutate({ run: () => api.post(`/changes/${reject}/decide`, { approve: false, note }), ok: t('Đã từ chối'), done: () => setReject(null) })}
        />
      )}
    </div>
  );
}

type Line = { kind: 'qty'; taskId: string; qty: string } | { kind: 'new'; task: TaskFormValue };

function ChangeForm({ d, busy, onClose, onSave }: { d: ProjectDetailDto; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const open = d.phases.filter((ph) => !ph.accepted);
  const tasks = open.flatMap((ph) => ph.tasks);
  const [title, setTitle] = useState('');
  const [reason, setReason] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const set = (i: number, l: Line) => setLines(lines.map((x, j) => (j === i ? l : x)));
  const ok = title.trim() && reason.trim() && lines.length > 0 && lines.every((l) => (l.kind === 'qty' ? l.taskId && toMilli(l.qty) !== 0 : l.task.code && l.task.name && l.task.qtyMilli > 0));
  return (
    <FormModal
      title={t('Đề xuất phát sinh')}
      wide="xl"
      busy={busy}
      disabled={!ok}
      saveLabel={t('Gửi đề xuất')}
      onClose={onClose}
      onSave={() =>
        onSave({
          clientKey: key,
          title,
          reason,
          lines: lines.map((l) => (l.kind === 'qty' ? { taskId: l.taskId, deltaQtyMilli: toMilli(l.qty), task: null } : { taskId: null, deltaQtyMilli: 0, task: l.task })),
        })
      }
    >
      <div className="space-y-3">
        <Field label={t('Nội dung phát sinh')}>
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t('Lý do')}>
          <Textarea rows={2} value={reason} placeholder={t('Chủ đầu tư yêu cầu thêm, thay đổi thiết kế, điều kiện thực tế…')} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {lines.map((l, i) => (
          <div key={i} className="rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between text-sm font-semibold">
              {l.kind === 'qty' ? t('Thay đổi khối lượng hạng mục có sẵn') : t('Hạng mục mới')}
              <Button size="xs" variant="ghost" aria-label={t('Xóa')} onClick={() => setLines(lines.filter((_, j) => j !== i))}>
                <Trash2 size={14} />
              </Button>
            </div>
            {l.kind === 'qty' ? (
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label={t('Hạng mục')} className="sm:col-span-2">
                  <Select value={l.taskId} onChange={(e) => set(i, { ...l, taskId: e.target.value })}>
                    {tasks.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.code} · {x.name} ({fmtMilli(x.qtyMilli)} {x.unit}, {t('đã làm')} {fmtMilli(x.doneMilli)})
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label={t('Tăng (+) / giảm (−)')}>
                  <Input inputMode="decimal" value={l.qty} placeholder="+5 / -2" onChange={(e) => set(i, { ...l, qty: e.target.value })} />
                </Field>
              </div>
            ) : (
              <TaskFields f={l.task} setF={(v) => set(i, { kind: 'new', task: v })} phases={open} />
            )}
          </div>
        ))}
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!tasks.length} onClick={() => setLines([...lines, { kind: 'qty', taskId: tasks[0]?.id ?? '', qty: '' }])}>
            <Plus size={14} /> {t('Thay đổi khối lượng')}
          </Button>
          <Button size="sm" variant="outline" disabled={!open.length} onClick={() => setLines([...lines, { kind: 'new', task: emptyTask(open[0]?.id ?? '', d.project.startDay) }])}>
            <Plus size={14} /> {t('Hạng mục mới')}
          </Button>
        </div>
      </div>
    </FormModal>
  );
}
