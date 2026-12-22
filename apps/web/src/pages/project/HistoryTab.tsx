// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Lịch sử: dòng thời gian mọi sự kiện của công trình (ai, lúc nào, số tiền, lý do).
import { PROJECT_EVENT_LABELS, type ProjectDetailDto } from '@construction/shared';
import { t } from '../../lib/i18n.ts';
import { fmtDateTime, fmtVnd } from '../../lib/format.ts';
import { Card, Empty } from '../../components/ui.tsx';

export function HistoryTab({ d }: { d: ProjectDetailDto }) {
  if (!d.events.length) return <Empty title={t('Chưa có sự kiện')} />;
  return (
    <Card tour="history-list">
      <ol className="space-y-3 border-l-2 border-slate-200 pl-4">
        {d.events.map((e) => (
          <li key={e.id} className="relative text-sm">
            <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand-500" />
            <div className="flex flex-wrap justify-between gap-2">
              <b>{t(PROJECT_EVENT_LABELS[e.kind] ?? e.kind)}</b>
              <span className="text-xs text-slate-500">
                {e.user} · {fmtDateTime(e.createdAt)}
              </span>
            </div>
            {e.detail && <div className="text-slate-700">{e.detail}</div>}
            {e.amount !== 0 && <div className="tabular-nums text-slate-700">{fmtVnd(e.amount)}</div>}
            {e.reason && (
              <div className="text-xs text-amber-700">
                {t('Lý do')}: {e.reason}
              </div>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
