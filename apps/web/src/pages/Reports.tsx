// SPDX-License-Identifier: GPL-3.0-or-later
// Báo cáo theo kỳ: dự toán so thực tế, tiến độ, lãi từng công trình; công nợ chủ đầu tư / thầu phụ / nhân công;
// dòng tiền theo ngày; vật tư đã xuất và hao hụt. Xuất Excel.
import { useState } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { PROJECT_STATUS_LABELS, type ConstructionReportDto } from '@construction/shared';
import { api, download, errMsg } from '../lib/api.ts';
import { t, tc } from '../lib/i18n.ts';
import { fmtDate, fmtMilli, fmtNum, fmtVnd, todayIso } from '../lib/format.ts';
import { toast } from '../lib/store.ts';
import { Button, Card, Empty, Field, Input, Loading, PageHeader } from '../components/ui.tsx';
import { LateBadge, Pct, Stat, Table, Td } from '../components/cn.tsx';

const monthStart = () => `${todayIso().slice(0, 8)}01`;

export default function Reports() {
  const [f, setF] = useState({ from: monthStart(), to: todayIso() });
  const qs = new URLSearchParams(f).toString();
  const q = useQuery({ queryKey: ['reports', qs], queryFn: () => api.get<ConstructionReportDto>(`/reports?${qs}`) });
  const r = q.data;
  return (
    <div className="space-y-4">
      <PageHeader
        title={t('Báo cáo')}
        actions={
          <Button size="sm" variant="outline" onClick={() => download(`/reports/export?${qs}`, `bao-cao-cong-trinh_${f.from}_${f.to}.xlsx`).catch((e) => toast(errMsg(e), 'error'))} data-tour="reports-export">
            <Download size={16} /> {t('Xuất Excel')}
          </Button>
        }
      />
      <Card>
        <div className="grid max-w-md grid-cols-2 gap-2">
          <Field label={t('Từ ngày')}>
            <Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
          </Field>
          <Field label={t('Đến ngày')}>
            <Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
          </Field>
        </div>
      </Card>
      {!r ? (
        <Loading />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-tour="reports-stats">
            <Stat label={t('Thu trong kỳ')} value={fmtVnd(r.totals.cashIn)} hint={`${t('Chi trong kỳ')} ${fmtVnd(r.totals.cashOut)}`} />
            <Stat
              label={t('Dòng tiền ròng trong kỳ')}
              value={fmtVnd(r.totals.cashIn - r.totals.cashOut)}
              tone={r.totals.cashIn - r.totals.cashOut < 0 ? 'text-red-600' : 'text-emerald-600'}
            />
            <Stat label={t('Lãi các công trình (lũy kế)')} value={fmtVnd(r.totals.profit)} tone={r.totals.profit < 0 ? 'text-red-600' : 'text-emerald-600'} hint={`${t('Thực hiện')} ${fmtVnd(r.totals.doneValue)} · ${t('chi phí')} ${fmtVnd(r.totals.actualCost)}`} />
            <Stat
              label={t('Còn phải thu · phải trả')}
              value={fmtVnd(r.totals.receivable)}
              tone={r.totals.receivable ? 'text-amber-600' : undefined}
              hint={`${t('Giữ lại')} ${fmtVnd(r.totals.retentionHeld)} · ${t('trả')} ${fmtVnd(r.totals.subPayable + r.totals.laborDue)}`}
            />
          </div>
          <Card title={t('Dự toán so thực tế theo công trình')} flush tour="reports-projects">
            {!r.projects.length ? (
              <Empty title={t('Chưa có công trình')} />
            ) : (
              <Table
                head={[tc('Công trình', 'one'), t('Trạng thái'), t('Hợp đồng'), t('Chi phí dự toán'), t('Thực hiện'), t('Chi phí thực tế'), t('Lãi'), t('Tiến độ'), t('Thu kỳ'), t('Chi kỳ')]}
                right={[2, 3, 4, 5, 6, 8, 9]}
              >
                {r.projects.map((p) => (
                  <tr key={p.id}>
                    <Td>
                      <Link to={`/projects/${p.id}`} className="font-medium text-brand-700 hover:underline">
                        {p.code}
                      </Link>{' '}
                      · {p.name}
                    </Td>
                    <Td className="text-xs">{t(PROJECT_STATUS_LABELS[p.status])}</Td>
                    <Td r>{fmtVnd(p.contractValue)}</Td>
                    <Td r>{fmtVnd(p.budgetCost)}</Td>
                    <Td r>{fmtVnd(p.doneValue)}</Td>
                    <Td r>{fmtVnd(p.actualCost)}</Td>
                    <Td r className={p.profit < 0 ? 'text-red-600' : 'text-emerald-700'}>
                      {fmtVnd(p.profit)}
                    </Td>
                    <Td className="whitespace-nowrap text-xs">
                      <Pct v={p.progress} /> / <Pct v={p.planProgress} /> {p.late && <LateBadge />}
                    </Td>
                    <Td r>{fmtVnd(p.cashIn)}</Td>
                    <Td r>{fmtVnd(p.cashOut)}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Card title={t('Công nợ')} flush tour="reports-debts">
              {!r.debts.length ? (
                <Empty title={t('Không có công nợ')} />
              ) : (
                <Table head={[t('Loại'), tc('Công trình', 'one'), t('Đối tượng'), t('Số tiền')]} right={[3]}>
                  {r.debts.map((x, i) => (
                    <tr key={i}>
                      <Td className="text-xs">{x.kind === 'client' ? t('Phải thu chủ đầu tư') : x.kind === 'sub' ? t('Phải trả thầu phụ') : t('Nợ công nhân')}</Td>
                      <Td>{x.projectCode}</Td>
                      <Td>{x.name}</Td>
                      <Td r className={x.kind === 'client' ? 'text-emerald-700' : 'text-amber-700'}>
                        {fmtVnd(x.amount)}
                      </Td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
            <Card title={t('Dòng tiền theo ngày')} flush tour="reports-cash">
              {!r.cashflow.length ? (
                <Empty title={t('Không có thu chi trong kỳ')} />
              ) : (
                <Table head={[t('Ngày'), t('Thu'), t('Chi'), t('Ròng')]} right={[1, 2, 3]}>
                  {r.cashflow.map((c) => (
                    <tr key={c.day}>
                      <Td>{fmtDate(c.day)}</Td>
                      <Td r>{fmtVnd(c.cashIn)}</Td>
                      <Td r>{fmtVnd(c.cashOut)}</Td>
                      <Td r className={c.cashIn - c.cashOut < 0 ? 'text-red-600' : 'text-emerald-700'}>
                        {fmtVnd(c.cashIn - c.cashOut)}
                      </Td>
                    </tr>
                  ))}
                </Table>
              )}
            </Card>
          </div>
          <Card title={t('Vật tư xuất cho công trình và hao hụt trong kho')} flush>
            {!r.materials.length ? (
              <Empty title={t('Không xuất vật tư trong kỳ')} />
            ) : (
              <Table head={[t('Vật tư'), t('Đã xuất ròng'), t('Giá trị'), t('Hao hụt / hủy trong kho'), t('Giá trị hao hụt')]} right={[1, 2, 3, 4]}>
                {r.materials.map((m) => (
                  <tr key={m.itemCode}>
                    <Td>
                      {m.itemCode} · {m.itemName}
                    </Td>
                    <Td r>
                      {fmtMilli(m.issuedMilli)} <span className="text-slate-400">{m.unit}</span>
                    </Td>
                    <Td r>{fmtVnd(m.issuedValue)}</Td>
                    <Td r>{fmtMilli(m.scrapMilli)}</Td>
                    <Td r>{fmtVnd(m.scrapValue)}</Td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
          <p className="text-xs text-slate-500">{t('Lãi công trình = giá trị thực hiện − chi phí thực tế (vật tư theo giá lô, nhân công theo chấm công, thầu phụ theo nghiệm thu, chi phí khác). Số liệu {n} công trình.', { n: fmtNum(r.projects.length) })}</p>
        </>
      )}
    </div>
  );
}
