// SPDX-License-Identifier: GPL-3.0-or-later
// Dữ kiện cho checklist người mới, đọc từ API có sẵn của HOLO Construction (chỉ GET, không sửa server).
// Mỗi dữ kiện đọc riêng: lỗi/thiếu quyền => undefined (coi như chưa biết, việc đó chưa đánh dấu).
import { apiGet } from './adapter.ts';
import type { Facts, Viewer } from './types.ts';

async function safe<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export async function loadFacts(v: Viewer): Promise<Facts> {
  const has = (p: string) => v.permissions.includes(p);
  const [shop, items, workers, projects, attendance] = await Promise.all([
    safe(() => apiGet<{ phone?: string | null; address?: string | null }>('/shop')),
    has('project.view') ? safe(() => apiGet<{ stockMilli: number }[]>('/items')) : undefined,
    has('project.view') ? safe(() => apiGet<unknown[]>('/workers')) : undefined,
    has('project.view') ? safe(() => apiGet<unknown[]>('/projects?status=all&limit=1')) : undefined,
    has('labor.attend') ? safe(() => apiGet<unknown[]>('/attendance')) : undefined,
  ]);
  return {
    shopInfo: shop ? !!(shop.phone?.trim() || shop.address?.trim()) : undefined,
    hasItem: Array.isArray(items) ? items.length > 0 : undefined,
    hasWorker: Array.isArray(workers) ? workers.length > 0 : undefined,
    hasProject: Array.isArray(projects) ? projects.length > 0 : undefined,
    hasAttendance: Array.isArray(attendance) ? attendance.length > 0 : undefined,
  };
}
