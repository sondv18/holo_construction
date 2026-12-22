// SPDX-License-Identifier: GPL-3.0-or-later
// Chấm công một ngày cho nhiều công nhân tại một công trình: mỗi người 0 / 0,5 / 1 / 1,5 công.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { PhaseDto, WorkerDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtNum, todayIso } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { cx, Field, Input, Select } from '../../components/ui.tsx';
import { FormModal, TaskSelect } from './forms.tsx';

const UNITS = [0, 500, 1000, 1500];

export function AttendanceForm({ title, phases, busy, onClose, onSave }: { title: string; phases: PhaseDto[]; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const workers = useQuery({ queryKey: ['workers'], queryFn: () => api.get<WorkerDto[]>('/workers') });
  const [key] = useState(newKey);
  const [day, setDay] = useState(todayIso());
  const [taskId, setTaskId] = useState('');
  const [note, setNote] = useState('');
  const [crew, setCrew] = useState('');
  const [u, setU] = useState<Record<string, number>>({});
  const list = (workers.data ?? []).filter((w) => w.active);
  const crews = [...new Map(list.filter((w) => w.crewId).map((w) => [w.crewId!, w.crewName])).entries()];
  const shown = list.filter((w) => !crew || w.crewId === crew);
  const entries = Object.entries(u)
    .filter(([, v]) => v > 0)
    .map(([workerId, unitsMilli]) => ({ workerId, unitsMilli }));
  const total = entries.reduce((s, e) => s + e.unitsMilli, 0);
  return (
    <FormModal
      title={title}
      wide
      busy={busy}
      disabled={!entries.length}
      saveLabel={t('Lưu chấm công ({n} công)', { n: fmtNum(total / 1000) })}
      onClose={onClose}
      onSave={() => onSave({ clientKey: key, day, taskId: taskId || null, note, entries })}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Ngày')}>
          <Input type="date" max={todayIso()} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        <Field label={t('Hạng mục')}>
          <TaskSelect phases={phases.filter((p) => !p.accepted)} value={taskId} onChange={setTaskId} />
        </Field>
        <Field label={t('Đội')}>
          <Select value={crew} onChange={(e) => setCrew(e.target.value)}>
            <option value="">{t('Mọi đội')}</option>
            {crews.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="mt-3 flex justify-end gap-2 text-xs">
        <button type="button" className="text-brand-700 hover:underline" onClick={() => setU({ ...u, ...Object.fromEntries(shown.map((w) => [w.id, 1000])) })}>
          {t('Cả đội 1 công')}
        </button>
        <button type="button" className="text-slate-500 hover:underline" onClick={() => setU({})}>
          {t('Bỏ chọn')}
        </button>
      </div>
      <div className="mt-2 max-h-80 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {shown.length === 0 && <p className="p-3 text-sm text-slate-500">{t('Chưa có công nhân đang làm')}</p>}
        {shown.map((w) => (
          <div key={w.id} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
            <span className="min-w-0 truncate">
              {w.name} <span className="text-xs text-slate-500">· {w.crewName || t('Chưa phân đội')} {w.skill && `· ${w.skill}`}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              {UNITS.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setU({ ...u, [w.id]: v })}
                  className={cx('h-7 w-10 rounded border text-xs tabular-nums', (u[w.id] ?? 0) === v ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 hover:bg-slate-50')}
                >
                  {fmtNum(v / 1000)}
                </button>
              ))}
            </span>
          </div>
        ))}
      </div>
      <Field label={t('Ghi chú')} className="mt-3">
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
    </FormModal>
  );
}
