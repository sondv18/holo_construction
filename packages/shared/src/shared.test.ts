// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { countWords, normalizeSearch, permissionsOf, roleCan, translate } from './index.ts';

describe('shared', () => {
  it('chuẩn hóa tìm kiếm và đếm chữ tiếng Việt', () => {
    expect(normalizeSearch('  Đường  Phố Hà Nội ')).toBe('duong pho ha noi');
    expect(countWords('Đổ bê tông, xây tường')).toBe(5);
  });

  it('quyền theo vai trò (đặc tả mục Phân quyền)', () => {
    expect(roleCan('owner', 'settings.manage')).toBe(true);
    expect(roleCan('manager', 'change.approve')).toBe(true);
    expect(roleCan('manager', 'settings.manage')).toBe(false);
    expect(roleCan('foreman', 'labor.attend')).toBe(true);
    expect(roleCan('foreman', 'site.accept')).toBe(false);
    expect(roleCan('engineer', 'site.accept')).toBe(true);
    expect(roleCan('engineer', 'change.approve')).toBe(false);
    expect(roleCan('storekeeper', 'stock.issue')).toBe(true);
    expect(roleCan('storekeeper', 'cost.view')).toBe(false);
    expect(roleCan('accountant', 'payment.receive')).toBe(true);
    expect(roleCan('accountant', 'project.manage')).toBe(false);
    expect(permissionsOf('foreman')).toEqual(['project.view', 'site.log', 'labor.attend']);
  });

  it('dịch câu có tham số', () => {
    expect(translate('vi', 'Xin chào {name}', { name: 'An' })).toBe('Xin chào An');
  });
});
