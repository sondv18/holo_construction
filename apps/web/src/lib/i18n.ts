// SPDX-License-Identifier: GPL-3.0-or-later
// Ngôn ngữ giao diện: lưu trên máy (localStorage), mặc định tiếng Việt. Bản dịch có sẵn trong @construction/shared.
import { translate, translateMessage, type Lang } from '@construction/shared';
import { useApp } from './store.ts';

const KEY = 'cn.lang';

export const getLang = (): Lang => useApp.getState().lang;

/** Đổi ngôn ngữ: lưu lại và vẽ lại toàn bộ giao diện. */
export function setLang(lang: Lang): void {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    /* bỏ qua */
  }
  document.documentElement.lang = lang;
  useApp.getState().setLang(lang);
}

/**
 * Dịch câu giao diện. Khóa là câu tiếng Việt gốc; tham số {x}.
 * Gọi trong lúc render (không gọi ở cấp module: giá trị cấp module chỉ tính một lần).
 */
export const t = (text: string, params?: Record<string, string | number>): string => translate(getLang(), text, params);

/**
 * Dịch theo ngữ cảnh: tiếng Việt giữ nguyên câu, tiếng Anh tra khóa `câu@ngữ cảnh` trước (vd. 'Công trình@one' →
 * 'Project' cho tiêu đề cột, còn 'Công trình' → 'Projects' cho menu); không có thì như t().
 */
export const tc = (text: string, ctx: string, params?: Record<string, string | number>): string => {
  const keyed = translate(getLang(), `${text}@${ctx}`, params);
  return keyed === `${text}@${ctx}` ? t(text, params) : keyed;
};

/** Dịch câu đã hoàn chỉnh (thông báo lỗi từ máy chủ). */
export const tMsg = (msg: string): string => translateMessage(getLang(), msg);
