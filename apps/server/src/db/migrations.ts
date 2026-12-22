// SPDX-License-Identifier: GPL-3.0-or-later
// Migration chỉ THÊM MỚI, không sửa migration đã phát hành. Thời gian lưu mili-giây UTC.
// Mô hình đội thi công: vật tư theo lô (cn_items, cn_lots, cn_moves) — đội & công nhân (cn_crews, cn_workers) —
// công trình (cn_projects, cn_phases, cn_tasks, cn_task_materials, cn_milestones, cn_project_events) — hiện trường
// (cn_progress, cn_diaries, cn_photos) — phát sinh (cn_changes) — nhân công (cn_attendance, cn_wage_payments) — thầu
// phụ (cn_subcontracts, cn_sub_accepts, cn_sub_payments) — chi phí (cn_expenses) — thu tiền (cn_receipts) — ca quỹ
// (cash_shifts). Xem docs/02-dac-ta.md.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: `
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','manager','engineer','storekeeper','foreman','accountant')),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON audit_log(created_at);
`,
  },
  {
    // Đội thi công (bản 0.1). Khối lượng, số lượng vật tư, số công: số nguyên phần nghìn (milli). Tiền: số nguyên đồng.
    name: '0002_construction',
    sql: `
CREATE TABLE cn_items (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  min_milli INTEGER NOT NULL DEFAULT 0,
  std_cost INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE cn_crews (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  leader TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE cn_workers (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  crew_id TEXT REFERENCES cn_crews(id),
  skill TEXT NOT NULL DEFAULT '',
  daily_wage INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- Công trình: draft (lập dự toán) → active (khởi công, dự toán chốt) → completed (bàn giao) → settled (quyết toán)
CREATE TABLE cn_projects (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  client_key TEXT UNIQUE,
  name TEXT NOT NULL,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  contract_no TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','completed','settled','cancelled')),
  start_day TEXT NOT NULL,
  end_day TEXT NOT NULL,
  retention_bp INTEGER NOT NULL DEFAULT 0,
  warranty_months INTEGER NOT NULL DEFAULT 0,
  warranty_until INTEGER,
  retention_released_at INTEGER,
  manager_name TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  base_value INTEGER NOT NULL DEFAULT 0,
  base_cost INTEGER NOT NULL DEFAULT 0,
  settle_json TEXT,
  settle_note TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  started_at INTEGER,
  completed_at INTEGER,
  settled_at INTEGER,
  cancelled_at INTEGER,
  cancel_reason TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_cn_projects_status ON cn_projects(status, end_day);

CREATE TABLE cn_phases (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  accepted_at INTEGER,
  accepted_by TEXT,
  participants TEXT NOT NULL DEFAULT '',
  accept_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_cn_phases_project ON cn_phases(project_id, sort);

-- Hạng mục: khối lượng hiện hành (sau phát sinh) và gốc lúc khởi công; chi phí dự toán / 1 đơn vị
CREATE TABLE cn_tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id) ON DELETE CASCADE,
  phase_id TEXT NOT NULL REFERENCES cn_phases(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  qty_milli INTEGER NOT NULL,
  base_qty_milli INTEGER NOT NULL DEFAULT 0,
  unit_price INTEGER NOT NULL DEFAULT 0,
  labor_cost INTEGER NOT NULL DEFAULT 0,
  sub_cost INTEGER NOT NULL DEFAULT 0,
  other_cost INTEGER NOT NULL DEFAULT 0,
  plan_start TEXT NOT NULL,
  plan_end TEXT NOT NULL,
  crew_id TEXT REFERENCES cn_crews(id),
  origin TEXT NOT NULL DEFAULT 'base' CHECK (origin IN ('base','change')),
  change_id TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  UNIQUE (project_id, code)
);
CREATE INDEX idx_cn_tasks_project ON cn_tasks(project_id, sort);

CREATE TABLE cn_task_materials (
  task_id TEXT NOT NULL REFERENCES cn_tasks(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL REFERENCES cn_items(id),
  per_unit_milli INTEGER NOT NULL,
  std_unit_cost INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (task_id, item_id)
);

CREATE TABLE cn_milestones (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  phase_id TEXT REFERENCES cn_phases(id),
  due_day TEXT,
  sort INTEGER NOT NULL DEFAULT 0,
  billed_at INTEGER,
  billed_by TEXT,
  retention INTEGER NOT NULL DEFAULT 0,
  client_key TEXT UNIQUE
);
CREATE INDEX idx_cn_milestones_project ON cn_milestones(project_id, sort);

CREATE TABLE cn_project_events (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  kind TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_events_project ON cn_project_events(project_id, created_at);

-- Hiện trường
CREATE TABLE cn_progress (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  task_id TEXT NOT NULL REFERENCES cn_tasks(id),
  day TEXT NOT NULL,
  qty_milli INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_progress_task ON cn_progress(task_id, day);
CREATE INDEX idx_cn_progress_project ON cn_progress(project_id, day);

CREATE TABLE cn_diaries (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  day TEXT NOT NULL,
  weather TEXT NOT NULL DEFAULT '',
  headcount INTEGER NOT NULL DEFAULT 0,
  content TEXT NOT NULL,
  issues TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_diaries_project ON cn_diaries(project_id, day);

CREATE TABLE cn_photos (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  diary_id TEXT REFERENCES cn_diaries(id),
  task_id TEXT REFERENCES cn_tasks(id),
  file TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  caption TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_photos_project ON cn_photos(project_id, created_at);

-- Phát sinh: lines_json chép lại các dòng (tăng / giảm khối lượng, hạng mục mới) để duyệt rồi áp vào dự toán
CREATE TABLE cn_changes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  client_key TEXT UNIQUE,
  title TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  lines_json TEXT NOT NULL,
  value_delta INTEGER NOT NULL DEFAULT 0,
  cost_delta INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at INTEGER NOT NULL,
  decided_by TEXT,
  decided_at INTEGER,
  decide_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_cn_changes_project ON cn_changes(project_id, status);

-- Nhân công: một dòng = một người một ngày một công trình (một hạng mục); đơn giá công chốt lúc chấm
CREATE TABLE cn_attendance (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  task_id TEXT REFERENCES cn_tasks(id),
  worker_id TEXT NOT NULL REFERENCES cn_workers(id),
  day TEXT NOT NULL,
  units_milli INTEGER NOT NULL,
  wage INTEGER NOT NULL,
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  batch_key TEXT,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_att_project ON cn_attendance(project_id, day);
CREATE INDEX idx_cn_att_worker ON cn_attendance(worker_id, day);
CREATE INDEX idx_cn_att_batch ON cn_attendance(batch_key);

CREATE TABLE cn_wage_payments (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  worker_id TEXT NOT NULL REFERENCES cn_workers(id),
  amount INTEGER NOT NULL,
  method TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_wage_project ON cn_wage_payments(project_id);
CREATE INDEX idx_cn_wage_time ON cn_wage_payments(created_at);

-- Thầu phụ
CREATE TABLE cn_subcontracts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  client_key TEXT UNIQUE,
  partner TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  scope TEXT NOT NULL,
  task_id TEXT REFERENCES cn_tasks(id),
  value INTEGER NOT NULL,
  retention_bp INTEGER NOT NULL DEFAULT 0,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_subs_project ON cn_subcontracts(project_id);

CREATE TABLE cn_sub_accepts (
  id TEXT PRIMARY KEY,
  sub_id TEXT NOT NULL REFERENCES cn_subcontracts(id),
  day TEXT NOT NULL,
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_sub_accepts ON cn_sub_accepts(sub_id);

CREATE TABLE cn_sub_payments (
  id TEXT PRIMARY KEY,
  sub_id TEXT NOT NULL REFERENCES cn_subcontracts(id),
  amount INTEGER NOT NULL,
  method TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_sub_pay ON cn_sub_payments(sub_id);
CREATE INDEX idx_cn_sub_pay_time ON cn_sub_payments(created_at);

-- Chi phí khác của công trình (máy thi công, vận chuyển, chi phí chung): chi ngay, hủy có lý do
CREATE TABLE cn_expenses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  task_id TEXT REFERENCES cn_tasks(id),
  kind TEXT NOT NULL,
  payee TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL,
  method TEXT NOT NULL,
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  cancelled_at INTEGER,
  cancel_reason TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_exp_project ON cn_expenses(project_id);
CREATE INDEX idx_cn_exp_time ON cn_expenses(created_at);

-- Thu tiền chủ đầu tư (thu / hoàn)
CREATE TABLE cn_receipts (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES cn_projects(id),
  kind TEXT NOT NULL CHECK (kind IN ('payment','refund')),
  method TEXT NOT NULL,
  amount INTEGER NOT NULL,
  ref TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_receipts_project ON cn_receipts(project_id);
CREATE INDEX idx_cn_receipts_time ON cn_receipts(created_at);

-- Kho theo lô: không lô nào âm; xuất cho công trình / hạng mục theo lô nhập trước
CREATE TABLE cn_lots (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  item_id TEXT NOT NULL REFERENCES cn_items(id),
  qty_in_milli INTEGER NOT NULL,
  qty_left_milli INTEGER NOT NULL CHECK (qty_left_milli >= 0),
  unit_cost INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL CHECK (source IN ('purchase','opening','return')),
  supplier TEXT NOT NULL DEFAULT '',
  supplier_ref TEXT NOT NULL DEFAULT '',
  received_at INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT
);
CREATE INDEX idx_cn_lots_item ON cn_lots(item_id, qty_left_milli, received_at);

CREATE TABLE cn_moves (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES cn_items(id),
  lot_id TEXT NOT NULL REFERENCES cn_lots(id),
  kind TEXT NOT NULL CHECK (kind IN ('in','issue','return','scrap','count')),
  qty_milli INTEGER NOT NULL,
  unit_cost INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL DEFAULT 0,
  project_id TEXT REFERENCES cn_projects(id),
  task_id TEXT REFERENCES cn_tasks(id),
  reason TEXT NOT NULL DEFAULT '',
  client_key TEXT UNIQUE,
  user_id TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_cn_moves_item ON cn_moves(item_id, created_at);
CREATE INDEX idx_cn_moves_lot ON cn_moves(lot_id);
CREATE INDEX idx_cn_moves_project ON cn_moves(project_id, item_id);
CREATE INDEX idx_cn_moves_time ON cn_moves(created_at);

-- Ca quỹ & đối soát
CREATE TABLE cash_shifts (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  opening_cash INTEGER NOT NULL DEFAULT 0,
  counted_cash INTEGER,
  expected_cash INTEGER,
  summary_json TEXT,
  note TEXT NOT NULL DEFAULT '',
  opened_by TEXT,
  opened_at INTEGER NOT NULL,
  closed_by TEXT,
  closed_at INTEGER
);
CREATE INDEX idx_shifts_status ON cash_shifts(status, opened_at);
`,
  },
];
