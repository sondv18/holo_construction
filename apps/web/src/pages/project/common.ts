// SPDX-License-Identifier: GPL-3.0-or-later
// Gọi thao tác của màn công trình: lưu xong tải lại ngay chi tiết công trình và các danh sách liên quan.
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { errMsg } from '../../lib/api.ts';
import { t } from '../../lib/i18n.ts';
import { toast } from '../../lib/store.ts';

export interface Call {
  run: () => Promise<unknown>;
  ok?: string;
  done?: () => void;
}

export function useCall() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: Call) => {
      await c.run();
      return c;
    },
    onSuccess: async (c) => {
      await Promise.all([['project'], ['projects'], ['dashboard'], ['items'], ['attendance']].map((k) => qc.invalidateQueries({ queryKey: k })));
      toast(c.ok ?? t('Đã lưu'));
      c.done?.();
    },
    onError: (e) => toast(errMsg(e), 'error'),
  });
}

/** Số ngày kể từ 1970-01-01 của chuỗi yyyy-mm-dd (không phụ thuộc múi giờ). */
export const dayNo = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y!, m! - 1, d!) / 86_400_000);
};
