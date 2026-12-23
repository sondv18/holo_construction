// SPDX-License-Identifier: GPL-3.0-or-later
// Danh sách công trình: lọc theo trạng thái / trễ / tìm kiếm; tạo công trình mới (mở ở trạng thái lập dự toán).
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { PROJECT_STATUSES, PROJECT_STATUS_LABELS, type ProjectDto, type ProjectRowDto } from '@construction/shared';
import { api, errMsg } from '../lib/api.ts';
import { t, tc } from '../lib/i18n.ts';
import { fmtDate, fmtVnd, todayIso } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Loading, PageHeader, Select, Input, Switch } from '../components/ui.tsx';
import { LateBadge, Pct, ProjectBadge, Progress, Table, Td } from '../components/cn.tsx';
import { ProjectForm, type ProjectFormValue } from './project/forms.tsx';

export default function Projects() {
  const can = useApp((s) => s.can);
  const nav = useNavigate();
  const [status, setStatus] = useState('open');
  const [q, setQ] = useState('');
  const [late, setLate] = useState(false);
  const [creating, setCreating] = useState(false);
  const qs = new URLSearchParams({ status, ...(q.trim() ? { q: q.trim() } : {}), ...(late ? { late: 'true' } : {}) }).toString();
  const list = useQuery({ queryKey: ['projects', qs], queryFn: () => api.get<ProjectRowDto[]>(`/projects?${qs}`) });
  const [key] = useState(newKey);
  const create = useMutation({
    mutationFn: (v: ProjectFormValue) => api.post<ProjectDto>('/projects', { ...v, clientKey: key }),
    onSuccess: (p) => {
      toast(t('Đã tạo công trình {c}', { c: p.code }));
      void nav(`/projects/${p.id}`);
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Công trình')}
        subtitle={t('Lập dự toán, khởi công, theo dõi tiến độ, chi phí và thu tiền theo từng công trình')}
        actions={
          can('project.manage') && (
            <Button onClick={() => setCreating(true)} data-tour="projects-new">
              <Plus size={16} /> {t('Công trình mới')}
            </Button>
          )
        }
      />
      <div className="flex flex-wrap items-center gap-2" data-tour="projects-filter">
        <div className="relative w-full max-w-xs">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input className="pl-9" placeholder={t('Mã, tên, chủ đầu tư, địa chỉ')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <Select className="w-52" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">{t('Đang mở (lập dự toán, thi công, bảo hành)')}</option>
          <option value="all">{t('Tất cả')}</option>
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(PROJECT_STATUS_LABELS[s])}
            </option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={late} onChange={setLate} label={t('Chỉ công trình trễ tiến độ')} />
          <span>{t('Chỉ công trình trễ tiến độ')}</span>
        </label>
      </div>
      {list.isLoading ? (
        <Loading />
      ) : !list.data?.length ? (
        <Empty title={t('Chưa có công trình nào')}>{can('project.manage') ? t('Bấm Công trình mới để lập dự toán, hoặc nạp dữ liệu mẫu ở Cài đặt.') : undefined}</Empty>
      ) : (
        <Card flush tour="projects-list">
          <Table head={[t('Mã'), tc('Công trình', 'one'), t('Trạng thái'), t('Thời gian'), t('Giá trị hợp đồng'), t('Tiến độ'), t('Còn phải thu')]} right={[4, 6]}>
            {list.data.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <Td className="font-medium">
                  <Link to={`/projects/${p.id}`} className="text-brand-700 hover:underline">
                    {p.code}
                  </Link>
                </Td>
                <Td>
                  <Link to={`/projects/${p.id}`} className="hover:underline">
                    {p.name}
                  </Link>
                  <div className="text-xs text-slate-500">{p.clientName}</div>
                </Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    <ProjectBadge s={p.status} />
                    {p.late && <LateBadge />}
                    {p.pendingChanges > 0 && <Badge color="amber">{t('{n} phát sinh chờ duyệt', { n: p.pendingChanges })}</Badge>}
                  </div>
                </Td>
                <Td className="whitespace-nowrap text-xs text-slate-600">
                  {fmtDate(p.startDay)} → {fmtDate(p.endDay)}
                </Td>
                <Td r>{fmtVnd(p.contractValue)}</Td>
                <Td className="w-40">
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <Pct v={p.progress} />
                    {p.status === 'active' && (
                      <span>
                        {t('KH')} <Pct v={p.planProgress} />
                      </span>
                    )}
                  </div>
                  <Progress v={p.progress} plan={p.status === 'active' ? p.planProgress : undefined} />
                </Td>
                <Td r>{fmtVnd(p.receivable)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
      {creating && (
        <ProjectForm
          title={t('Công trình mới')}
          initial={{ name: '', clientName: '', clientPhone: '', address: '', contractNo: '', startDay: todayIso(), endDay: todayIso(), retentionBp: 500, warrantyMonths: 12, managerName: '', note: '' }}
          busy={create.isPending}
          onClose={() => setCreating(false)}
          onSave={(v) => create.mutate(v)}
        />
      )}
    </div>
  );
}
