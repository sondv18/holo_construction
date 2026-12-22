// SPDX-License-Identifier: GPL-3.0-or-later
// Tổng quan: công trình đang thi công / trễ, còn phải thu, giữ lại bảo hành, phải trả, dòng tiền tháng;
// mốc thanh toán đủ điều kiện đề nghị, tiến độ từng công trình so kế hoạch, vật tư dưới mức tối thiểu.
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ROLE_LABELS, type ConstructionTodayDto, type ShopDto } from '@construction/shared';
import { api } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtDate, fmtMilli, fmtNum, fmtVnd } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Badge, Card, Empty, Loading, PageHeader } from '../components/ui.tsx';
import { LateBadge, Pct, Progress, Stat } from '../components/cn.tsx';
import { OnboardingChecklist } from '../onboarding/index.ts';

export default function Dashboard() {
  const me = useApp((s) => s.me)!;
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const q = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<ConstructionTodayDto>('/dashboard'), refetchInterval: 30_000 });
  const d = q.data;
  return (
    <div className="space-y-4">
      <PageHeader title={shop.data?.name ?? 'HOLO Construction'} subtitle={`${me.fullName} · ${t(ROLE_LABELS[me.role])}`} />
      <OnboardingChecklist />
      {!d ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-tour="dash-stats">
            <Stat
              label={t('Đang thi công · trễ tiến độ')}
              value={`${fmtNum(d.activeProjects)} · ${fmtNum(d.lateProjects)}`}
              tone={d.lateProjects ? 'text-red-600' : undefined}
              hint={d.lateTasks ? t('{n} hạng mục quá hạn', { n: d.lateTasks }) : undefined}
            />
            <Stat label={t('Còn phải thu chủ đầu tư')} value={fmtVnd(d.receivable)} hint={`${t('Giữ lại bảo hành')}: ${fmtVnd(d.retentionHeld)}`} />
            <Stat label={t('Còn phải trả thầu phụ, nhân công')} value={fmtVnd(d.payable)} tone={d.payable ? 'text-amber-600' : undefined} />
            <Stat
              label={t('Thu · chi tháng này')}
              value={`${fmtVnd(d.cashInMonth)}`}
              hint={
                <>
                  {t('Chi')}: {fmtVnd(d.cashOutMonth)}
                  {d.pendingChanges > 0 && (
                    <>
                      {' · '}
                      <span className="text-amber-700">{t('{n} phát sinh chờ duyệt', { n: d.pendingChanges })}</span>
                    </>
                  )}
                </>
              }
            />
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-2" data-tour="dash-lists">
            <Card
              title={t('Tiến độ công trình đang thi công')}
              actions={
                <Link to="/projects" className="text-sm text-brand-700 hover:underline">
                  {t('Xem tất cả')}
                </Link>
              }
            >
              {d.projects.length === 0 ? (
                <Empty title={t('Không có công trình nào đang thi công')} />
              ) : (
                <ul className="space-y-2 text-sm">
                  {d.projects.map((p) => (
                    <li key={p.id}>
                      <Link to={`/projects/${p.id}`} className="block rounded px-1 py-1 hover:bg-slate-50">
                        <div className="flex items-center justify-between gap-3">
                          <span className="min-w-0 truncate">
                            {p.code} · {p.name} {p.late && <LateBadge />}
                          </span>
                          <span className="shrink-0 text-xs text-slate-500">
                            <Pct v={p.progress} /> / {t('kế hoạch')} <Pct v={p.planProgress} /> · {fmtDate(p.endDay)}
                          </span>
                        </div>
                        <div className="mt-1">
                          <Progress v={p.progress} plan={p.planProgress} />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="space-y-4">
              <Card title={t('Mốc đủ điều kiện đề nghị thanh toán')}>
                {d.readyMilestones.length === 0 ? (
                  <Empty title={t('Không có mốc nào chờ đề nghị')} />
                ) : (
                  <ul className="space-y-1 text-sm">
                    {d.readyMilestones.map((m) => (
                      <li key={`${m.projectId}-${m.name}`}>
                        <Link to={`/projects/${m.projectId}?tab=money`} className="flex justify-between gap-3 rounded px-1 py-1 hover:bg-slate-50">
                          <span className="min-w-0 truncate">
                            {m.projectCode} · {m.name} {m.overdue && <Badge color="red">{t('Quá hạn')}</Badge>}
                          </span>
                          <b className="shrink-0 tabular-nums">{fmtVnd(m.amount)}</b>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
              <Card
                title={t('Vật tư dưới mức tối thiểu')}
                actions={
                  <Link to="/items" className="text-sm text-brand-700 hover:underline">
                    {t('Vật tư & kho')}
                  </Link>
                }
              >
                {d.lowItems.length === 0 ? (
                  <Empty title={t('Tồn kho đủ')} />
                ) : (
                  <ul className="space-y-1 text-sm">
                    {d.lowItems.map((i) => (
                      <li key={i.id} className="flex justify-between gap-3 px-1">
                        <span>
                          {i.code} · {i.name}
                        </span>
                        <span className="tabular-nums text-red-600">
                          {fmtMilli(i.stockMilli)} / {fmtMilli(i.minMilli)} {i.unit}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
