// SPDX-License-Identifier: GPL-3.0-or-later
// Biểu mẫu dùng trong màn công trình: thông tin công trình, hạng mục dự toán (kèm định mức vật tư),
// mốc thanh toán, đổi kế hoạch. Mỗi biểu mẫu chỉ giữ dữ liệu, việc gọi máy chủ do màn cha làm.
import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { PAY_METHODS, PAY_METHOD_LABELS, type CrewDto, type ItemDto, type PayMethod, type PhaseDto, type TaskDto } from '@construction/shared';
import { api } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { fmtMilli, fmtVnd, toMilli } from '../../lib/format.ts';
import { Button, Field, Input, Modal, Select, Textarea } from '../../components/ui.tsx';

export const money = (v: string) => Math.max(0, Math.round(Number(v) || 0));
export const milliStr = (m: number) => String(m / 1000);

/** Khung hộp thoại có nút Đóng / Lưu. */
export function FormModal({
  title,
  busy,
  disabled,
  onClose,
  onSave,
  saveLabel,
  wide,
  danger,
  children,
}: {
  title: ReactNode;
  busy?: boolean;
  disabled?: boolean;
  onClose: () => void;
  onSave: () => void;
  saveLabel?: string;
  wide?: boolean | 'xl';
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      wide={wide}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={busy} disabled={disabled} onClick={onSave}>
            {saveLabel ?? t('Lưu')}
          </Button>
        </>
      }
    >
      {children}
    </Modal>
  );
}

export function MethodSelect({ value, onChange }: { value: PayMethod; onChange: (v: PayMethod) => void }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value as PayMethod)}>
      {PAY_METHODS.map((m) => (
        <option key={m} value={m}>
          {t(PAY_METHOD_LABELS[m])}
        </option>
      ))}
    </Select>
  );
}

export function TaskSelect({ phases, value, onChange, empty }: { phases: PhaseDto[]; value: string; onChange: (v: string) => void; empty?: string }) {
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{empty ?? t('Chung cho công trình')}</option>
      {phases.map((ph) => (
        <optgroup key={ph.id} label={ph.name}>
          {ph.tasks.map((tk) => (
            <option key={tk.id} value={tk.id}>
              {tk.code} · {tk.name}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}

// ------------------------------------------------------------------ công trình
export interface ProjectFormValue {
  name: string;
  clientName: string;
  clientPhone: string;
  address: string;
  contractNo: string;
  startDay: string;
  endDay: string;
  retentionBp: number;
  warrantyMonths: number;
  managerName: string;
  note: string;
  reason?: string;
}

export function ProjectForm({
  title,
  initial,
  needReason,
  busy,
  onClose,
  onSave,
}: {
  title: string;
  initial: ProjectFormValue;
  needReason?: boolean;
  busy?: boolean;
  onClose: () => void;
  onSave: (v: ProjectFormValue) => void;
}) {
  const [f, setF] = useState({ ...initial, reason: '' });
  const s = (k: keyof ProjectFormValue) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <FormModal title={title} busy={busy} disabled={needReason && !f.reason.trim()} onClose={onClose} onSave={() => onSave(f)} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Tên công trình')} className="sm:col-span-2">
          <Input autoFocus value={f.name} onChange={s('name')} />
        </Field>
        <Field label={t('Chủ đầu tư')}>
          <Input value={f.clientName} onChange={s('clientName')} />
        </Field>
        <Field label={t('Điện thoại chủ đầu tư')}>
          <Input value={f.clientPhone} onChange={s('clientPhone')} />
        </Field>
        <Field label={t('Địa chỉ công trình')} className="sm:col-span-2">
          <Input value={f.address} onChange={s('address')} />
        </Field>
        <Field label={t('Số hợp đồng')}>
          <Input value={f.contractNo} onChange={s('contractNo')} />
        </Field>
        <Field label={t('Chỉ huy trưởng')}>
          <Input value={f.managerName} onChange={s('managerName')} />
        </Field>
        <Field label={t('Ngày khởi công dự kiến')}>
          <Input type="date" value={f.startDay} onChange={s('startDay')} />
        </Field>
        <Field label={t('Ngày hoàn thành dự kiến')}>
          <Input type="date" value={f.endDay} onChange={s('endDay')} />
        </Field>
        <Field label={t('Giữ lại bảo hành (%)')} hint={t('Trừ trên mỗi mốc đề nghị thanh toán, giải tỏa sau bảo hành')}>
          <Input inputMode="decimal" value={String(f.retentionBp / 100)} onChange={(e) => setF({ ...f, retentionBp: Math.round((Number(e.target.value.replace(',', '.')) || 0) * 100) })} />
        </Field>
        <Field label={t('Thời hạn bảo hành (tháng)')}>
          <Input type="number" min={0} value={f.warrantyMonths} onChange={(e) => setF({ ...f, warrantyMonths: money(e.target.value) })} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Textarea rows={2} value={f.note} onChange={s('note')} />
        </Field>
        {needReason && (
          <Field label={t('Lý do sửa')} className="sm:col-span-2">
            <Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          </Field>
        )}
      </div>
    </FormModal>
  );
}

// ------------------------------------------------------------------ hạng mục
export interface TaskFormValue {
  phaseId: string;
  code: string;
  name: string;
  unit: string;
  qtyMilli: number;
  unitPrice: number;
  laborCost: number;
  subCost: number;
  otherCost: number;
  planStart: string;
  planEnd: string;
  crewId: string | null;
  sort: number;
  materials: { itemId: string; perUnitMilli: number }[];
}

export function emptyTask(phaseId: string, day: string): TaskFormValue {
  return { phaseId, code: '', name: '', unit: '', qtyMilli: 0, unitPrice: 0, laborCost: 0, subCost: 0, otherCost: 0, planStart: day, planEnd: day, crewId: null, sort: 0, materials: [] };
}
export function taskValue(tk: TaskDto): TaskFormValue {
  return {
    phaseId: tk.phaseId,
    code: tk.code,
    name: tk.name,
    unit: tk.unit,
    qtyMilli: tk.qtyMilli,
    unitPrice: tk.unitPrice,
    laborCost: tk.laborCost,
    subCost: tk.subCost,
    otherCost: tk.otherCost,
    planStart: tk.planStart,
    planEnd: tk.planEnd,
    crewId: tk.crewId,
    sort: tk.sort,
    materials: tk.materials.map((m) => ({ itemId: m.itemId, perUnitMilli: m.perUnitMilli })),
  };
}

/** Các ô của một hạng mục (dùng cả khi lập dự toán lẫn khi thêm hạng mục mới trong phát sinh). */
export function TaskFields({ f, setF, phases, showCost = true }: { f: TaskFormValue; setF: (v: TaskFormValue) => void; phases: PhaseDto[]; showCost?: boolean }) {
  const items = useQuery({ queryKey: ['items', 'list', ''], queryFn: () => api.get<ItemDto[]>('/items') });
  const crews = useQuery({ queryKey: ['crews'], queryFn: () => api.get<CrewDto[]>('/crews') });
  const [qty, setQty] = useState(f.qtyMilli ? milliStr(f.qtyMilli) : '');
  const [norms, setNorms] = useState(f.materials.map((m) => milliStr(m.perUnitMilli)));
  const itemList = (items.data ?? []).filter((i) => i.active);
  const matCost = f.materials.reduce((s, m) => s + ((itemList.find((i) => i.id === m.itemId)?.stdCost ?? 0) * m.perUnitMilli) / 1000, 0);
  const unitCost = Math.round(matCost) + f.laborCost + f.subCost + f.otherCost;
  const n = (k: 'unitPrice' | 'laborCost' | 'subCost' | 'otherCost') => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: money(e.target.value) });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-4">
        <Field label={t('Giai đoạn')} className="sm:col-span-2">
          <Select value={f.phaseId} onChange={(e) => setF({ ...f, phaseId: e.target.value })}>
            {phases.map((p) => (
              <option key={p.id} value={p.id} disabled={p.accepted}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('Mã hạng mục')}>
          <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
        </Field>
        <Field label={t('Đơn vị')}>
          <Input value={f.unit} placeholder={t('m3, m2, kg, bộ…')} onChange={(e) => setF({ ...f, unit: e.target.value })} />
        </Field>
        <Field label={t('Tên hạng mục')} className="sm:col-span-4">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t('Khối lượng dự toán')}>
          <Input
            inputMode="decimal"
            value={qty}
            onChange={(e) => {
              setQty(e.target.value);
              setF({ ...f, qtyMilli: toMilli(e.target.value) });
            }}
          />
        </Field>
        <Field label={t('Đơn giá hợp đồng')}>
          <Input type="number" min={0} value={f.unitPrice || ''} onChange={n('unitPrice')} />
        </Field>
        <Field label={t('Bắt đầu')}>
          <Input type="date" value={f.planStart} onChange={(e) => setF({ ...f, planStart: e.target.value })} />
        </Field>
        <Field label={t('Kết thúc')}>
          <Input type="date" value={f.planEnd} onChange={(e) => setF({ ...f, planEnd: e.target.value })} />
        </Field>
        <Field label={t('Đội thi công')} className="sm:col-span-2">
          <Select value={f.crewId ?? ''} onChange={(e) => setF({ ...f, crewId: e.target.value || null })}>
            <option value="">{t('Chưa phân đội')}</option>
            {(crews.data ?? [])
              .filter((c) => c.active || c.id === f.crewId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Thứ tự')}>
          <Input type="number" min={0} value={f.sort} onChange={(e) => setF({ ...f, sort: money(e.target.value) })} />
        </Field>
      </div>
      {showCost && (
        <>
          <div className="text-sm font-semibold">{t('Chi phí dự toán / 1 đơn vị')}</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('Nhân công')}>
              <Input type="number" min={0} value={f.laborCost || ''} onChange={n('laborCost')} />
            </Field>
            <Field label={t('Thầu phụ')}>
              <Input type="number" min={0} value={f.subCost || ''} onChange={n('subCost')} />
            </Field>
            <Field label={t('Máy, chi phí khác')}>
              <Input type="number" min={0} value={f.otherCost || ''} onChange={n('otherCost')} />
            </Field>
          </div>
          <div>
            <div className="mb-1 flex items-center justify-between text-sm font-semibold">
              {t('Định mức vật tư / 1 đơn vị')}
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  const first = itemList.find((i) => !f.materials.some((m) => m.itemId === i.id));
                  if (!first) return;
                  setNorms([...norms, '']);
                  setF({ ...f, materials: [...f.materials, { itemId: first.id, perUnitMilli: 0 }] });
                }}
              >
                <Plus size={14} /> {t('Thêm vật tư')}
              </Button>
            </div>
            {f.materials.length === 0 && <p className="text-xs text-slate-500">{t('Chưa có định mức vật tư: hạng mục chỉ có nhân công / thầu phụ / chi phí khác.')}</p>}
            {f.materials.map((m, i) => {
              const it = itemList.find((x) => x.id === m.itemId);
              return (
                <div key={i} className="mb-2 flex items-center gap-2">
                  <Select
                    className="flex-1"
                    value={m.itemId}
                    onChange={(e) => setF({ ...f, materials: f.materials.map((x, j) => (j === i ? { ...x, itemId: e.target.value } : x)) })}
                  >
                    {itemList.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.code} · {o.name} ({o.unit})
                      </option>
                    ))}
                  </Select>
                  <Input
                    className="w-28"
                    inputMode="decimal"
                    value={norms[i] ?? ''}
                    onChange={(e) => {
                      setNorms(norms.map((x, j) => (j === i ? e.target.value : x)));
                      setF({ ...f, materials: f.materials.map((x, j) => (j === i ? { ...x, perUnitMilli: toMilli(e.target.value) } : x)) });
                    }}
                  />
                  <span className="w-12 text-xs text-slate-500">{it?.unit}</span>
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label={t('Xóa')}
                    onClick={() => {
                      setNorms(norms.filter((_, j) => j !== i));
                      setF({ ...f, materials: f.materials.filter((_, j) => j !== i) });
                    }}
                  >
                    <Trash2 size={14} />
                  </Button>
                </div>
              );
            })}
          </div>
          <div className="grid gap-1 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
            <div>
              {t('Chi phí / 1 đơn vị')}: <b className="tabular-nums">{fmtVnd(unitCost)}</b>
            </div>
            <div>
              {t('Giá trị dự toán')}: <b className="tabular-nums">{fmtVnd(Math.round((f.qtyMilli * f.unitPrice) / 1000))}</b>
            </div>
            <div>
              {t('Chi phí dự toán')}: <b className="tabular-nums">{fmtVnd(Math.round((f.qtyMilli * unitCost) / 1000))}</b>
            </div>
            <div>
              {t('Khối lượng')}: <b className="tabular-nums">{fmtMilli(f.qtyMilli)}</b> {f.unit}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
