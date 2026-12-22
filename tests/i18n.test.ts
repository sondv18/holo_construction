// SPDX-License-Identifier: GPL-3.0-or-later
// Mọi câu t('...') trong giao diện phải có bản tiếng Anh.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { EN } from '../packages/shared/src/i18n/en.ts';
import * as shared from '../packages/shared/src/index.ts';

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : /\.tsx?$/.test(d.name) ? [p] : [];
  });
}

const unescape = (s: string) => s.replace(/\\(.)/g, (_, c: string) => (c === 'n' ? '\n' : c));

describe('i18n', () => {
  it('has an English translation for every t() string in the web app', () => {
    const missing = new Set<string>();
    for (const f of files(path.resolve(__dirname, '../apps/web/src'))) {
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) {
        const key = unescape(m[1]!);
        if (!(key in EN)) missing.add(key);
      }
      for (const m of fs.readFileSync(f, 'utf8').matchAll(/\btc\(\s*'((?:[^'\\]|\\.)*)',\s*'(\w+)'/g)) {
        const key = `${unescape(m[1]!)}@${m[2]!}`;
        if (!(key in EN)) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });

  it('has an English translation for every label map in @construction/shared (statuses, kinds, roles, audit)', () => {
    const missing: string[] = [];
    for (const [name, v] of Object.entries(shared)) {
      if (!name.endsWith('_LABELS') || !v || typeof v !== 'object') continue;
      for (const label of Object.values(v as Record<string, unknown>)) {
        if (typeof label === 'string' && !(label in EN)) missing.push(`${name}: ${label}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
