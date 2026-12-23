// SPDX-License-Identifier: GPL-3.0-or-later
// Đội thi công & công nhân: mã, đội trưởng, tay nghề, đơn giá một công (dùng khi chấm công).
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus } from 'lucide-react';
import type { CrewDto, WorkerDto } from '@construction/shared';
import { api, errMsg } from '../lib/api.ts';
import { t } from '../lib/i18n.ts';
import { fmtVnd } from '../lib/format.ts';
import { toast, useApp } from '../lib/store.ts';
import { Badge, Button, Card, Empty, Field, Input, Loading, Modal, PageHeader, Select, Switch } from '../components/ui.tsx';
import { Table, Td } from '../components/cn.tsx';

export default function Crews() {
  const can = useApp((s) => s.can);
  const crews = useQuery({ queryKey: ['crews'], queryFn: () => api.get<CrewDto[]>('/crews') });
  const workers = useQuery({ queryKey: ['workers'], queryFn: () => api.get<WorkerDto[]>('/workers') });
  const [crew, setCrew] = useState<CrewDto | null | 'new'>(null);
  const [worker, setWorker] = useState<WorkerDto | null | 'new'>(null);
  const [filter, setFilter] = useState('');
  if (crews.isLoading || workers.isLoading) return <Loading />;
  const ws = (workers.data ?? []).filter((w) => !filter || w.crewId === filter);
  return (
    <div className="space-y-4">
      <PageHeader title={t('Đội & công nhân')} subtitle={t('Phân đội cho hạng mục, đơn giá công để tính chi phí nhân công khi chấm công')} />
      <Card
        title={t('Đội thi công')}
        flush
        tour="crews-list"
        actions={
          can('catalog.manage') && (
            <Button size="sm" onClick={() => setCrew('new')}>
              <Plus size={16} /> {t('Đội mới')}
            </Button>
          )
        }
      >
        {!crews.data?.length ? (
          <div className="p-4">
            <Empty title={t('Chưa có đội nào')}>{t('Thêm đội nề, đội sắt, đội hoàn thiện… để phân việc và chấm công.')}</Empty>
          </div>
        ) : (
          <Table head={[t('Mã'), t('Tên đội'), t('Đội trưởng'), t('Điện thoại'), t('Số người'), '']} right={[4]}>
            {crews.data.map((c) => (
              <tr key={c.id} className={c.active ? '' : 'opacity-50'}>
                <Td className="font-medium">{c.code}</Td>
                <Td>{c.name}</Td>
                <Td>{c.leader}</Td>
                <Td>{c.phone}</Td>
                <Td r>{c.workers}</Td>
                <Td className="text-right">
                  {can('catalog.manage') && (
                    <Button size="xs" variant="ghost" onClick={() => setCrew(c)} aria-label={t('Sửa')}>
                      <Pencil size={14} />
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card
        title={t('Công nhân')}
        flush
        tour="workers-list"
        actions={
          <>
            <Select className="h-8 w-44" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">{t('Mọi đội')}</option>
              {(crews.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            {can('catalog.manage') && (
              <Button size="sm" onClick={() => setWorker('new')}>
                <Plus size={16} /> {t('Công nhân mới')}
              </Button>
            )}
          </>
        }
      >
        {!ws.length ? (
          <div className="p-4">
            <Empty title={t('Chưa có công nhân')} />
          </div>
        ) : (
          <Table head={[t('Mã'), t('Họ tên'), t('Đội'), t('Tay nghề'), t('Điện thoại'), t('Đơn giá công'), '']} right={[5]}>
            {ws.map((w) => (
              <tr key={w.id} className={w.active ? '' : 'opacity-50'}>
                <Td className="font-medium">{w.code}</Td>
                <Td>
                  {w.name} {!w.active && <Badge>{t('Đã nghỉ')}</Badge>}
                </Td>
                <Td>{w.crewName}</Td>
                <Td>{w.skill}</Td>
                <Td>{w.phone}</Td>
                <Td r>{fmtVnd(w.dailyWage)}</Td>
                <Td className="text-right">
                  {can('catalog.manage') && (
                    <Button size="xs" variant="ghost" onClick={() => setWorker(w)} aria-label={t('Sửa')}>
                      <Pencil size={14} />
                    </Button>
                  )}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {crew && <CrewForm crew={crew === 'new' ? null : crew} onClose={() => setCrew(null)} />}
      {worker && <WorkerForm worker={worker === 'new' ? null : worker} crews={crews.data ?? []} onClose={() => setWorker(null)} />}
    </div>
  );
}

function CrewForm({ crew, onClose }: { crew: CrewDto | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ code: crew?.code ?? '', name: crew?.name ?? '', leader: crew?.leader ?? '', phone: crew?.phone ?? '', note: crew?.note ?? '', active: crew?.active ?? true });
  const m = useMutation({
    mutationFn: () => (crew ? api.put(`/crews/${crew.id}`, f) : api.post('/crews', f)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['crews'] });
      void qc.invalidateQueries({ queryKey: ['workers'] });
      toast(t('Đã lưu'));
      onClose();
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={crew ? t('Sửa {n}', { n: crew.name }) : t('Đội mới')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Mã')}>
          <Input autoFocus value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
        </Field>
        <Field label={t('Tên đội')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t('Đội trưởng')}>
          <Input value={f.leader} onChange={(e) => setF({ ...f, leader: e.target.value })} />
        </Field>
        <Field label={t('Điện thoại')}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label={t('Ghi chú')} className="sm:col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label={t('Đang hoạt động')} />
          <span>{t('Đang hoạt động')}</span>
        </label>
      </div>
    </Modal>
  );
}

function WorkerForm({ worker, crews, onClose }: { worker: WorkerDto | null; crews: CrewDto[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    code: worker?.code ?? '',
    name: worker?.name ?? '',
    phone: worker?.phone ?? '',
    crewId: worker?.crewId ?? '',
    skill: worker?.skill ?? '',
    dailyWage: worker?.dailyWage ?? 0,
    active: worker?.active ?? true,
  });
  const m = useMutation({
    mutationFn: () => {
      const body = { ...f, crewId: f.crewId || null };
      return worker ? api.put(`/workers/${worker.id}`, body) : api.post('/workers', body);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['workers'] });
      void qc.invalidateQueries({ queryKey: ['crews'] });
      toast(t('Đã lưu'));
      onClose();
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={worker ? t('Sửa {n}', { n: worker.name }) : t('Công nhân mới')}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Đóng')}
          </Button>
          <Button loading={m.isPending} onClick={() => m.mutate()}>
            {t('Lưu')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('Mã')}>
          <Input autoFocus value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} />
        </Field>
        <Field label={t('Họ tên')}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label={t('Đội')}>
          <Select value={f.crewId} onChange={(e) => setF({ ...f, crewId: e.target.value })}>
            <option value="">{t('Chưa phân đội')}</option>
            {crews
              .filter((c) => c.active || c.id === f.crewId)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label={t('Tay nghề')}>
          <Input value={f.skill} placeholder={t('Thợ nề, thợ sắt, phụ hồ…')} onChange={(e) => setF({ ...f, skill: e.target.value })} />
        </Field>
        <Field label={t('Điện thoại')}>
          <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label={t('Đơn giá một công')} hint={t('Đổi đơn giá không ảnh hưởng công đã chấm')}>
          <Input type="number" min={0} value={f.dailyWage || ''} onChange={(e) => setF({ ...f, dailyWage: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={f.active} onChange={(v) => setF({ ...f, active: v })} label={t('Đang làm')} />
          <span>{t('Đang làm')}</span>
        </label>
      </div>
    </Modal>
  );
}
