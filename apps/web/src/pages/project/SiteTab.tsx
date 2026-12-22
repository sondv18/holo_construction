// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Hiện trường: ghi khối lượng thực hiện theo ngày, nhật ký công trường (thời tiết, nhân lực,
// nội dung, vướng mắc) và ảnh hiện trường (ảnh được thu nhỏ trên máy trước khi gửi).
import { useRef, useState } from 'react';
import { Camera, Plus } from 'lucide-react';
import type { ProjectDetailDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtMilli, fmtVnd, toMilli, todayIso } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { toast, useApp } from '../../lib/store.ts';
import { Button, Card, Empty, Field, Input, Textarea } from '../../components/ui.tsx';
import { Table, Td } from '../../components/cn.tsx';
import { FormModal, TaskSelect } from './forms.tsx';
import { useCall } from './common.ts';

/** Thu nhỏ ảnh còn cạnh dài tối đa 1600 px, nén JPEG. */
async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = bad;
      i.src = url;
    });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function SiteTab({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const call = useCall();
  const p = d.project;
  const [dlg, setDlg] = useState<'' | 'progress' | 'diary'>('');
  const fileRef = useRef<HTMLInputElement>(null);
  const canLog = can('site.log');
  const active = p.status === 'active';
  const diaryOpen = p.status === 'active' || p.status === 'completed';
  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    for (const f of Array.from(files)) {
      try {
        const dataUrl = await shrink(f);
        await call.mutateAsync({ run: () => api.post(`/projects/${p.id}/photos`, { clientKey: newKey(), dataUrl, caption: f.name.replace(/\.[^.]+$/, '') }), ok: t('Đã tải ảnh lên') });
      } catch {
        toast(t('Không đọc được ảnh {n}', { n: f.name }), 'error');
      }
    }
    if (fileRef.current) fileRef.current.value = '';
  };
  return (
    <div className="space-y-4">
      {canLog && (
        <div className="flex flex-wrap justify-end gap-2" data-tour="site-actions">
          {active && (
            <Button onClick={() => setDlg('progress')}>
              <Plus size={16} /> {t('Khối lượng thực hiện')}
            </Button>
          )}
          {diaryOpen && (
            <>
              <Button variant="outline" onClick={() => setDlg('diary')}>
                <Plus size={16} /> {t('Nhật ký')}
              </Button>
              <Button variant="outline" onClick={() => fileRef.current?.click()} loading={call.isPending}>
                <Camera size={16} /> {t('Ảnh hiện trường')}
              </Button>
              <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void upload(e.target.files)} />
            </>
          )}
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title={t('Khối lượng thực hiện')} flush tour="site-progress">
          {d.progress.length === 0 ? (
            <div className="p-4">
              <Empty title={t('Chưa ghi khối lượng nào')} />
            </div>
          ) : (
            <Table head={[t('Ngày'), t('Hạng mục'), t('Khối lượng'), t('Giá trị'), t('Người ghi')]} right={[2, 3]}>
              {d.progress.map((r) => (
                <tr key={r.id}>
                  <Td className="whitespace-nowrap">{fmtDate(r.day)}</Td>
                  <Td>
                    {r.taskCode} · {r.taskName}
                    {r.note && <div className="text-xs text-slate-500">{r.note}</div>}
                  </Td>
                  <Td r>
                    {fmtMilli(r.qtyMilli)} <span className="text-slate-400">{r.unit}</span>
                  </Td>
                  <Td r>{fmtVnd(r.value)}</Td>
                  <Td className="text-xs">{r.user}</Td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card title={t('Nhật ký công trường')} tour="site-diary">
          {d.diaries.length === 0 ? (
            <Empty title={t('Chưa có nhật ký')} />
          ) : (
            <ul className="space-y-3">
              {d.diaries.map((x) => (
                <li key={x.id} className="border-b border-slate-100 pb-3 last:border-0">
                  <div className="flex justify-between text-xs text-slate-500">
                    <span>
                      <b className="text-slate-800">{fmtDate(x.day)}</b>
                      {x.weather && ` · ${x.weather}`}
                      {x.headcount > 0 && ` · ${t('{n} người', { n: x.headcount })}`}
                    </span>
                    <span>{x.user}</span>
                  </div>
                  <p className="mt-1 whitespace-pre-line text-sm">{x.content}</p>
                  {x.issues && <p className="mt-1 text-sm text-amber-700">{t('Vướng mắc')}: {x.issues}</p>}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <Card title={t('Ảnh hiện trường')} tour="site-photos">
        {d.photos.length === 0 ? (
          <Empty title={t('Chưa có ảnh')} />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {d.photos.map((ph) => (
              <a key={ph.id} href={ph.url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-slate-200">
                <img src={ph.url} alt={ph.caption} loading="lazy" className="aspect-square w-full object-cover" />
                <div className="truncate px-2 py-1 text-xs text-slate-600">
                  {ph.caption || '—'} · {fmtDateTime(ph.createdAt)}
                </div>
              </a>
            ))}
          </div>
        )}
      </Card>
      {dlg === 'progress' && <ProgressForm d={d} busy={call.isPending} onClose={() => setDlg('')} onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/progress`, v), ok: t('Đã ghi khối lượng'), done: () => setDlg('') })} />}
      {dlg === 'diary' && <DiaryForm busy={call.isPending} onClose={() => setDlg('')} onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/diaries`, v), ok: t('Đã ghi nhật ký'), done: () => setDlg('') })} />}
    </div>
  );
}

function ProgressForm({ d, busy, onClose, onSave }: { d: ProjectDetailDto; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const phases = d.phases.filter((ph) => !ph.accepted);
  const [f, setF] = useState({ taskId: phases[0]?.tasks[0]?.id ?? '', day: todayIso(), qty: '', note: '' });
  const task = d.phases.flatMap((ph) => ph.tasks).find((x) => x.id === f.taskId);
  return (
    <FormModal
      title={t('Ghi khối lượng thực hiện')}
      busy={busy}
      disabled={!f.taskId || toMilli(f.qty) <= 0}
      onClose={onClose}
      onSave={() => onSave({ clientKey: key, taskId: f.taskId, day: f.day, qtyMilli: toMilli(f.qty), note: f.note })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Hạng mục')} className="sm:col-span-2">
          <TaskSelect phases={phases} value={f.taskId} onChange={(v) => setF({ ...f, taskId: v })} empty={t('Chọn hạng mục')} />
        </Field>
        {task && (
          <p className="text-xs text-slate-500 sm:col-span-2">
            {t('Dự toán {a} {u}, đã làm {b} {u}', { a: fmtMilli(task.qtyMilli), b: fmtMilli(task.doneMilli), u: task.unit })}
          </p>
        )}
        <Field label={t('Ngày')}>
          <Input type="date" max={todayIso()} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        </Field>
        <Field label={`${t('Khối lượng')}${task ? ` (${task.unit})` : ''}`}>
          <Input autoFocus inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
      </div>
    </FormModal>
  );
}

function DiaryForm({ busy, onClose, onSave }: { busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const [f, setF] = useState({ day: todayIso(), weather: '', headcount: 0, content: '', issues: '' });
  return (
    <FormModal title={t('Nhật ký công trường')} busy={busy} disabled={!f.content.trim()} onClose={onClose} onSave={() => onSave({ clientKey: key, ...f })} wide>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t('Ngày')}>
          <Input type="date" max={todayIso()} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} />
        </Field>
        <Field label={t('Thời tiết')}>
          <Input value={f.weather} placeholder={t('Nắng, mưa…')} onChange={(e) => setF({ ...f, weather: e.target.value })} />
        </Field>
        <Field label={t('Nhân lực (người)')}>
          <Input type="number" min={0} value={f.headcount || ''} onChange={(e) => setF({ ...f, headcount: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
        </Field>
        <Field label={t('Nội dung thi công')} className="sm:col-span-3">
          <Textarea autoFocus rows={4} value={f.content} onChange={(e) => setF({ ...f, content: e.target.value })} />
        </Field>
        <Field label={t('Vướng mắc, kiến nghị')} className="sm:col-span-3">
          <Textarea rows={2} value={f.issues} onChange={(e) => setF({ ...f, issues: e.target.value })} />
        </Field>
      </div>
    </FormModal>
  );
}
