// SPDX-License-Identifier: GPL-3.0-or-later
// Khởi tạo một máy chủ HOLO Construction mới để chạy thử: tạo tài khoản chủ thầu rồi nạp dữ liệu mẫu.
// Mật khẩu lấy từ biến môi trường, không ghi vào mã:
//   CN_SEED_URL=http://127.0.0.1:48400 CN_SEED_USER=chuthau CN_SEED_PASS=... node scripts/seed-demo.mjs
const base = (process.env.CN_SEED_URL ?? 'http://127.0.0.1:48400').replace(/\/$/, '') + '/api/v1';
const username = process.env.CN_SEED_USER ?? 'chuthau';
const password = process.env.CN_SEED_PASS;
if (!password || password.length < 8) {
  console.error('Thiếu CN_SEED_PASS (tối thiểu 8 ký tự).');
  process.exit(1);
}
const origin = new URL(base).origin;
let cookie = '';
let csrf = '';
async function call(method, path, body) {
  const r = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', origin, ...(cookie ? { cookie } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = r.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${text}`);
  return text ? JSON.parse(text) : null;
}
const st = await call('GET', '/setup/status');
if (!st.setup) {
  await call('POST', '/setup', { fullName: 'Chủ thầu', username, password, setupToken: process.env.CN_SETUP_TOKEN });
  console.log('Đã tạo tài khoản chủ thầu:', username);
}
csrf = (await call('POST', '/auth/login', { username, password })).csrfToken;
await call('POST', '/demo/seed', {});
console.log('Đã nạp dữ liệu mẫu.');
