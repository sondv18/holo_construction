// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Vật tư: định mức theo dự toán, định mức theo khối lượng đã làm, đã xuất ròng, hao hụt;
// xuất vật tư cho công trình (vượt định mức phải ghi lý do), trả vật tư thừa về kho; sổ xuất / trả.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowUpFromLine } from 'lucide-react';
import { MOVE_KIND_LABELS, type ItemDto, type MoveDto, type ProjectDetailDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtDateTime, fmtMilli, fmtNum, fmtVnd, toMilli } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { useApp } from '../../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Select } from '../../components/ui.tsx';
import { Q, Table, Td } from '../../components/cn.tsx';
import { FormModal, TaskSelect } from './forms.tsx';
import { useCall } from './common.ts';

export function MaterialsTab({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const call = useCall();
  const p = d.project;
  const [dlg, setDlg] = useState<'' | 'issue' | 'return'>('');
  const moves = useQuery({ queryKey: ['project', p.id, 'moves'], queryFn: () => api.get<MoveDto[]>(`/moves?projectId=${p.id}`) });
  const showCost = can('cost.view');
  return (
    <div className="space-y-4">
      {can('stock.issue') && (
        <div className="flex justify-end gap-2" data-tour="materials-actions">
          {p.status === 'active' && (
            <Button onClick={() => setDlg('issue')}>
              <ArrowUpFromLine size={16} /> {t('Xuất vật tư')}
            </Button>
          )}
          {p.status !== 'settled' && p.status !== 'draft' && (
            <Button variant="outline" onClick={() => setDlg('return')}>
              <ArrowDownToLine size={16} /> {t('Trả về kho')}
            </Button>
          )}
        </div>
      )}
      <Card title={t('Vật tư theo định mức và thực tế')} flush tour="materials-table">
        {d.materials.length === 0 ? (
          <div className="p-4">
            <Empty title={t('Chưa có định mức hay xuất vật tư nào')} />
          </div>
        ) : (
          <Table
            head={[t('Vật tư'), t('Định mức theo dự toán'), t('Định mức theo đã làm'), t('Đã xuất ròng'), ...(showCost ? [t('Giá trị xuất')] : []), t('Hao hụt'), '']}
            right={showCost ? [1, 2, 3, 4, 5] : [1, 2, 3, 4]}
          >
            {d.materials.map((m) => (
              <tr key={m.itemId}>
                <Td>
                  {m.itemCode} · {m.itemName}
                </Td>
                <Td r>
                  <Q m={m.budgetMilli} unit={m.unit} />
                </Td>
                <Td r>
                  <Q m={m.normDoneMilli} unit={m.unit} />
                </Td>
                <Td r className={m.overBudget ? 'text-red-600' : undefined}>
                  <Q m={m.issuedMilli} unit={m.unit} />
                </Td>
                {showCost && <Td r>{fmtVnd(m.issuedValue)}</Td>}
                <Td r className={m.lossMilli > 0 ? 'text-amber-700' : 'text-slate-500'}>
                  {fmtMilli(m.lossMilli)} <span className="text-xs">({fmtNum(m.lossPct)}%)</span>
                </Td>
                <Td>{m.overBudget && <Badge color="red">{t('Vượt định mức')}</Badge>}</Td>
              </tr>
            ))}
          </Table>
        )}
        <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
          {t('Hao hụt = đã xuất ròng − định mức × khối lượng đã làm. Số âm: vật tư còn ở công trình hoặc tiết kiệm so định mức.')}
        </p>
      </Card>
      <Card title={t('Sổ xuất / trả vật tư')} flush>
        {!moves.data?.length ? (
          <div className="p-4">
            <Empty title={t('Chưa xuất vật tư cho công trình')} />
          </div>
        ) : (
          <Table head={[t('Lúc'), t('Loại'), t('Vật tư'), t('Lô'), t('Số lượng'), ...(showCost ? [t('Giá trị')] : []), t('Hạng mục'), t('Lý do'), t('Người làm')]} right={showCost ? [4, 5] : [4]}>
            {moves.data.map((m) => (
              <tr key={m.id}>
                <Td className="whitespace-nowrap text-slate-500">{fmtDateTime(m.createdAt)}</Td>
                <Td>{t(MOVE_KIND_LABELS[m.kind])}</Td>
                <Td>{m.itemName}</Td>
                <Td className="text-xs">{m.lotCode}</Td>
                <Td r className={m.qtyMilli < 0 ? 'text-red-600' : 'text-emerald-700'}>
                  {fmtMilli(-m.qtyMilli)} <span className="text-slate-400">{m.unit}</span>
                </Td>
                {showCost && <Td r>{fmtVnd(-m.amount)}</Td>}
                <Td className="text-xs">{m.taskName}</Td>
                <Td className="text-xs">{m.reason}</Td>
                <Td className="text-xs">{m.user}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {dlg && (
        <MoveForm
          d={d}
          kind={dlg}
          busy={call.isPending}
          onClose={() => setDlg('')}
          onSave={(v) =>
            call.mutate({
              run: () => api.post(`/projects/${p.id}/${dlg}`, v),
              ok: dlg === 'issue' ? t('Đã xuất vật tư') : t('Đã trả vật tư về kho'),
              done: () => setDlg(''),
            })
          }
        />
      )}
    </div>
  );
}

function MoveForm({ d, kind, busy, onClose, onSave }: { d: ProjectDetailDto; kind: 'issue' | 'return'; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const items = useQuery({ queryKey: ['items', 'list', ''], queryFn: () => api.get<ItemDto[]>('/items') });
  const [key] = useState(newKey);
  const list = kind === 'issue' ? (items.data ?? []).filter((i) => i.active && i.stockMilli > 0) : d.materials.filter((m) => m.issuedMilli > 0).map((m) => ({ id: m.itemId, code: m.itemCode, name: m.itemName, unit: m.unit, stockMilli: m.issuedMilli }));
  const [f, setF] = useState({ itemId: '', taskId: '', qty: '', reason: '' });
  const itemId = f.itemId || list[0]?.id || '';
  const cur = list.find((i) => i.id === itemId);
  const row = d.materials.find((m) => m.itemId === itemId);
  const over = kind === 'issue' && row ? row.issuedMilli + toMilli(f.qty) > row.budgetMilli : kind === 'issue' && toMilli(f.qty) > 0 && !row;
  const needReason = over;
  return (
    <FormModal
      title={kind === 'issue' ? t('Xuất vật tư cho công trình') : t('Trả vật tư thừa về kho')}
      busy={busy}
      disabled={!itemId || toMilli(f.qty) <= 0 || (needReason && !f.reason.trim())}
      onClose={onClose}
      onSave={() => onSave({ clientKey: key, itemId, taskId: f.taskId || null, qtyMilli: toMilli(f.qty), reason: f.reason })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Vật tư')} className="sm:col-span-2">
          <Select value={itemId} onChange={(e) => setF({ ...f, itemId: e.target.value })}>
            {list.map((i) => (
              <option key={i.id} value={i.id}>
                {i.code} · {i.name} ({kind === 'issue' ? t('tồn') : t('đã xuất')} {fmtMilli(i.stockMilli)} {i.unit})
              </option>
            ))}
          </Select>
        </Field>
        {row && (
          <p className="text-xs text-slate-500 sm:col-span-2">
            {t('Định mức dự toán {a} {u}, đã xuất ròng {b} {u}', { a: fmtMilli(row.budgetMilli), b: fmtMilli(row.issuedMilli), u: row.unit })}
          </p>
        )}
        <Field label={t('Hạng mục')}>
          <TaskSelect phases={d.phases} value={f.taskId} onChange={(v) => setF({ ...f, taskId: v })} />
        </Field>
        <Field label={`${t('Số lượng')}${cur ? ` (${cur.unit})` : ''}`}>
          <Input autoFocus inputMode="decimal" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} />
        </Field>
        {(needReason || kind === 'return') && (
          <Field label={kind === 'issue' ? t('Lý do xuất vượt định mức') : t('Ghi chú')} className="sm:col-span-2">
            <Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          </Field>
        )}
        {kind === 'issue' && <p className="text-xs text-slate-500 sm:col-span-2">{t('Xuất theo lô nhập trước; giá vật tư thực tế lấy theo giá từng lô.')}</p>}
      </div>
    </FormModal>
  );
}
