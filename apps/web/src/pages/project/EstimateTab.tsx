// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Dự toán & tiến độ: giai đoạn → hạng mục (khối lượng, đơn giá, chi phí dự toán, đã làm),
// thanh kế hoạch dạng Gantt có vạch hôm nay; lập / sửa dự toán khi đang lập; đổi kế hoạch có lý do;
// nghiệm thu giai đoạn.
import { useState } from 'react';
import { CheckCircle2, Pencil, Plus, Trash2, XCircle } from 'lucide-react';
import type { PhaseDto, ProjectDetailDto, TaskDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtMilli, fmtVnd, todayIso } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { useApp } from '../../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Select, Switch, Textarea } from '../../components/ui.tsx';
import { LateBadge, Pct, Progress, Table, Td } from '../../components/cn.tsx';
import { emptyTask, FormModal, TaskFields, taskValue, type TaskFormValue } from './forms.tsx';
import { dayNo, useCall } from './common.ts';
import { useQuery } from '@tanstack/react-query';
import type { CrewDto } from '@construction/shared';

export function EstimateTab({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const call = useCall();
  const p = d.project;
  const draft = p.status === 'draft';
  const editable = draft && can('project.manage');
  const showCost = can('cost.view');
  const [phaseDlg, setPhaseDlg] = useState<PhaseDto | 'new' | null>(null);
  const [taskDlg, setTaskDlg] = useState<{ task: TaskDto | null; phaseId: string } | null>(null);
  const [planDlg, setPlanDlg] = useState<TaskDto | null>(null);
  const [acceptDlg, setAcceptDlg] = useState<PhaseDto | null>(null);
  const [delPhase, setDelPhase] = useState<PhaseDto | null>(null);

  // khung thời gian của Gantt
  const all = d.phases.flatMap((ph) => ph.tasks);
  const lo = Math.min(dayNo(p.startDay), ...all.map((x) => dayNo(x.planStart)));
  const hi = Math.max(dayNo(p.endDay), ...all.map((x) => dayNo(x.planEnd)));
  const span = Math.max(1, hi - lo + 1);
  const today = dayNo(todayIso());
  const pos = (n: number) => `${((n - lo) / span) * 100}%`;

  return (
    <div className="space-y-4">
      {editable && (
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setPhaseDlg('new')} data-tour="estimate-phase">
            <Plus size={16} /> {t('Giai đoạn')}
          </Button>
          <Button onClick={() => setTaskDlg({ task: null, phaseId: d.phases.find((x) => !x.accepted)?.id ?? '' })} data-tour="estimate-task">
            <Plus size={16} /> {t('Hạng mục')}
          </Button>
        </div>
      )}
      {draft && (
        <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
          {t('Công trình đang lập dự toán: thêm giai đoạn, hạng mục (khối lượng, đơn giá, định mức vật tư) và mốc thanh toán, rồi bấm Khởi công để chốt dự toán gốc. Sau khởi công, thay đổi khối lượng phải qua Phát sinh.')}
        </p>
      )}
      {d.phases.map((ph) => (
        <Card
          key={ph.id}
          flush
          tour="estimate-phase-card"
          title={
            <span className="flex flex-wrap items-center gap-2">
              {ph.name}
              {ph.accepted ? (
                <Badge color="emerald">
                  {t('Đã nghiệm thu')} · {fmtDateTime(ph.acceptedAt)}
                </Badge>
              ) : null}
              <span className="text-xs font-normal text-slate-500">
                {fmtVnd(ph.value)} · <Pct v={ph.progress} />
              </span>
            </span>
          }
          actions={
            <>
              {editable && (
                <>
                  <Button size="xs" variant="ghost" onClick={() => setPhaseDlg(ph)} aria-label={t('Sửa')}>
                    <Pencil size={14} />
                  </Button>
                  <Button size="xs" variant="ghost" onClick={() => setDelPhase(ph)} aria-label={t('Xóa')}>
                    <Trash2 size={14} />
                  </Button>
                </>
              )}
              {can('site.accept') && p.status === 'active' && !ph.accepted && (
                <Button size="sm" variant="outline" onClick={() => setAcceptDlg(ph)}>
                  <CheckCircle2 size={14} /> {t('Nghiệm thu')}
                </Button>
              )}
            </>
          }
        >
          {ph.tasks.length === 0 ? (
            <div className="p-4">
              <Empty title={t('Giai đoạn chưa có hạng mục')} />
            </div>
          ) : (
            <Table
              head={[t('Mã'), t('Hạng mục'), t('Khối lượng'), t('Đã làm'), t('Đơn giá'), t('Giá trị'), ...(showCost ? [t('Chi phí dự toán')] : []), t('Kế hoạch'), '']}
              right={showCost ? [2, 3, 4, 5, 6] : [2, 3, 4, 5]}
            >
              {ph.tasks.map((tk) => (
                <tr key={tk.id}>
                  <Td className="font-medium">
                    {tk.code}
                    {tk.origin === 'change' && (
                      <Badge color="violet" className="ml-1">
                        {t('PS')}
                      </Badge>
                    )}
                  </Td>
                  <Td>
                    {tk.name}
                    <div className="text-xs text-slate-500">
                      {tk.crewName || t('Chưa phân đội')}
                      {tk.materials.length > 0 && ` · ${t('{n} vật tư định mức', { n: tk.materials.length })}`}
                    </div>
                  </Td>
                  <Td r>
                    {fmtMilli(tk.qtyMilli)} <span className="text-slate-400">{tk.unit}</span>
                    {tk.qtyMilli !== tk.baseQtyMilli && p.status !== 'draft' && <div className="text-xs text-slate-500">{t('gốc')} {fmtMilli(tk.baseQtyMilli)}</div>}
                  </Td>
                  <Td r>
                    {fmtMilli(tk.doneMilli)}
                    <div className="text-xs text-slate-500">
                      <Pct v={tk.progress} />
                    </div>
                  </Td>
                  <Td r>{fmtVnd(tk.unitPrice)}</Td>
                  <Td r>{fmtVnd(tk.value)}</Td>
                  {showCost && <Td r>{fmtVnd(tk.budgetCost)}</Td>}
                  <Td className="min-w-56">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>
                        {fmtDate(tk.planStart)} → {fmtDate(tk.planEnd)}
                      </span>
                      {tk.late && <LateBadge />}
                    </div>
                    <div className="relative mt-1 h-3 rounded bg-slate-100">
                      <div
                        className={tk.late ? 'absolute inset-y-0 rounded bg-red-200' : 'absolute inset-y-0 rounded bg-brand-100'}
                        style={{ left: pos(dayNo(tk.planStart)), width: `${((dayNo(tk.planEnd) - dayNo(tk.planStart) + 1) / span) * 100}%` }}
                      >
                        <div className={tk.progress >= 100 ? 'h-full rounded bg-emerald-500' : 'h-full rounded bg-brand-500'} style={{ width: `${Math.min(100, tk.progress)}%` }} />
                      </div>
                      {today >= lo && today <= hi && <div className="absolute inset-y-0 w-px bg-red-500" style={{ left: pos(today) }} title={t('Hôm nay')} />}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-right">
                    {editable && (
                      <>
                        <Button size="xs" variant="ghost" onClick={() => setTaskDlg({ task: tk, phaseId: tk.phaseId })} aria-label={t('Sửa')}>
                          <Pencil size={14} />
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          aria-label={t('Xóa')}
                          onClick={() => confirm(t('Xóa hạng mục {c}?', { c: tk.code })) && call.mutate({ run: () => api.del(`/projects/${p.id}/tasks/${tk.id}`), ok: t('Đã xóa') })}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </>
                    )}
                    {can('project.manage') && p.status === 'active' && !ph.accepted && (
                      <Button size="xs" variant="ghost" onClick={() => setPlanDlg(tk)}>
                        {t('Đổi kế hoạch')}
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          {ph.accepted && (ph.participants || ph.acceptNote) && (
            <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
              {ph.acceptedBy && `${ph.acceptedBy} · `}
              {ph.participants && `${t('Thành phần')}: ${ph.participants}`} {ph.acceptNote}
            </p>
          )}
        </Card>
      ))}
      <Totals d={d} />

      {phaseDlg && (
        <PhaseForm
          phase={phaseDlg === 'new' ? null : phaseDlg}
          busy={call.isPending}
          onClose={() => setPhaseDlg(null)}
          onSave={(v) =>
            call.mutate({
              run: () => (phaseDlg === 'new' ? api.post(`/projects/${p.id}/phases`, v) : api.put(`/projects/${p.id}/phases/${phaseDlg.id}`, v)),
              done: () => setPhaseDlg(null),
            })
          }
        />
      )}
      {delPhase && (
        <FormModal
          title={t('Xóa giai đoạn {n}?', { n: delPhase.name })}
          danger
          saveLabel={t('Xóa')}
          busy={call.isPending}
          onClose={() => setDelPhase(null)}
          onSave={() => call.mutate({ run: () => api.del(`/projects/${p.id}/phases/${delPhase.id}`), ok: t('Đã xóa'), done: () => setDelPhase(null) })}
        >
          <p className="text-sm text-slate-600">{t('Chỉ xóa được giai đoạn chưa có hạng mục và chưa gắn mốc thanh toán.')}</p>
        </FormModal>
      )}
      {taskDlg && (
        <TaskForm
          phases={d.phases}
          task={taskDlg.task}
          initial={taskDlg.task ? taskValue(taskDlg.task) : emptyTask(taskDlg.phaseId, p.startDay)}
          busy={call.isPending}
          onClose={() => setTaskDlg(null)}
          onSave={(v) =>
            call.mutate({
              run: () => (taskDlg.task ? api.put(`/projects/${p.id}/tasks/${taskDlg.task.id}`, v) : api.post(`/projects/${p.id}/tasks`, v)),
              done: () => setTaskDlg(null),
            })
          }
        />
      )}
      {planDlg && <PlanForm task={planDlg} busy={call.isPending} onClose={() => setPlanDlg(null)} onSave={(v) => call.mutate({ run: () => api.put(`/projects/${p.id}/tasks/${planDlg.id}/plan`, v), done: () => setPlanDlg(null) })} />}
      {acceptDlg && (
        <AcceptForm
          phase={acceptDlg}
          busy={call.isPending}
          onClose={() => setAcceptDlg(null)}
          onSave={(v) =>
            call.mutate({
              run: () => api.post(`/projects/${p.id}/phases/${acceptDlg.id}/accept`, v),
              ok: v.passed ? t('Đã nghiệm thu giai đoạn') : t('Đã ghi nghiệm thu không đạt'),
              done: () => setAcceptDlg(null),
            })
          }
        />
      )}
    </div>
  );
}

function Totals({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const m = d.project.money;
  return (
    <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-4">
      <div>
        {t('Giá trị dự toán')}: <b className="tabular-nums">{fmtVnd(m.contractValue)}</b>
      </div>
      <div>
        {t('Giá trị thực hiện')}: <b className="tabular-nums">{fmtVnd(m.doneValue)}</b>
      </div>
      {can('cost.view') && (
        <>
          <div>
            {t('Chi phí dự toán')}: <b className="tabular-nums">{fmtVnd(m.budgetCost)}</b>
          </div>
          <div>
            {t('Lãi dự kiến')}: <b className="tabular-nums">{fmtVnd(m.expectedProfit)}</b>
          </div>
        </>
      )}
    </div>
  );
}

function PhaseForm({ phase, busy, onClose, onSave }: { phase: PhaseDto | null; busy: boolean; onClose: () => void; onSave: (v: { name: string; sort: number }) => void }) {
  const [f, setF] = useState({ name: phase?.name ?? '', sort: phase?.sort ?? 0 });
  return (
    <FormModal title={phase ? t('Sửa giai đoạn') : t('Giai đoạn mới')} busy={busy} disabled={!f.name.trim()} onClose={onClose} onSave={() => onSave(f)}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Tên giai đoạn')} className="sm:col-span-2">
          <Input autoFocus value={f.name} placeholder={t('Móng, phần thân, hoàn thiện…')} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t('Thứ tự')}>
          <Input type="number" min={0} value={f.sort} onChange={(e) => setF({ ...f, sort: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
        </Field>
      </div>
    </FormModal>
  );
}

function TaskForm({ phases, task, initial, busy, onClose, onSave }: { phases: PhaseDto[]; task: TaskDto | null; initial: TaskFormValue; busy: boolean; onClose: () => void; onSave: (v: TaskFormValue) => void }) {
  const [f, setF] = useState(initial);
  return (
    <FormModal title={task ? t('Sửa hạng mục {c}', { c: task.code }) : t('Hạng mục mới')} wide busy={busy} disabled={!f.phaseId} onClose={onClose} onSave={() => onSave(f)}>
      <TaskFields f={f} setF={setF} phases={phases} />
    </FormModal>
  );
}

function PlanForm({ task, busy, onClose, onSave }: { task: TaskDto; busy: boolean; onClose: () => void; onSave: (v: { planStart: string; planEnd: string; crewId: string | null; reason: string }) => void }) {
  const crews = useQuery({ queryKey: ['crews'], queryFn: () => api.get<CrewDto[]>('/crews') });
  const [f, setF] = useState({ planStart: task.planStart, planEnd: task.planEnd, crewId: task.crewId, reason: '' });
  return (
    <FormModal title={t('Đổi kế hoạch {c}', { c: task.code })} busy={busy} disabled={!f.reason.trim()} onClose={onClose} onSave={() => onSave(f)}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Bắt đầu')}>
          <Input type="date" value={f.planStart} onChange={(e) => setF({ ...f, planStart: e.target.value })} />
        </Field>
        <Field label={t('Kết thúc')}>
          <Input type="date" value={f.planEnd} onChange={(e) => setF({ ...f, planEnd: e.target.value })} />
        </Field>
        <Field label={t('Đội thi công')} className="sm:col-span-2">
          <Select value={f.crewId ?? ''} onChange={(e) => setF({ ...f, crewId: e.target.value || null })}>
            <option value="">{t('Chưa phân đội')}</option>
            {(crews.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Lý do')} className="sm:col-span-2">
          <Input autoFocus value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        </Field>
      </div>
    </FormModal>
  );
}

function AcceptForm({
  phase,
  busy,
  onClose,
  onSave,
}: {
  phase: PhaseDto;
  busy: boolean;
  onClose: () => void;
  onSave: (v: { clientKey: string; passed: boolean; participants: string; note: string; reason: string }) => void;
}) {
  const [key] = useState(newKey);
  const [f, setF] = useState({ passed: true, participants: '', note: '', reason: '' });
  const notDone = phase.tasks.filter((x) => x.doneMilli < x.qtyMilli);
  const needReason = !f.passed || notDone.length > 0;
  return (
    <FormModal
      title={t('Nghiệm thu giai đoạn {n}', { n: phase.name })}
      busy={busy}
      danger={!f.passed}
      saveLabel={f.passed ? t('Nghiệm thu đạt') : t('Ghi không đạt')}
      disabled={needReason && !f.reason.trim()}
      onClose={onClose}
      onSave={() => onSave({ clientKey: key, ...f })}
    >
      <div className="space-y-3">
        <div className="space-y-1 text-sm">
          {phase.tasks.map((x) => (
            <div key={x.id} className="flex items-center justify-between gap-3">
              <span>
                {x.code} · {x.name}
              </span>
              <span className="w-40">
                <Progress v={x.progress} />
              </span>
            </div>
          ))}
        </div>
        {notDone.length > 0 && (
          <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-800">
            <XCircle size={16} className="mt-0.5 shrink-0" />
            {t('{n} hạng mục chưa đủ khối lượng dự toán: nghiệm thu đạt cần quyền duyệt phát sinh và lý do.', { n: notDone.length })}
          </p>
        )}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={f.passed} onChange={(v) => setF({ ...f, passed: v })} label={t('Đạt')} />
          <span>{t('Đạt')}</span>
        </label>
        <Field label={t('Thành phần tham gia')}>
          <Input value={f.participants} placeholder={t('Chủ đầu tư, tư vấn giám sát, chỉ huy trưởng…')} onChange={(e) => setF({ ...f, participants: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú / kết luận')}>
          <Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        {needReason && (
          <Field label={f.passed ? t('Lý do nghiệm thu khi chưa đủ khối lượng') : t('Lý do không đạt')}>
            <Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          </Field>
        )}
      </div>
    </FormModal>
  );
}
