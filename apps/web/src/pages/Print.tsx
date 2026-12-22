// SPDX-License-Identifier: GPL-3.0-or-later
// Trang in A4 không có khung menu: bảng tổng hợp công trình (dự toán, thực hiện, chi phí, mốc thanh toán, công nợ),
// dùng làm hồ sơ đề nghị thanh toán / quyết toán nội bộ.
import { useEffect, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { MILESTONE_STATUS_LABELS, PROJECT_STATUS_LABELS, type ProjectDetailDto, type ShopDto } from '@construction/shared';
import { api } from '../lib/api.ts';
import { t, tc } from '../lib/i18n.ts';
import { autoPrint } from '../lib/print.ts';
import { fmtDate, fmtDateTime, fmtMilli, fmtNum, fmtVnd } from '../lib/format.ts';
import { useApp } from '../lib/store.ts';
import { Loading } from '../components/ui.tsx';

function Sheet({ shop, title, code, children }: { shop?: ShopDto; title: string; code: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl bg-white p-6 text-sm text-black">
      <div className="flex justify-between border-b border-black pb-2">
        <div>
          <div className="text-base font-bold">{shop?.name}</div>
          {shop?.address && <div>{shop.address}</div>}
          {shop?.phone && <div>{shop.phone}</div>}
        </div>
        <div className="text-right">
          <div className="text-lg font-bold uppercase">{title}</div>
          <div>{code}</div>
        </div>
      </div>
      {children}
    </div>
  );
}

const th = 'border border-black px-2 py-1 text-left font-semibold';
const td = 'border border-black px-2 py-1';

export function PrintProject() {
  const { id = '' } = useParams();
  const can = useApp((s) => s.can);
  const shop = useQuery({ queryKey: ['shop'], queryFn: () => api.get<ShopDto>('/shop') });
  const q = useQuery({ queryKey: ['project', id], queryFn: () => api.get<ProjectDetailDto>(`/projects/${id}`) });
  useEffect(() => {
    if (q.data && shop.data) autoPrint();
  }, [q.data, shop.data]);
  const d = q.data;
  if (!d) return <Loading />;
  const p = d.project;
  const m = p.money;
  const showCost = can('cost.view');
  return (
    <Sheet shop={shop.data} title={p.status === 'settled' ? t('Bảng quyết toán công trình') : t('Bảng tổng hợp công trình')} code={p.code}>
      <div className="my-3 grid grid-cols-2 gap-1">
        <div>
          {tc('Công trình', 'one')}: <b>{p.name}</b>
        </div>
        <div className="text-right">
          {t('Trạng thái')}: {t(PROJECT_STATUS_LABELS[p.status])}
        </div>
        <div>
          {t('Chủ đầu tư')}: <b>{p.clientName}</b> {p.clientPhone}
        </div>
        <div className="text-right">
          {t('Số hợp đồng')}: {p.contractNo || '—'}
        </div>
        {p.address && (
          <div className="col-span-2">
            {t('Địa chỉ công trình')}: {p.address}
          </div>
        )}
        <div className="col-span-2">
          {t('Thời gian')}: {fmtDate(p.startDay)} → {fmtDate(p.endDay)} · {t('In lúc')} {fmtDateTime(Date.now())}
        </div>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={th}>{t('Hạng mục')}</th>
            <th className={th}>{t('ĐVT')}</th>
            <th className={`${th} text-right`}>{t('KL dự toán')}</th>
            <th className={`${th} text-right`}>{t('KL thực hiện')}</th>
            <th className={`${th} text-right`}>{t('Đơn giá')}</th>
            <th className={`${th} text-right`}>{t('Giá trị dự toán')}</th>
            <th className={`${th} text-right`}>{t('Giá trị thực hiện')}</th>
          </tr>
        </thead>
        <tbody>
          {d.phases.map((ph) => [
            <tr key={ph.id}>
              <td className={`${td} font-semibold`} colSpan={7}>
                {ph.name} {ph.accepted ? `· ${t('Đã nghiệm thu')} ${fmtDateTime(ph.acceptedAt)}` : ''}
              </td>
            </tr>,
            ...ph.tasks.map((x) => (
              <tr key={x.id}>
                <td className={td}>
                  {x.code} · {x.name}
                </td>
                <td className={td}>{x.unit}</td>
                <td className={`${td} text-right`}>{fmtMilli(x.qtyMilli)}</td>
                <td className={`${td} text-right`}>{fmtMilli(x.doneMilli)}</td>
                <td className={`${td} text-right`}>{fmtNum(x.unitPrice)}</td>
                <td className={`${td} text-right`}>{fmtNum(x.value)}</td>
                <td className={`${td} text-right`}>{fmtNum(x.doneValue)}</td>
              </tr>
            )),
          ])}
          <tr>
            <td className={`${td} font-semibold`} colSpan={5}>
              {t('Cộng')}
            </td>
            <td className={`${td} text-right font-semibold`}>{fmtNum(m.contractValue)}</td>
            <td className={`${td} text-right font-semibold`}>{fmtNum(m.doneValue)}</td>
          </tr>
        </tbody>
      </table>
      <div className="mt-4 grid grid-cols-2 gap-6">
        <table className="w-full border-collapse">
          <tbody>
            <tr>
              <th className={th} colSpan={3}>
                {t('Mốc thanh toán')}
              </th>
            </tr>
            {d.milestones.map((x) => (
              <tr key={x.id}>
                <td className={td}>{x.name}</td>
                <td className={td}>{t(MILESTONE_STATUS_LABELS[x.status])}</td>
                <td className={`${td} text-right`}>{fmtNum(x.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="w-full border-collapse">
          <tbody>
            {(
              [
                [t('Giá trị hợp đồng (sau phát sinh)'), m.contractValue],
                [t('Phát sinh đã duyệt'), m.changeValue],
                [t('Đã đề nghị thanh toán'), m.billed],
                [t('Giữ lại bảo hành'), m.retentionReleased ? 0 : m.retentionHeld],
                [t('Đã thu'), m.received],
                [t('Còn phải thu'), m.receivable],
                ...(showCost
                  ? ([
                      [t('Chi phí thực tế'), m.actualCost],
                      [t('Lãi công trình'), m.profit],
                    ] as [string, number][])
                  : []),
              ] as [string, number][]
            ).map(([a, b]) => (
              <tr key={a}>
                <td className={td}>{a}</td>
                <td className={`${td} text-right`}>{fmtVnd(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {p.settleNote && (
        <p className="mt-3">
          {t('Ghi chú quyết toán')}: {p.settleNote}
        </p>
      )}
      <div className="mt-10 grid grid-cols-3 text-center">
        <div>
          <b>{t('Chủ đầu tư')}</b>
          <div className="text-xs">{t('(ký, ghi rõ họ tên)')}</div>
        </div>
        <div>
          <b>{t('Kế toán')}</b>
          <div className="text-xs">{t('(ký, ghi rõ họ tên)')}</div>
        </div>
        <div>
          <b>{t('Chủ thầu')}</b>
          <div className="text-xs">{t('(ký, ghi rõ họ tên)')}</div>
        </div>
      </div>
      <p className="mt-6 text-[10px] text-slate-600">{t('Bảng do phần mềm tổng hợp từ số liệu đã ghi; không thay cho hồ sơ nghiệm thu, thanh quyết toán theo quy định.')}</p>
    </Sheet>
  );
}
