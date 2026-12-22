// SPDX-License-Identifier: GPL-3.0-or-later
// Thẻ Thu tiền & mốc: mốc thanh toán theo hợp đồng (chờ nghiệm thu → đủ điều kiện → đã đề nghị → đã thu đủ),
// đề nghị thanh toán (trừ giữ lại bảo hành), thu / hoàn tiền chủ đầu tư, giải tỏa tiền giữ lại.
import { useState } from 'react';
import { Pencil, Plus, Send, Trash2, Undo2, Unlock, Wallet } from 'lucide-react';
import { PAY_METHOD_LABELS, type MilestoneDto, type PayMethod, type ProjectDetailDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtDate, fmtDateTime, fmtVnd } from '../../lib/format.ts';
import { newKey } from '../../lib/live.ts';
import { useApp } from '../../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Select } from '../../components/ui.tsx';
import { L, MilestoneBadge, ReasonModal, Table, Td } from '../../components/cn.tsx';
import { FormModal, MethodSelect, money } from './forms.tsx';
import { useCall } from './common.ts';

export function MoneyTab({ d }: { d: ProjectDetailDto }) {
  const can = useApp((s) => s.can);
  const call = useCall();
  const p = d.project;
  const m = p.money;
  const [ms, setMs] = useState<MilestoneDto | 'new' | null>(null);
  const [bill, setBill] = useState<MilestoneDto | null>(null);
  const [rcv, setRcv] = useState<'payment' | 'refund' | null>(null);
  const [release, setRelease] = useState(false);
  const editable = can('project.manage') && (p.status === 'draft' || p.status === 'active');
  const totalMs = d.milestones.reduce((s, x) => s + x.amount, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2" data-tour="money-actions">
        {editable && (
          <Button variant="outline" onClick={() => setMs('new')}>
            <Plus size={16} /> {t('Mốc thanh toán')}
          </Button>
        )}
        {can('payment.receive') && p.status !== 'draft' && p.status !== 'cancelled' && m.receivable > 0 && (
          <Button onClick={() => setRcv('payment')}>
            <Wallet size={16} /> {t('Thu tiền')}
          </Button>
        )}
        {can('payment.refund') && m.received > 0 && p.status !== 'settled' && (
          <Button variant="ghost" onClick={() => setRcv('refund')}>
            <Undo2 size={16} /> {t('Hoàn tiền')}
          </Button>
        )}
        {can('retention.release') && (p.status === 'completed' || p.status === 'settled') && !m.retentionReleased && m.retentionHeld > 0 && (
          <Button variant="outline" onClick={() => setRelease(true)}>
            <Unlock size={16} /> {t('Giải tỏa giữ lại')}
          </Button>
        )}
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <Card title={t('Mốc thanh toán')} flush className="xl:col-span-2" tour="money-milestones">
          {d.milestones.length === 0 ? (
            <div className="p-4">
              <Empty title={t('Chưa có mốc thanh toán')}>{t('Chia giá trị hợp đồng thành các mốc: tạm ứng, sau nghiệm thu từng giai đoạn, quyết toán.')}</Empty>
            </div>
          ) : (
            <Table head={[t('Mốc'), t('Điều kiện'), t('Số tiền'), t('Giữ lại'), t('Phải thu'), t('Trạng thái'), '']} right={[2, 3, 4]}>
              {d.milestones.map((x) => (
                <tr key={x.id}>
                  <Td>
                    {x.name}
                    {x.dueDay && <div className={x.overdue ? 'text-xs text-red-600' : 'text-xs text-slate-500'}>{t('Hạn')} {fmtDate(x.dueDay)}</div>}
                  </Td>
                  <Td className="text-xs">{x.phaseName ? t('Nghiệm thu {n}', { n: x.phaseName }) : t('Theo hợp đồng')}</Td>
                  <Td r>{fmtVnd(x.amount)}</Td>
                  <Td r>{x.billedAt ? fmtVnd(x.retention) : '—'}</Td>
                  <Td r>{x.billedAt ? fmtVnd(x.net) : '—'}</Td>
                  <Td>
                    <MilestoneBadge s={x.status} />
                    {x.billedAt && <div className="text-[11px] text-slate-500">{fmtDateTime(x.billedAt)}</div>}
                  </Td>
                  <Td className="whitespace-nowrap text-right">
                    {can('payment.receive') && x.status === 'ready' && p.status !== 'draft' && (
                      <Button size="xs" onClick={() => setBill(x)}>
                        <Send size={14} /> {t('Đề nghị')}
                      </Button>
                    )}
                    {editable && !x.billedAt && (
                      <>
                        <Button size="xs" variant="ghost" onClick={() => setMs(x)} aria-label={t('Sửa')}>
                          <Pencil size={14} />
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          aria-label={t('Xóa')}
                          onClick={() => confirm(t('Xóa mốc {n}?', { n: x.name })) && call.mutate({ run: () => api.del(`/projects/${p.id}/milestones/${x.id}`), ok: t('Đã xóa') })}
                        >
                          <Trash2 size={14} />
                        </Button>
                      </>
                    )}
                  </Td>
                </tr>
              ))}
            </Table>
          )}
          <p className="border-t border-slate-100 px-4 py-2 text-xs text-slate-500">
            {t('Tổng các mốc')}: <b>{fmtVnd(totalMs)}</b> / {t('giá trị hợp đồng')} {fmtVnd(m.contractValue)}
            {totalMs < m.contractValue && m.contractValue > 0 && <span className="text-amber-700"> · {t('còn {n} chưa gắn mốc', { n: fmtVnd(m.contractValue - totalMs) })}</span>}
          </p>
        </Card>
        <Card title={t('Công nợ chủ đầu tư')} tour="money-summary">
          <L a={t('Giá trị hợp đồng')} b={fmtVnd(m.contractValue)} />
          <L a={t('Giá trị thực hiện')} b={fmtVnd(m.doneValue)} />
          <L a={t('Đã đề nghị thanh toán')} b={fmtVnd(m.billed)} />
          <L a={t('Giữ lại bảo hành')} b={m.retentionReleased ? <Badge color="emerald">{t('Đã giải tỏa')}</Badge> : fmtVnd(m.retentionHeld)} />
          <L a={t('Đã thu')} b={fmtVnd(m.received)} />
          <L a={t('Còn phải thu')} b={fmtVnd(m.receivable)} big tone={m.receivable > 0 ? 'text-amber-700' : undefined} />
          {p.warrantyUntil && <L a={t('Bảo hành đến')} b={fmtDateTime(p.warrantyUntil)} />}
        </Card>
      </div>
      <Card title={t('Phiếu thu / hoàn')} flush>
        {d.receipts.length === 0 ? (
          <div className="p-4">
            <Empty title={t('Chưa thu tiền')} />
          </div>
        ) : (
          <Table head={[t('Lúc'), t('Loại'), t('Hình thức'), t('Số tiền'), t('Chứng từ'), t('Lý do'), t('Người thu')]} right={[3]}>
            {d.receipts.map((r) => (
              <tr key={r.id}>
                <Td className="whitespace-nowrap text-slate-500">{fmtDateTime(r.createdAt)}</Td>
                <Td>{r.kind === 'refund' ? <Badge color="red">{t('Hoàn tiền')}</Badge> : t('Thu')}</Td>
                <Td className="text-xs">{t(PAY_METHOD_LABELS[r.method as PayMethod] ?? r.method)}</Td>
                <Td r className={r.kind === 'refund' ? 'text-red-600' : 'text-emerald-700'}>
                  {r.kind === 'refund' ? '−' : ''}
                  {fmtVnd(r.amount)}
                </Td>
                <Td className="text-xs">{r.ref}</Td>
                <Td className="text-xs">{r.reason}</Td>
                <Td className="text-xs">{r.user}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {ms && (
        <MilestoneForm
          d={d}
          ms={ms === 'new' ? null : ms}
          busy={call.isPending}
          onClose={() => setMs(null)}
          onSave={(v) => call.mutate({ run: () => (ms === 'new' ? api.post(`/projects/${p.id}/milestones`, v) : api.put(`/projects/${p.id}/milestones/${ms.id}`, v)), done: () => setMs(null) })}
        />
      )}
      {bill && (
        <FormModal
          title={t('Đề nghị thanh toán: {n}', { n: bill.name })}
          busy={call.isPending}
          saveLabel={t('Đề nghị thanh toán')}
          onClose={() => setBill(null)}
          onSave={() => call.mutate({ run: () => api.post(`/projects/${p.id}/milestones/${bill.id}/bill`, { clientKey: newKey(), reason: '' }), ok: t('Đã đề nghị thanh toán'), done: () => setBill(null) })}
        >
          <L a={t('Số tiền mốc')} b={fmtVnd(bill.amount)} />
          <L a={t('Giữ lại bảo hành {p}%', { p: p.retentionBp / 100 })} b={`−${fmtVnd(Math.round((bill.amount * p.retentionBp) / 10000))}`} />
          <L a={t('Phải thu')} b={fmtVnd(bill.amount - Math.round((bill.amount * p.retentionBp) / 10000))} big />
          <p className="mt-2 text-xs text-slate-500">{t('Mỗi mốc chỉ đề nghị một lần; sau khi đề nghị không sửa, không xóa mốc.')}</p>
        </FormModal>
      )}
      {rcv && <ReceiveForm kind={rcv} max={rcv === 'payment' ? m.receivable : m.received} busy={call.isPending} onClose={() => setRcv(null)} onSave={(v) => call.mutate({ run: () => api.post(`/projects/${p.id}/receipts`, v), ok: rcv === 'payment' ? t('Đã thu tiền') : t('Đã hoàn tiền'), done: () => setRcv(null) })} />}
      {release && (
        <ReasonModal
          title={t('Giải tỏa tiền giữ lại bảo hành')}
          label={t('Lý do / biên bản hết bảo hành')}
          busy={call.isPending}
          onClose={() => setRelease(false)}
          onOk={(reason) => call.mutate({ run: () => api.post(`/projects/${p.id}/release-retention`, { clientKey: newKey(), reason }), ok: t('Đã giải tỏa, số giữ lại chuyển thành phải thu'), done: () => setRelease(false) })}
        >
          <p className="mb-3 text-sm text-slate-600">
            {t('Số giữ lại')}: <b>{fmtVnd(m.retentionHeld)}</b>. {p.warrantyUntil && Date.now() < p.warrantyUntil ? t('Chưa hết hạn bảo hành: giải tỏa sớm cần ghi rõ lý do.') : t('Đã hết hạn bảo hành.')}
          </p>
        </ReasonModal>
      )}
    </div>
  );
}

function MilestoneForm({ d, ms, busy, onClose, onSave }: { d: ProjectDetailDto; ms: MilestoneDto | null; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [f, setF] = useState({ name: ms?.name ?? '', amount: ms?.amount ?? 0, phaseId: ms?.phaseId ?? '', dueDay: ms?.dueDay ?? '', sort: ms?.sort ?? d.milestones.length });
  return (
    <FormModal
      title={ms ? t('Sửa mốc thanh toán') : t('Mốc thanh toán mới')}
      busy={busy}
      disabled={!f.name.trim() || f.amount <= 0}
      onClose={onClose}
      onSave={() => onSave({ ...f, phaseId: f.phaseId || null, dueDay: f.dueDay || null })}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên mốc')} className="sm:col-span-2">
          <Input autoFocus value={f.name} placeholder={t('Tạm ứng, sau nghiệm thu móng…')} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t('Số tiền')}>
          <Input type="number" min={0} value={f.amount || ''} onChange={(e) => setF({ ...f, amount: money(e.target.value) })} />
        </Field>
        <Field label={t('Hạn thanh toán')}>
          <Input type="date" value={f.dueDay} onChange={(e) => setF({ ...f, dueDay: e.target.value })} />
        </Field>
        <Field label={t('Điều kiện')} className="sm:col-span-2" hint={t('Mốc gắn giai đoạn chỉ đủ điều kiện đề nghị khi giai đoạn đó nghiệm thu đạt')}>
          <Select value={f.phaseId} onChange={(e) => setF({ ...f, phaseId: e.target.value })}>
            <option value="">{t('Theo hợp đồng (đủ điều kiện khi khởi công)')}</option>
            {d.phases.map((ph) => (
              <option key={ph.id} value={ph.id}>
                {t('Nghiệm thu {n}', { n: ph.name })}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </FormModal>
  );
}

function ReceiveForm({ kind, max, busy, onClose, onSave }: { kind: 'payment' | 'refund'; max: number; busy: boolean; onClose: () => void; onSave: (v: object) => void }) {
  const [key] = useState(newKey);
  const [f, setF] = useState({ amount: max, method: 'transfer' as PayMethod, ref: '', reason: '' });
  return (
    <FormModal
      title={kind === 'payment' ? t('Thu tiền chủ đầu tư') : t('Hoàn tiền chủ đầu tư')}
      busy={busy}
      danger={kind === 'refund'}
      disabled={f.amount <= 0 || f.amount > max || (kind === 'refund' && !f.reason.trim())}
      onClose={onClose}
      onSave={() => onSave({ clientKey: key, kind, ...f })}
    >
      <p className="mb-3 text-sm text-slate-600">
        {kind === 'payment' ? t('Còn phải thu') : t('Đã thu')}: <b>{fmtVnd(max)}</b>
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Số tiền')}>
          <Input autoFocus type="number" min={0} value={f.amount || ''} onChange={(e) => setF({ ...f, amount: money(e.target.value) })} />
        </Field>
        <Field label={t('Hình thức')}>
          <MethodSelect value={f.method} onChange={(v) => setF({ ...f, method: v })} />
        </Field>
        <Field label={t('Số chứng từ')} className="sm:col-span-2">
          <Input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
        </Field>
        {kind === 'refund' && (
          <Field label={t('Lý do hoàn')} className="sm:col-span-2">
            <Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          </Field>
        )}
      </div>
    </FormModal>
  );
}
