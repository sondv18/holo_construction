// SPDX-License-Identifier: GPL-3.0-or-later
// Chi tiết công trình: đầu trang (trạng thái, số liệu chính, thao tác vòng đời) và các thẻ
// dự toán & tiến độ, hiện trường, vật tư, nhân công, thầu phụ & chi phí, thu tiền, phát sinh, lịch sử.
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Ban, CheckCheck, Flag, Pencil, Play, Printer } from 'lucide-react';
import type { ProjectDetailDto } from '@construction/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd } from '../lib/format.ts';
import { newKey } from '../lib/live.ts';
import { useApp } from '../lib/store.ts';
import { Button, Card, Loading, PageHeader, Tabs } from '../components/ui.tsx';
import { L, LateBadge, Pct, ProjectBadge, Progress, ReasonModal, Stat } from '../components/cn.tsx';
import { ProjectForm } from './project/forms.tsx';
import { useCall } from './project/common.ts';
import { EstimateTab } from './project/EstimateTab.tsx';
import { SiteTab } from './project/SiteTab.tsx';
import { MaterialsTab } from './project/MaterialsTab.tsx';
import { LaborTab } from './project/LaborTab.tsx';
import { CostTab } from './project/CostTab.tsx';
import { MoneyTab } from './project/MoneyTab.tsx';
import { ChangesTab } from './project/ChangesTab.tsx';
import { HistoryTab } from './project/HistoryTab.tsx';

type Tab = 'estimate' | 'site' | 'materials' | 'labor' | 'cost' | 'money' | 'changes' | 'history';
const TABS: Tab[] = ['estimate', 'site', 'materials', 'labor', 'cost', 'money', 'changes', 'history'];

export default function ProjectDetail() {
  const { id = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const tab = (TABS.includes(sp.get('tab') as Tab) ? sp.get('tab') : 'estimate') as Tab;
  const can = useApp((s) => s.can);
  const q = useQuery({ queryKey: ['project', id], queryFn: () => api.get<ProjectDetailDto>(`/projects/${id}`) });
  const call = useCall();
  const [dlg, setDlg] = useState<'' | 'edit' | 'complete' | 'settle' | 'cancel'>('');
  if (q.isLoading || !q.data) return <Loading />;
  const d = q.data;
  const p = d.project;
  const m = p.money;
  const showCost = can('cost.view');
  const changesPending = d.changes.filter((c) => c.status === 'pending').length;
  const close = () => setDlg('');
  return (
    <div className="space-y-4">
      <PageHeader
        back={
          <Link to="/projects" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
            <ArrowLeft size={14} /> {t('Công trình')}
          </Link>
        }
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.code} · {p.name} <ProjectBadge s={p.status} /> {p.late && <LateBadge />}
          </span>
        }
        subtitle={`${p.clientName}${p.address ? ` · ${p.address}` : ''} · ${fmtDate(p.startDay)} → ${fmtDate(p.endDay)}`}
        actions={
          <div className="flex flex-wrap gap-2" data-tour="project-actions">
            {can('project.manage') && p.status !== 'settled' && p.status !== 'cancelled' && (
              <Button variant="outline" onClick={() => setDlg('edit')}>
                <Pencil size={16} /> {t('Sửa')}
              </Button>
            )}
            {can('project.manage') && p.status === 'draft' && (
              <Button onClick={() => call.mutate({ run: () => api.post(`/projects/${id}/start`), ok: t('Đã khởi công, dự toán gốc đã chốt') })} loading={call.isPending}>
                <Play size={16} /> {t('Khởi công')}
              </Button>
            )}
            {can('project.manage') && p.status === 'active' && (
              <Button onClick={() => setDlg('complete')}>
                <Flag size={16} /> {t('Hoàn thành, bàn giao')}
              </Button>
            )}
            {can('project.settle') && p.status === 'completed' && (
              <Button onClick={() => setDlg('settle')}>
                <CheckCheck size={16} /> {t('Quyết toán')}
              </Button>
            )}
            {can('project.manage') && (p.status === 'draft' || p.status === 'active') && (
              <Button variant="ghost" onClick={() => setDlg('cancel')}>
                <Ban size={16} /> {t('Hủy')}
              </Button>
            )}
            {can('report.view') && (
              <Button variant="ghost" onClick={() => window.open(`/print/project/${id}`, '_blank')} title={t('In bảng tổng hợp')}>
                <Printer size={16} />
              </Button>
            )}
          </div>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-tour="project-stats">
        <Stat
          label={t('Giá trị hợp đồng')}
          value={fmtVnd(m.contractValue)}
          hint={m.changeValue ? `${t('Phát sinh đã duyệt')}: ${fmtVnd(m.changeValue)}` : p.status === 'draft' ? t('Đang lập dự toán') : undefined}
        />
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">{t('Tiến độ (giá trị thực hiện)')}</div>
          <div className="mt-1 text-xl font-bold tabular-nums">
            <Pct v={p.progress} />
            {p.status === 'active' && (
              <span className="ml-2 text-sm font-normal text-slate-500">
                {t('kế hoạch')} <Pct v={p.planProgress} />
              </span>
            )}
          </div>
          <div className="mt-2">
            <Progress v={p.progress} plan={p.status === 'active' ? p.planProgress : undefined} />
          </div>
        </div>
        <Stat label={t('Đã thu · còn phải thu')} value={fmtVnd(m.received)} hint={`${t('Còn phải thu')}: ${fmtVnd(m.receivable)} · ${t('giữ lại')}: ${fmtVnd(m.retentionReleased ? 0 : m.retentionHeld)}`} />
        {showCost ? (
          <Stat
            label={t('Lãi tạm tính (thực hiện − chi phí)')}
            value={fmtVnd(m.profit)}
            tone={m.profit < 0 ? 'text-red-600' : 'text-emerald-600'}
            hint={`${t('Chi phí thực tế')}: ${fmtVnd(m.actualCost)} · ${t('lãi dự kiến')}: ${fmtVnd(m.expectedProfit)}`}
          />
        ) : (
          <Stat label={t('Giá trị thực hiện')} value={fmtVnd(m.doneValue)} />
        )}
      </div>
      {(p.status === 'settled' || p.status === 'cancelled' || p.status === 'completed') && (
        <Card>
          <div className="grid gap-x-8 text-sm sm:grid-cols-2">
            {p.completedAt && <L a={t('Bàn giao lúc')} b={fmtDateTime(p.completedAt)} />}
            {p.warrantyUntil && <L a={t('Bảo hành đến')} b={fmtDateTime(p.warrantyUntil)} />}
            {p.settledAt && <L a={t('Quyết toán lúc')} b={fmtDateTime(p.settledAt)} />}
            {p.settleNote && <L a={t('Ghi chú quyết toán')} b={p.settleNote} />}
            {p.cancelledAt && <L a={t('Hủy lúc')} b={fmtDateTime(p.cancelledAt)} />}
            {p.cancelReason && <L a={t('Lý do hủy')} b={p.cancelReason} />}
          </div>
        </Card>
      )}
      <div data-tour="project-tabs">
        <Tabs
          value={tab}
          onChange={(v) => setSp({ tab: v }, { replace: true })}
          items={[
            { id: 'estimate', label: t('Dự toán & tiến độ') },
            { id: 'site', label: t('Hiện trường') },
            { id: 'materials', label: t('Vật tư') },
            { id: 'labor', label: t('Nhân công') },
            { id: 'cost', label: t('Thầu phụ & chi phí') },
            { id: 'money', label: t('Thu tiền & mốc') },
            { id: 'changes', label: changesPending ? `${t('Phát sinh')} (${changesPending})` : t('Phát sinh') },
            { id: 'history', label: t('Lịch sử') },
          ]}
        />
      </div>
      {tab === 'estimate' && <EstimateTab d={d} />}
      {tab === 'site' && <SiteTab d={d} />}
      {tab === 'materials' && <MaterialsTab d={d} />}
      {tab === 'labor' && <LaborTab d={d} />}
      {tab === 'cost' && <CostTab d={d} />}
      {tab === 'money' && <MoneyTab d={d} />}
      {tab === 'changes' && <ChangesTab d={d} />}
      {tab === 'history' && <HistoryTab d={d} />}

      {dlg === 'edit' && (
        <ProjectForm
          title={t('Sửa {n}', { n: p.code })}
          initial={{
            name: p.name,
            clientName: p.clientName,
            clientPhone: p.clientPhone,
            address: p.address,
            contractNo: p.contractNo,
            startDay: p.startDay,
            endDay: p.endDay,
            retentionBp: p.retentionBp,
            warrantyMonths: p.warrantyMonths,
            managerName: p.managerName,
            note: p.note,
          }}
          needReason={p.status !== 'draft'}
          busy={call.isPending}
          onClose={close}
          onSave={(v) => call.mutate({ run: () => api.put(`/projects/${id}`, { ...v, reason: v.reason ?? '' }), done: close })}
        />
      )}
      {dlg === 'complete' && (
        <ReasonModal
          title={t('Hoàn thành, bàn giao {c}', { c: p.code })}
          label={t('Ghi chú bàn giao')}
          busy={call.isPending}
          onClose={close}
          onOk={(reason) => call.mutate({ run: () => api.post(`/projects/${id}/complete`, { reason }), ok: t('Đã bàn giao, bắt đầu thời hạn bảo hành'), done: close })}
        >
          <p className="mb-3 text-sm text-slate-600">{t('Mọi giai đoạn phải đã nghiệm thu đạt và không còn phát sinh chờ duyệt. Sau bàn giao bắt đầu tính thời hạn bảo hành.')}</p>
        </ReasonModal>
      )}
      {dlg === 'settle' && (
        <ReasonModal
          title={t('Quyết toán {c}', { c: p.code })}
          label={t('Ghi chú quyết toán')}
          busy={call.isPending}
          onClose={close}
          onOk={(reason) => call.mutate({ run: () => api.post(`/projects/${id}/settle`, { clientKey: newKey(), reason }), ok: t('Đã quyết toán, số liệu đã chốt'), done: close })}
        >
          <div className="mb-3 text-sm">
            <L a={t('Giá trị hợp đồng')} b={fmtVnd(m.contractValue)} />
            <L a={t('Đã thu')} b={fmtVnd(m.received)} />
            <L a={t('Còn phải thu')} b={fmtVnd(m.receivable)} tone={m.receivable ? 'text-amber-700' : undefined} />
            <L a={t('Giữ lại bảo hành')} b={fmtVnd(m.retentionReleased ? 0 : m.retentionHeld)} />
            <L a={t('Còn nợ thầu phụ')} b={fmtVnd(m.subPayable)} />
            <L a={t('Còn nợ nhân công')} b={fmtVnd(m.laborDue)} />
            {showCost && <L a={t('Lãi công trình')} b={fmtVnd(m.profit)} big />}
            <p className="mt-2 text-xs text-slate-500">{t('Sau quyết toán công trình bị khóa: không ghi thêm chi phí, khối lượng, vật tư. Còn công nợ vẫn quyết toán được nhưng phải ghi lý do.')}</p>
          </div>
        </ReasonModal>
      )}
      {dlg === 'cancel' && (
        <ReasonModal
          title={t('Hủy công trình {c}', { c: p.code })}
          danger
          busy={call.isPending}
          onClose={close}
          onOk={(reason) => call.mutate({ run: () => api.post(`/projects/${id}/cancel`, { reason }), ok: t('Đã hủy công trình'), done: close })}
        >
          <p className="mb-3 text-sm text-slate-600">{t('Chỉ hủy được khi chưa thu tiền và vật tư đã xuất đã trả hết về kho.')}</p>
        </ReasonModal>
      )}
    </div>
  );
}
