/**
 * 项目管理助手系统 - 数据库模块
 * 使用 sql.js (纯JS + WASM) 实现 SQLite 数据库操作
 * 无需原生编译，兼容所有 Node.js / Electron 版本
 */

import initSqlJs from 'sql.js';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// sql.js WASM 文件路径（兼容开发环境和打包后环境）
const WASM_PATH = (() => {
  // 开发环境：从 node_modules 加载
  const devPath = path.join(__dirname, '..', 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
  if (fs.existsSync(devPath)) return devPath;

  // Electron 打包后：从 extraResources 复制到 resources 目录
  if (process.resourcesPath) {
    const packedPath = path.join(process.resourcesPath, 'sql-wasm.wasm');
    if (fs.existsSync(packedPath)) return packedPath;
  }

  // 最终回退
  return devPath;
})();

// ============================================================
// 表结构定义 (DDL)
// ============================================================

const CREATE_TABLES_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin', 'pm', 'member', 'viewer')),
  department TEXT,
  email TEXT,
  phone TEXT,
  avatar TEXT,
  is_active INTEGER DEFAULT 1,
  last_login_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'other' CHECK(type IN ('software', 'marketing', 'engineering', 'research', 'other')),
  status TEXT NOT NULL DEFAULT 'planning' CHECK(status IN ('planning', 'executing', 'monitoring', 'completed', 'archived')),
  description TEXT,
  client TEXT,
  priority TEXT CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
  start_date TEXT,
  end_date TEXT,
  budget REAL,
  manager_id TEXT REFERENCES users(id),
  team_members TEXT,
  risk_level TEXT CHECK(risk_level IN ('low', 'medium', 'high', 'critical')),
  created_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  assignee_id TEXT REFERENCES users(id),
  priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT DEFAULT 'todo' CHECK(status IN ('todo', 'in_progress', 'review', 'done', 'cancelled')),
  start_date TEXT,
  due_date TEXT,
  estimated_hours REAL,
  actual_hours REAL,
  progress INTEGER DEFAULT 0 CHECK(progress >= 0 AND progress <= 100),
  parent_task_id TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  sort_order INTEGER DEFAULT 0,
  tags TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS task_comments (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS milestones (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  due_date TEXT NOT NULL,
  actual_date TEXT,
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'completed', 'overdue')),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT DEFAULT 'other' CHECK(category IN ('requirement', 'design', 'meeting', 'report', 'contract', 'other')),
  file_name TEXT,
  file_path TEXT NOT NULL,
  file_size INTEGER,
  file_type TEXT,
  version INTEGER DEFAULT 1,
  uploaded_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS stakeholders (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT DEFAULT 'other' CHECK(role IN ('sponsor', 'customer', 'team_member', 'vendor', 'other')),
  organization TEXT,
  position TEXT,
  email TEXT,
  phone TEXT,
  influence TEXT CHECK(influence IN ('low', 'medium', 'high')),
  interest TEXT CHECK(interest IN ('low', 'medium', 'high')),
  communication_preference TEXT,
  notes TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS risks (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('schedule', 'cost', 'quality', 'scope', 'resource', 'external', 'other')),
  risk_level TEXT NOT NULL CHECK(risk_level IN ('low', 'medium', 'high', 'critical')),
  likelihood TEXT NOT NULL CHECK(likelihood IN ('rare', 'unlikely', 'possible', 'likely', 'almost_certain')),
  impact TEXT NOT NULL CHECK(impact IN ('insignificant', 'minor', 'moderate', 'major', 'catastrophic')),
  trigger TEXT,
  response_plan TEXT,
  owner_id TEXT REFERENCES users(id),
  due_date TEXT,
  status TEXT DEFAULT 'identified' CHECK(status IN ('identified', 'analyzing', 'mitigating', 'resolved', 'accepted', 'transferred')),
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_analyses (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK(type IN ('report', 'progress_alert', 'resource_optimization', 'risk_assessment')),
  title TEXT,
  content TEXT NOT NULL,
  model_used TEXT,
  provider TEXT,
  input_tokens INTEGER,
  output_tokens INTEGER,
  created_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'urgent')),
  status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'in_progress', 'completed', 'cancelled')),
  due_date TEXT,
  assignee_id TEXT REFERENCES users(id),
  completed_at TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  target_type TEXT CHECK(target_type IN ('project', 'task', 'risk', 'document', 'ai_analysis')),
  target_id TEXT,
  file_name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_size INTEGER,
  file_type TEXT,
  uploaded_by TEXT REFERENCES users(id),
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT,
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS operation_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id),
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  detail TEXT,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
`;

// ============================================================
// 索引定义
// ============================================================

const CREATE_INDEXES_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username);
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_code ON projects(code);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_manager ON projects(manager_id);
CREATE INDEX IF NOT EXISTS idx_projects_type ON projects(type);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_task_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_comments_task ON task_comments(task_id);
CREATE INDEX IF NOT EXISTS idx_milestones_project ON milestones(project_id);
CREATE INDEX IF NOT EXISTS idx_milestones_due ON milestones(due_date);
CREATE INDEX IF NOT EXISTS idx_documents_project ON documents(project_id);
CREATE INDEX IF NOT EXISTS idx_documents_category ON documents(category);
CREATE INDEX IF NOT EXISTS idx_stakeholders_project ON stakeholders(project_id);
CREATE INDEX IF NOT EXISTS idx_risks_project ON risks(project_id);
CREATE INDEX IF NOT EXISTS idx_risks_level ON risks(risk_level);
CREATE INDEX IF NOT EXISTS idx_risks_status ON risks(status);
CREATE INDEX IF NOT EXISTS idx_ai_analyses_project ON ai_analyses(project_id);
CREATE INDEX IF NOT EXISTS idx_todos_project ON todos(project_id);
CREATE INDEX IF NOT EXISTS idx_todos_assignee ON todos(assignee_id);
CREATE INDEX IF NOT EXISTS idx_todos_status ON todos(status);
CREATE INDEX IF NOT EXISTS idx_logs_user ON operation_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_logs_action ON operation_logs(action);
CREATE INDEX IF NOT EXISTS idx_logs_created ON operation_logs(created_at);
`;

// ============================================================
// sql.js 辅助函数
// ============================================================

/**
 * 执行查询并返回第一行结果（类似 better-sqlite3 的 .get()）
 */
function dbGet(db, sql, params = []) {
  try {
    // sql.js 不接受 undefined，统一转为 null
    const safeParams = (params || []).map(p => p === undefined ? null : p);
    const stmt = db.prepare(sql);
    if (safeParams.length > 0) {
      stmt.bind(safeParams);
    }
    if (stmt.step()) {
      const row = stmt.getAsObject();
      stmt.free();
      return row;
    }
    stmt.free();
    return null;
  } catch (err) {
    throw new Error(`dbGet 失败 [${sql}]: ${err?.message || err?.toString?.() || String(err)}`);
  }
}

/**
 * 执行查询并返回所有行（类似 better-sqlite3 的 .all()）
 */
function dbAll(db, sql, params = []) {
  try {
    // sql.js 不接受 undefined，统一转为 null
    const safeParams = (params || []).map(p => p === undefined ? null : p);
    const stmt = db.prepare(sql);
    if (safeParams.length > 0) {
      stmt.bind(safeParams);
    }
    const rows = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject());
    }
    stmt.free();
    return rows;
  } catch (err) {
    throw new Error(`dbAll 失败 [${sql}]: ${err?.message || err?.toString?.() || String(err)}`);
  }
}

/**
 * 执行写操作并返回 { changes } （类似 better-sqlite3 的 .run()）
 */
function dbRun(db, sql, params = []) {
  try {
    // sql.js 不接受 undefined，统一转为 null
    const safeParams = (params || []).map(p => p === undefined ? null : p);
    if (safeParams.length > 0) {
      db.run(sql, safeParams);
    } else {
      db.run(sql);
    }
    return { changes: db.getRowsModified() };
  } catch (err) {
    throw new Error(`dbRun 失败 [${sql}]: ${err?.message || err?.toString?.() || String(err)}`);
  }
}

/**
 * 将数据库保存到文件
 */
function saveDb(db, dbPath) {
  const data = db.export();
  const buffer = Buffer.from(data);
  fs.writeFileSync(dbPath, buffer);
}

// ============================================================
// 默认数据初始化
// ============================================================

function initDefaultData(db) {
  const adminExists = dbGet(db, 'SELECT id FROM users WHERE username = ?', ['admin']);

  if (!adminExists) {
    const adminId = crypto.randomUUID();
    const passwordHash = bcrypt.hashSync('admin123', 10);
    const now = new Date().toISOString();

    dbRun(db, `
      INSERT INTO users (id, username, password_hash, display_name, role, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `, [adminId, 'admin', passwordHash, '系统管理员', 'admin', now, now]);

    console.log('[Database] 默认管理员账户已创建 (admin / admin123)');
  }

  const defaultSettings = [
    ['system_name', '项目管理助手系统'],
    ['system_version', '1.0.0'],
    ['default_project_type', 'software'],
    ['default_task_priority', 'medium'],
    ['ai_provider', ''],
    ['ai_model', ''],
    ['ai_api_key', ''],
    ['ai_max_tokens', '4096'],
    ['theme', 'light'],
    ['language', 'zh-CN'],
    ['items_per_page', '20'],
    ['enable_notifications', 'true'],
    ['auto_backup', 'true'],
    ['backup_interval_hours', '24'],
  ];

  for (const [key, value] of defaultSettings) {
    dbRun(db, `INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))`, [key, value]);
  }

  console.log('[Database] 系统默认设置已初始化');
}

// ============================================================
// 数据库初始化（异步）
// ============================================================

/**
 * 初始化数据库
 * @param {import('electron').App} app - Electron app 实例
 * @returns {Promise<SqlJs.Database>} sql.js 数据库实例
 */
export async function initDatabase(app) {
  const userDataPath = app.getPath('userData');
  const dbDir = path.join(userDataPath, 'pm-assistant-system');

  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const dbPath = path.join(dbDir, 'pm-assistant.db');
  console.log(`[Database] 数据库路径: ${dbPath}`);

  // 初始化 sql.js
  let wasmBinary = null;
  if (fs.existsSync(WASM_PATH)) {
    wasmBinary = fs.readFileSync(WASM_PATH);
  }

  const SQL = await initSqlJs({
    locateFile: () => WASM_PATH
  });

  let db;

  // 如果数据库文件已存在，从文件加载
  if (fs.existsSync(dbPath)) {
    const fileBuffer = fs.readFileSync(dbPath);
    db = new SQL.Database(fileBuffer);
    console.log('[Database] 从已有文件加载数据库');
  } else {
    db = new SQL.Database();
    console.log('[Database] 创建新数据库');
  }

  // 启用外键约束
  db.run('PRAGMA foreign_keys = ON;');

  // 创建所有表
  db.run(CREATE_TABLES_SQL);
  console.log('[Database] 数据表创建完成');

  // 数据库迁移：兼容旧数据库结构
  try {
    const cols = dbAll(db, "PRAGMA table_info(operation_logs)");
    const colNames = cols.map(c => c.name);
    if (!colNames.includes('updated_at')) {
      db.run('ALTER TABLE operation_logs ADD COLUMN updated_at TEXT');
      console.log('[Database] 迁移：operation_logs 表添加 updated_at 列');
    }
  } catch (e) {
    console.error('[Database] 迁移失败:', e?.message || e);
  }

  // 创建所有索引
  db.run(CREATE_INDEXES_SQL);
  console.log('[Database] 索引创建完成');

  // 初始化默认数据
  initDefaultData(db);

  // 保存到文件
  saveDb(db, dbPath);

  console.log('[Database] 数据库初始化完成');
  return db;
}

/**
 * 保存数据库到文件
 * @param {SqlJs.Database} db
 * @param {import('electron').App} app
 */
export function persistDatabase(db, app) {
  const userDataPath = app.getPath('userData');
  const dbPath = path.join(userDataPath, 'pm-assistant-system', 'pm-assistant.db');
  saveDb(db, dbPath);
}

// ============================================================
// 项目编号生成
// ============================================================

export function generateProjectCode(db) {
  const today = new Date();
  const dateStr = today.getFullYear().toString() +
    String(today.getMonth() + 1).padStart(2, '0') +
    String(today.getDate()).padStart(2, '0');
  const prefix = `PM-${dateStr}-`;

  const row = dbGet(db, `SELECT code FROM projects WHERE code LIKE ? ORDER BY code DESC LIMIT 1`, [`${prefix}%`]);

  let seq = 1;
  if (row) {
    const parts = row.code.split('-');
    const lastNum = parseInt(parts[parts.length - 1], 10);
    seq = isNaN(lastNum) ? 1 : lastNum + 1;
  }

  return `${prefix}${String(seq).padStart(3, '0')}`;
}

// ============================================================
// 通用 CRUD 操作
// ============================================================

export function createRecord(db, table, data) {
  const id = data.id || crypto.randomUUID();
  const now = new Date().toISOString();

  const record = { id, ...data };
  if (!record.created_at) record.created_at = now;
  if (!record.updated_at) record.updated_at = now;

  const columns = Object.keys(record);
  const placeholders = columns.map(() => '?').join(', ');
  // sql.js 不接受 undefined，必须转为 null
  const values = columns.map((col) => record[col] === undefined ? null : record[col]);

  dbRun(db, `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders})`, values);

  return id;
}

export function getById(db, table, id) {
  return dbGet(db, `SELECT * FROM ${table} WHERE id = ?`, [id]);
}

export function getList(db, table, filters = {}) {
  const conditions = [];
  const params = [];

  if (filters.project_id) {
    conditions.push(`${table}.project_id = ?`);
    params.push(filters.project_id);
  }

  if (filters.status) {
    conditions.push(`${table}.status = ?`);
    params.push(filters.status);
  }

  if (filters.keyword) {
    const keyword = `%${filters.keyword}%`;
    if (table === 'tasks' || table === 'todos') {
      conditions.push(`${table}.title LIKE ?`);
    } else if (table === 'users') {
      conditions.push(`(${table}.username LIKE ? OR ${table}.display_name LIKE ?)`);
      params.push(keyword, keyword);
    } else {
      conditions.push(`${table}.name LIKE ?`);
    }
    params.push(keyword);
  }

  // 支持 role 筛选（用户列表）
  if (filters.role) {
    conditions.push(`${table}.role = ?`);
    params.push(filters.role);
  }

  // 支持 priority 筛选
  if (filters.priority) {
    conditions.push(`${table}.priority = ?`);
    params.push(filters.priority);
  }

  // 支持 assignee_id 筛选
  if (filters.assignee_id) {
    conditions.push(`${table}.assignee_id = ?`);
    params.push(filters.assignee_id);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const totalRow = dbGet(db, `SELECT COUNT(*) as count FROM ${table} ${whereClause}`, params);
  const total = totalRow ? totalRow.count : 0;

  const page = Math.max(1, parseInt(filters._page, 10) || 1);
  const limit = Math.max(1, Math.min(100, parseInt(filters._limit, 10) || 20));
  const offset = (page - 1) * limit;

  const list = dbAll(db, `SELECT * FROM ${table} ${whereClause} ORDER BY ${table}.created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

  return {
    list,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

export function updateRecord(db, table, id, data) {
  const updateData = { ...data, updated_at: new Date().toISOString() };
  delete updateData.id;

  // 过滤掉内部字段（以 _ 开头的）和自动管理的字段
  delete updateData._userId;
  delete updateData.created_at;

  // 将 camelCase key 转回 snake_case（数据库列名）
  const camelToSnake = (str) => str.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
  const entries = Object.entries(updateData).map(([k, v]) => [camelToSnake(k), v]);
  const columns = entries.map(([k]) => k);
  const values = entries.map(([, v]) => v);

  if (columns.length === 0) return false;

  const setClause = columns.map((col) => `${col} = ?`).join(', ');

  const result = dbRun(db, `UPDATE ${table} SET ${setClause} WHERE id = ?`, [...values, id]);
  return result.changes > 0;
}

export function deleteRecord(db, table, id) {
  const result = dbRun(db, `DELETE FROM ${table} WHERE id = ?`, [id]);
  return result.changes > 0;
}

export function getCount(db, table, where, params = []) {
  const sql = where
    ? `SELECT COUNT(*) as count FROM ${table} WHERE ${where}`
    : `SELECT COUNT(*) as count FROM ${table}`;
  const row = dbGet(db, sql, params);
  return row ? row.count : 0;
}

export function getStatistics(db) {
  const totalProjects = getCount(db, 'projects');
  const totalTasks = getCount(db, 'tasks');
  const totalUsers = getCount(db, 'users', 'is_active = 1');
  const totalDocuments = getCount(db, 'documents');
  const totalRisks = getCount(db, 'risks');
  const totalTodos = getCount(db, 'todos');

  const projectsByStatus = dbAll(db, `SELECT status, COUNT(*) as count FROM projects GROUP BY status`);
  const tasksByStatus = dbAll(db, `SELECT status, COUNT(*) as count FROM tasks GROUP BY status`);
  const tasksByPriority = dbAll(db, `SELECT priority, COUNT(*) as count FROM tasks GROUP BY priority`);
  const risksByLevel = dbAll(db, `SELECT risk_level, COUNT(*) as count FROM risks GROUP BY risk_level`);

  const upcomingRow = dbGet(db, `SELECT COUNT(*) as count FROM tasks WHERE status NOT IN ('done', 'cancelled') AND due_date IS NOT NULL AND due_date <= date('now', '+7 days') AND due_date >= date('now')`);
  const overdueRow = dbGet(db, `SELECT COUNT(*) as count FROM tasks WHERE status NOT IN ('done', 'cancelled') AND due_date IS NOT NULL AND due_date < date('now')`);
  const upcomingMilestonesRow = dbGet(db, `SELECT COUNT(*) as count FROM milestones WHERE status = 'pending' AND due_date <= date('now', '+7 days') AND due_date >= date('now')`);
  const overdueMilestonesRow = dbGet(db, `SELECT COUNT(*) as count FROM milestones WHERE status = 'pending' AND due_date < date('now')`);

  const recentActivities = dbAll(db, `SELECT ol.*, u.display_name, u.username FROM operation_logs ol LEFT JOIN users u ON ol.user_id = u.id ORDER BY ol.created_at DESC LIMIT 10`);
  const todosByStatus = dbAll(db, `SELECT status, COUNT(*) as count FROM todos GROUP BY status`);

  return {
    overview: { totalProjects, totalTasks, totalUsers, totalDocuments, totalRisks, totalTodos },
    projectsByStatus: formatGroupResult(projectsByStatus, 'status'),
    tasksByStatus: formatGroupResult(tasksByStatus, 'status'),
    tasksByPriority: formatGroupResult(tasksByPriority, 'priority'),
    risksByLevel: formatGroupResult(risksByLevel, 'risk_level'),
    todosByStatus: formatGroupResult(todosByStatus, 'status'),
    alerts: {
      upcomingTasks: upcomingRow ? upcomingRow.count : 0,
      overdueTasks: overdueRow ? overdueRow.count : 0,
      upcomingMilestones: upcomingMilestonesRow ? upcomingMilestonesRow.count : 0,
      overdueMilestones: overdueMilestonesRow ? overdueMilestonesRow.count : 0,
    },
    recentActivities,
  };
}

function formatGroupResult(rows, keyField) {
  const result = {};
  for (const row of rows) {
    result[row[keyField]] = row.count;
  }
  return result;
}

// 导出辅助函数供 main.mjs 使用
export { dbGet, dbAll, dbRun, saveDb };
