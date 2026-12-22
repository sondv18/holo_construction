// SPDX-License-Identifier: GPL-3.0-or-later
// Chấm công: chọn công trình đang thi công để chấm công cả đội trong ngày; bảng chấm công theo kỳ
// (lọc công trình, từ ngày, đến ngày) với tổng công và thành tiền theo người.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck } from 'lucide-react';
import type { AttendanceRowDto, ProjectDetailDto, ProjectRowDto } from '@construction/shared';
import { api } from '../lib/api.ts';
import { t, tc } from '../lib/i18n.ts';
import { fmtDate, fmtMilli, fmtVnd, todayIso } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Button, Card, Empty, Field, Input, Loading, PageHeader, Select } from '../components/ui.tsx';
import { Table, Td } from '../components/cn.tsx';
import { AttendanceForm } from './project/AttendanceForm.tsx';
import { useCall } from './project/common.ts';

const weekAgo = () => {
  const d = new Date();
  d.setDate(d.getDate() - 6);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function Attendance() {
  const can = useApp((s) => s.can);
  const call = useCall();
  const projects = useQuery({ queryKey: ['projects', 'status=active'], queryFn: () => api.get<ProjectRowDto[]>('/projects?status=active') });
  const [f, setF] = useState({ projectId: '', from: weekAgo(), to: todayIso() });
  const [entry, setEntry] = useState('');
  const qs = new URLSearchParams({ ...(f.projectId ? { projectId: f.projectId } : {}), from: f.from, to: f.to }).toString();
  const rows = useQuery({ queryKey: ['attendance', qs], queryFn: () => api.get<AttendanceRowDto[]>(`/attendance?${qs}`) });
  const detail = useQuery({ queryKey: ['project', entry], queryFn: () => api.get<ProjectDetailDto>(`/projects/${entry}`), enabled: !!entry });
  const showCost = can('cost.view');
  // tổng theo người
  const sum = new Map<string, { name: string; crew: string; units: number; amount: number }>();
  for (const r of rows.data ?? []) {
    const x = sum.get(r.workerId) ?? { name: r.workerName, crew: r.crewName, units: 0, amount: 0 };
    x.units += r.unitsMilli;
    x.amount += r.amount;
    sum.set(r.workerId, x);
  }
  return (
    <div className="space-y-4">
      <PageHeader title={t('Chấm công')} subtitle={t('Mỗi người tối đa 1,5 công một ngày cộng mọi công trình; đơn giá công chốt lúc chấm')} />
      {can('labor.attend') && (
        <Card title={t('Chấm công hôm nay')} tour="attendance-entry">
          {!projects.data?.length ? (
            <Empty title={t('Không có công trình đang thi công')} />
          ) : (
            <div className="flex flex-wrap gap-2">
              {projects.data.map((p) => (
                <Button key={p.id} variant="outline" onClick={() => setEntry(p.id)}>
                  <CalendarCheck size={16} /> {p.code} · {p.name}
                </Button>
              ))}
            </div>
          )}
        </Card>
      )}
      <div className="flex flex-wrap items-end gap-2" data-tour="attendance-filter">
        <Field label={tc('Công trình', 'one')}>
          <Select className="w-64" value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })}>
            <option value="">{t('Mọi công trình')}</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.code} · {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Từ ngày')}>
          <Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
        </Field>
        <Field label={t('Đến ngày')}>
          <Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
        </Field>
      </div>
      {rows.isLoading ? (
        <Loading />
      ) : !rows.data?.length ? (
        <Empty title={t('Không có chấm công trong kỳ')} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-3">
          <Card title={t('Tổng theo người')} flush>
            <Table head={[t('Công nhân'), t('Công'), ...(showCost ? [t('Thành tiền')] : [])]} right={showCost ? [1, 2] : [1]}>
              {[...sum.entries()].map(([id, x]) => (
                <tr key={id}>
                  <Td>
                    {x.name}
                    <div className="text-xs text-slate-500">{x.crew}</div>
                  </Td>
                  <Td r>{fmtMilli(x.units)}</Td>
                  {showCost && <Td r>{fmtVnd(x.amount)}</Td>}
                </tr>
              ))}
            </Table>
          </Card>
          <Card title={t('Chi tiết')} flush className="lg:col-span-2" tour="attendance-list">
            <Table head={[t('Ngày'), tc('Công trình', 'one'), t('Công nhân'), t('Hạng mục'), t('Công'), ...(showCost ? [t('Thành tiền')] : []), t('Người chấm')]} right={showCost ? [4, 5] : [4]}>
              {rows.data.map((a) => (
                <tr key={a.id}>
                  <Td className="whitespace-nowrap">{fmtDate(a.day)}</Td>
                  <Td>
                    <Link to={`/projects/${a.projectId}?tab=labor`} className="text-brand-700 hover:underline">
                      {a.projectCode}
                    </Link>
                  </Td>
                  <Td>{a.workerName}</Td>
                  <Td className="text-xs">{a.taskName || t('Chung')}</Td>
                  <Td r>{fmtMilli(a.unitsMilli)}</Td>
                  {showCost && <Td r>{fmtVnd(a.amount)}</Td>}
                  <Td className="text-xs">{a.user}</Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}
      {entry && detail.data && (
        <AttendanceForm
          title={t('Chấm công · {c}', { c: detail.data.project.code })}
          phases={detail.data.phases}
          busy={call.isPending}
          onClose={() => setEntry('')}
          onSave={(v) => call.mutate({ run: () => api.post(`/projects/${entry}/attendance`, v), ok: t('Đã chấm công'), done: () => setEntry('') })}
        />
      )}
    </div>
  );
}
