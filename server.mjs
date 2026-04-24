/**
 * 项目管理助手系统 - 独立 HTTP 服务器
 * 支持 LAN 多用户访问，无需 Electron
 * ESM 模块
 */

import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import os from 'os';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import CryptoJS from 'crypto-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// MIME 类型映射（模块级常量）
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.eot': 'application/vnd.ms-fontobject',
  '.map': 'application/json',
  '.wasm': 'application/wasm',
};

// ============================================================
// Mock Electron app 对象（用于 database.mjs 和 ai-service.mjs）
// ============================================================

// 基准目录：始终使用 server.mjs 所在目录
const BASE_DIR = __dirname;

const mockApp = {
  getPath(name) {
    if (name === 'userData') {
      return path.join(BASE_DIR, 'data');
    }
    return BASE_DIR;
  }
};

// ============================================================
// 导入数据库和 AI 服务模块
// ============================================================

import { initDatabase, generateProjectCode, createRecord, getById, getList, updateRecord, deleteRecord, getCount, getStatistics, persistDatabase, dbGet, dbAll, dbRun } from './electron/database.mjs';
import { AIService } from './electron/ai-service.mjs';

// ============================================================
// 全局变量
// ============================================================

let db = null;
let aiService = null;

// ============================================================
// Token 会话管理（简单 token store）
// ============================================================

const tokenStore = new Map(); // token -> { userId, createdAt }

function generateToken(userId) {
  const token = CryptoJS.MD5(`${userId}:${Date.now()}:${crypto.randomUUID()}`).toString();
  tokenStore.set(token, { userId, createdAt: Date.now() });
  return token;
}

function verifyToken(token) {
  if (!token) return null;
  const session = tokenStore.get(token);
  if (!session) return null;
  return session.userId;
}

function removeToken(token) {
  if (token) tokenStore.delete(token);
}

// ============================================================
// 辅助函数（从 main.mjs 复制）
// ============================================================

function addLog(userId, action, targetType, targetId, detail) {
  try {
    createRecord(db, 'operation_logs', {
      user_id: userId || null,
      action,
      target_type: targetType || null,
      target_id: targetId || null,
      detail: detail || null,
    });
  } catch (err) {
    console.error('[Log] 记录日志失败:', err.message);
  }
}

function snakeToCamel(str) {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

function normalizeData(data) {
  if (!data || typeof data !== 'object') return data;
  const result = {};
  for (const [key, value] of Object.entries(data)) {
    if (key.startsWith('_')) {
      result[key] = value;
    } else {
      result[snakeToCamel(key)] = value;
    }
  }
  return result;
}

/**
 * HTTP handler 包装器（等同于 main.mjs 的 wrapHandler）
 */
function wrapHandler(fn) {
  return async (data, userId) => {
    try {
      const normalizedData = normalizeData(data);
      if (normalizedData && typeof normalizedData === 'object') {
        if (userId && !normalizedData._userId) {
          normalizedData._userId = userId;
        }
      }
      const result = await fn(normalizedData);
      // 每次操作后自动持久化数据库到文件
      if (db) {
        try { persistDatabase(db, mockApp); } catch (e) { /* ignore */ }
      }
      return result;
    } catch (err) {
      const errMsg = err?.message || err?.toString?.() || String(err) || '未知错误';
      console.error(`[HTTP Error] ${errMsg}`, err);
      return { _error: true, message: errMsg };
    }
  };
}

// ============================================================
// 所有 Handler 实现（从 main.mjs 复制并适配）
// ============================================================

// --- auth 模块 ---

const authHandlers = {
  login: wrapHandler(async (data) => {
    const { username, password } = data;
    if (!username || !password) {
      throw new Error('用户名和密码不能为空');
    }

    const user = dbGet(db, 'SELECT * FROM users WHERE username = ? AND is_active = 1', [username]);
    if (!user) {
      throw new Error('用户名或密码错误');
    }

    const valid = bcrypt.compareSync(password, user.password_hash);
    if (!valid) {
      throw new Error('用户名或密码错误');
    }

    const now = new Date().toISOString();
    dbRun(db, 'UPDATE users SET last_login_at = ? WHERE id = ?', [now, user.id]);

    addLog(user.id, 'login', 'user', user.id, `用户 ${user.username} 登录`);

    const token = generateToken(user.id);
    const { password_hash, ...userInfo } = user;

    return { user: userInfo, token };
  }),

  restoreSession: wrapHandler(async (data) => {
    const token = data?.token;
    if (!token) return null;

    try {
      const userId = verifyToken(token);
      if (!userId) return null;

      const user = getById(db, 'users', userId);
      if (!user || !user.is_active) return null;

      const { password_hash, ...userInfo } = user;
      return { user: userInfo };
    } catch (e) {
      return null;
    }
  }),

  register: wrapHandler(async (data) => {
    const { username, password, displayName, role, department, email, phone } = data;
    const currentUserId = data._userId;

    if (!currentUserId) {
      throw new Error('未登录');
    }

    const currentUser = getById(db, 'users', currentUserId);
    if (!currentUser || currentUser.role !== 'admin') {
      throw new Error('仅管理员可创建用户');
    }

    if (!username || !password) {
      throw new Error('用户名和密码不能为空');
    }

    const existing = dbGet(db, 'SELECT id FROM users WHERE username = ?', [username]);
    if (existing) {
      throw new Error('用户名已存在');
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const id = createRecord(db, 'users', {
      username,
      password_hash: passwordHash,
      display_name: displayName || username,
      role: role || 'member',
      department: department || null,
      email: email || null,
      phone: phone || null,
      is_active: 1,
    });

    addLog(currentUserId, 'register', 'user', id, `创建用户 ${username}`);

    return { id, message: '用户创建成功' };
  }),

  changePassword: wrapHandler(async (data) => {
    const { userId, oldPassword, newPassword } = data;

    if (!userId || !oldPassword || !newPassword) {
      throw new Error('参数不完整');
    }

    const user = getById(db, 'users', userId);
    if (!user) {
      throw new Error('用户不存在');
    }

    const valid = bcrypt.compareSync(oldPassword, user.password_hash);
    if (!valid) {
      throw new Error('原密码错误');
    }

    const newPasswordHash = bcrypt.hashSync(newPassword, 10);
    updateRecord(db, 'users', userId, { password_hash: newPasswordHash });

    addLog(userId, 'change_password', 'user', userId, '用户修改密码');

    return { message: '密码修改成功' };
  }),

  getCurrentUser: wrapHandler(async (data) => {
    const userId = data?.userId;
    if (!userId) {
      throw new Error('未登录');
    }

    const user = getById(db, 'users', userId);
    if (!user) {
      throw new Error('用户不存在');
    }

    const { password_hash, ...userInfo } = user;
    return userInfo;
  }),

  getUserList: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.keyword) {
      conditions.push('(username LIKE ? OR display_name LIKE ?)');
      params.push(`%${data.keyword}%`, `%${data.keyword}%`);
    }

    if (data.role) {
      conditions.push('role = ?');
      params.push(data.role);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM users ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const list = dbAll(db, `SELECT id, username, display_name, role, department, email, phone, avatar, is_active, last_login_at, created_at, updated_at FROM users ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  updateUser: wrapHandler(async (data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('用户ID不能为空');
    }

    delete updateData.password_hash;
    delete updateData.password;

    const success = updateRecord(db, 'users', id, updateData);
    if (!success) {
      throw new Error('用户不存在或更新失败');
    }

    addLog(data._userId, 'update_user', 'user', id, `更新用户信息 ${id}`);

    return { message: '用户信息更新成功' };
  }),

  deleteUser: wrapHandler(async (data) => {
    const { id } = data;
    const currentUserId = data._userId;

    if (!id) {
      throw new Error('用户ID不能为空');
    }

    const user = getById(db, 'users', id);
    if (!user) {
      throw new Error('用户不存在');
    }

    if (user.role === 'admin') {
      const adminCount = getCount(db, 'users', "role = 'admin'");
      if (adminCount <= 1) {
        throw new Error('不能删除最后一个管理员账户');
      }
    }

    const success = deleteRecord(db, 'users', id);
    if (!success) {
      throw new Error('删除用户失败');
    }

    addLog(currentUserId, 'delete_user', 'user', id, `删除用户 ${user.username}`);

    return { message: '用户删除成功' };
  }),

  logout: wrapHandler(async (data) => {
    const userId = data?.userId;
    if (userId) {
      addLog(userId, 'logout', 'user', userId, '用户登出');
    }
    return { message: '已登出' };
  }),
};

// --- projects 模块 ---

const projectHandlers = {
  create: wrapHandler(async (data) => {
    const { name, type, status, description, client, priority, startDate, endDate, budget, managerId, teamMembers, riskLevel } = data;
    const createdBy = data._userId;

    if (!name) {
      throw new Error('项目名称不能为空');
    }

    const code = generateProjectCode(db);
    const id = createRecord(db, 'projects', {
      code,
      name,
      type: type || 'other',
      status: status || 'planning',
      description: description || null,
      client: client || null,
      priority: priority || null,
      start_date: startDate || null,
      end_date: endDate || null,
      budget: budget || null,
      manager_id: managerId || null,
      team_members: teamMembers ? JSON.stringify(teamMembers) : null,
      risk_level: riskLevel || null,
      created_by: createdBy,
    });

    addLog(createdBy, 'create_project', 'project', id, `创建项目 ${name} (${code})`);

    return { id, code };
  }),

  getById: wrapHandler(async (data) => {
    const project = getById(db, 'projects', data.id);
    if (!project) {
      throw new Error('项目不存在');
    }

    const currentUserId = data._userId;
    if (currentUserId) {
      const currentUser = getById(db, 'users', currentUserId);
      if (currentUser && currentUser.role !== 'admin') {
        const isMember = project.created_by === currentUserId
          || project.manager_id === currentUserId
          || (project.team_members && (
            project.team_members.includes(currentUserId)
            || project.team_members.includes(`"${currentUserId}"`)
          ));
        if (!isMember) {
          throw new Error('无权访问该项目');
        }
      }
    }

    if (project.team_members) {
      try {
        project.team_members = JSON.parse(project.team_members);
      } catch {
        project.team_members = [];
      }
    }

    if (project.manager_id) {
      const manager = getById(db, 'users', project.manager_id);
      if (manager) {
        const { password_hash, ...managerInfo } = manager;
        project.manager = managerInfo;
      }
    }

    return project;
  }),

  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    const currentUserId = data._userId;
    if (currentUserId) {
      const currentUser = getById(db, 'users', currentUserId);
      if (currentUser && currentUser.role !== 'admin') {
        conditions.push(`(
          p.created_by = ? OR p.manager_id = ?
          OR p.team_members LIKE ? OR p.team_members LIKE ? OR p.team_members LIKE ?
        )`);
        params.push(currentUserId, currentUserId,
          `%"${currentUserId}"%`, `"${currentUserId}",%`, `%,${currentUserId}"%`);
      }
    }

    if (data.type) {
      conditions.push('p.type = ?');
      params.push(data.type);
    }

    if (data.status) {
      conditions.push('p.status = ?');
      params.push(data.status);
    }

    if (data.keyword) {
      conditions.push('(p.name LIKE ? OR p.code LIKE ? OR p.description LIKE ?)');
      params.push(`%${data.keyword}%`, `%${data.keyword}%`, `%${data.keyword}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM projects p ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const list = dbAll(db, `SELECT p.* FROM projects p ${whereClause} ORDER BY p.created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

    if (list.length > 0) {
      const projectIds = list.map(p => p.id);
      const placeholders = projectIds.map(() => '?').join(',');
      const stats = dbAll(db, `
        SELECT project_id,
          COUNT(*) as total,
          SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) as completed,
          SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as in_progress
        FROM tasks
        WHERE project_id IN (${placeholders})
        GROUP BY project_id
      `, projectIds);

      const statsMap = {};
      for (const s of stats) {
        statsMap[s.project_id] = { total: s.total, completed: s.completed, in_progress: s.in_progress };
      }
      for (const p of list) {
        p.task_stats = statsMap[p.id] || { total: 0, completed: 0, in_progress: 0 };
      }
    }

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  update: wrapHandler(async (data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('项目ID不能为空');
    }

    const fieldMap = {
      name: 'name',
      type: 'type',
      status: 'status',
      description: 'description',
      client: 'client',
      priority: 'priority',
      startDate: 'start_date',
      endDate: 'end_date',
      budget: 'budget',
      managerId: 'manager_id',
      teamMembers: 'team_members',
      riskLevel: 'risk_level',
    };

    const dbData = {};
    for (const [key, col] of Object.entries(fieldMap)) {
      if (updateData[key] !== undefined) {
        dbData[col] = updateData[key];
      }
    }

    if (dbData.team_members && Array.isArray(dbData.team_members)) {
      dbData.team_members = JSON.stringify(dbData.team_members);
    }

    const success = updateRecord(db, 'projects', id, dbData);
    if (!success) {
      throw new Error('项目不存在或更新失败');
    }

    addLog(data._userId, 'update_project', 'project', id, `更新项目 ${id}`);

    return { message: '项目更新成功' };
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('项目ID不能为空');
    }

    const success = deleteRecord(db, 'projects', id);
    if (!success) {
      throw new Error('项目不存在或删除失败');
    }

    addLog(data._userId, 'delete_project', 'project', id, `删除项目 ${id}`);

    return { message: '项目删除成功' };
  }),

  getStatistics: wrapHandler(async (data = {}) => {
    const projectId = data?.projectId;

    if (projectId) {
      const project = getById(db, 'projects', projectId);
      if (!project) {
        throw new Error('项目不存在');
      }

      const totalTasks = getCount(db, 'tasks', 'project_id = ?', [projectId]);
      const completedTasks = getCount(db, 'tasks', "project_id = ? AND status = 'done'", [projectId]);
      const inProgressTasks = getCount(db, 'tasks', "project_id = ? AND status = 'in_progress'", [projectId]);
      const totalMilestones = getCount(db, 'milestones', 'project_id = ?', [projectId]);
      const completedMilestones = getCount(db, 'milestones', "project_id = ? AND status = 'completed'", [projectId]);
      const totalRisks = getCount(db, 'risks', 'project_id = ?', [projectId]);
      const highRisks = getCount(db, 'risks', "project_id = ? AND risk_level IN ('high', 'critical')", [projectId]);
      const totalDocuments = getCount(db, 'documents', 'project_id = ?', [projectId]);
      const totalStakeholders = getCount(db, 'stakeholders', 'project_id = ?', [projectId]);
      const totalTodos = getCount(db, 'todos', 'project_id = ?', [projectId]);
      const completedTodos = getCount(db, 'todos', "project_id = ? AND status = 'completed'", [projectId]);

      const tasksByStatus = dbAll(db, `
        SELECT status, COUNT(*) as count FROM tasks WHERE project_id = ? GROUP BY status
      `, [projectId]);

      const tasksByPriority = dbAll(db, `
        SELECT priority, COUNT(*) as count FROM tasks WHERE project_id = ? GROUP BY priority
      `, [projectId]);

      return {
        project,
        tasks: {
          total: totalTasks,
          completed: completedTasks,
          inProgress: inProgressTasks,
          byStatus: tasksByStatus,
          byPriority: tasksByPriority,
          completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
        },
        milestones: {
          total: totalMilestones,
          completed: completedMilestones,
          completionRate: totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : 0,
        },
        risks: {
          total: totalRisks,
          high: highRisks,
        },
        documents: { total: totalDocuments },
        stakeholders: { total: totalStakeholders },
        todos: {
          total: totalTodos,
          completed: completedTodos,
          completionRate: totalTodos > 0 ? Math.round((completedTodos / totalTodos) * 100) : 0,
        },
      };
    } else {
      const totalProjects = getCount(db, 'projects');
      const totalTasks = getCount(db, 'tasks');
      const totalRisks = getCount(db, 'risks');
      const totalTodos = getCount(db, 'todos');

      const statusRows = dbAll(db, `
        SELECT status, COUNT(*) as count FROM projects GROUP BY status
      `);
      const statusDistribution = {};
      for (const row of statusRows) {
        statusDistribution[row.status] = row.count;
      }

      return {
        totalProjects,
        totalTasks,
        totalRisks,
        totalTodos,
        statusDistribution,
      };
    }
  }),
};

// --- tasks 模块 ---

const taskHandlers = {
  create: wrapHandler(async (data) => {
    const { projectId, title, description, assigneeId, priority, status, startDate, dueDate, estimatedHours, actualHours, progress, parentTaskId, sortOrder, tags } = data;
    const createdBy = data._userId;

    if (!projectId || !title) {
      throw new Error('项目ID和任务标题不能为空');
    }

    const id = createRecord(db, 'tasks', {
      project_id: projectId,
      title,
      description: description || null,
      assignee_id: assigneeId || null,
      priority: priority || 'medium',
      status: status || 'todo',
      start_date: startDate || null,
      due_date: dueDate || null,
      estimated_hours: estimatedHours || null,
      actual_hours: actualHours || null,
      progress: progress || 0,
      parent_task_id: parentTaskId || null,
      sort_order: sortOrder || 0,
      tags: tags ? JSON.stringify(tags) : null,
      created_by: createdBy,
    });

    addLog(createdBy, 'create_task', 'task', id, `创建任务 ${title}`);

    return { id };
  }),

  getById: wrapHandler(async (data) => {
    const task = getById(db, 'tasks', data.id);
    if (!task) {
      throw new Error('任务不存在');
    }

    if (task.tags) {
      try {
        task.tags = JSON.parse(task.tags);
      } catch {
        task.tags = [];
      }
    }

    if (task.assignee_id) {
      const assignee = getById(db, 'users', task.assignee_id);
      if (assignee) {
        const { password_hash, ...assigneeInfo } = assignee;
        task.assignee = assigneeInfo;
      }
    }

    task.subtasks = dbAll(db, 'SELECT * FROM tasks WHERE parent_task_id = ? ORDER BY sort_order', [task.id]);

    return task;
  }),

  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.projectId) {
      conditions.push('project_id = ?');
      params.push(data.projectId);
    }

    if (data.status) {
      conditions.push('status = ?');
      params.push(data.status);
    }

    if (data.assigneeId) {
      conditions.push('assignee_id = ?');
      params.push(data.assigneeId);
    }

    if (data.priority) {
      conditions.push('priority = ?');
      params.push(data.priority);
    }

    if (data.keyword) {
      conditions.push('(title LIKE ? OR description LIKE ?)');
      params.push(`%${data.keyword}%`, `%${data.keyword}%`);
    }

    if (data.parentOnly) {
      conditions.push('parent_task_id IS NULL');
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM tasks ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const fromClause = `FROM tasks t LEFT JOIN users u ON t.assignee_id = u.id`;
    const list = dbAll(db, `
      SELECT t.*, u.display_name as assignee_name, u.username as assignee
      ${fromClause}
      ${whereClause}
      ORDER BY t.sort_order ASC, t.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, limit, offset]);

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  update: wrapHandler(async (data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('任务ID不能为空');
    }

    const fieldMap = {
      title: 'title',
      description: 'description',
      assigneeId: 'assignee_id',
      priority: 'priority',
      status: 'status',
      startDate: 'start_date',
      dueDate: 'due_date',
      estimatedHours: 'estimated_hours',
      actualHours: 'actual_hours',
      progress: 'progress',
      parentTaskId: 'parent_task_id',
      sortOrder: 'sort_order',
      tags: 'tags',
    };

    const dbData = {};
    for (const [key, col] of Object.entries(fieldMap)) {
      if (updateData[key] !== undefined) {
        dbData[col] = updateData[key];
      }
    }

    if (dbData.tags && Array.isArray(dbData.tags)) {
      dbData.tags = JSON.stringify(dbData.tags);
    }

    const success = updateRecord(db, 'tasks', id, dbData);
    if (!success) {
      throw new Error('任务不存在或更新失败');
    }

    addLog(data._userId, 'update_task', 'task', id, `更新任务 ${id}`);

    return { message: '任务更新成功' };
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('任务ID不能为空');
    }

    const success = deleteRecord(db, 'tasks', id);
    if (!success) {
      throw new Error('任务不存在或删除失败');
    }

    addLog(data._userId, 'delete_task', 'task', id, `删除任务 ${id}`);

    return { message: '任务删除成功' };
  }),

  updateStatus: wrapHandler(async (data) => {
    const { id, status } = data;
    if (!id || !status) {
      throw new Error('任务ID和状态不能为空');
    }

    const validStatuses = ['todo', 'in_progress', 'review', 'done', 'cancelled'];
    if (!validStatuses.includes(status)) {
      throw new Error(`无效的任务状态: ${status}`);
    }

    const updateData = { status };
    if (status === 'done') {
      updateData.progress = 100;
    }

    const success = updateRecord(db, 'tasks', id, updateData);
    if (!success) {
      throw new Error('任务不存在或更新失败');
    }

    addLog(data._userId, 'update_task_status', 'task', id, `任务 ${id} 状态变更为 ${status}`);

    return { message: '任务状态更新成功' };
  }),

  getKanbanData: wrapHandler(async (data) => {
    const projectId = data?.projectId;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }

    const statuses = ['todo', 'in_progress', 'review', 'done'];
    const kanban = {};

    for (const status of statuses) {
      const tasks = dbAll(db, `
        SELECT t.*,
          u.display_name as assignee_name, u.username as assignee_username
        FROM tasks t
        LEFT JOIN users u ON t.assignee_id = u.id
        WHERE t.project_id = ? AND t.status = ? AND t.parent_task_id IS NULL
        ORDER BY t.sort_order ASC, t.created_at DESC
      `, [projectId, status]);

      for (const task of tasks) {
        if (task.tags) {
          try { task.tags = JSON.parse(task.tags); } catch { task.tags = []; }
        }
      }

      kanban[status] = tasks;
    }

    return kanban;
  }),

  getGanttData: wrapHandler(async (data) => {
    const projectId = data?.projectId;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }

    const tasks = dbAll(db, `
      SELECT t.*,
        u.display_name as assignee_name
      FROM tasks t
      LEFT JOIN users u ON t.assignee_id = u.id
      WHERE t.project_id = ? AND t.parent_task_id IS NULL
        AND (t.start_date IS NOT NULL OR t.due_date IS NOT NULL)
      ORDER BY t.start_date ASC, t.sort_order ASC
    `, [projectId]);

    const milestones = dbAll(db, `
      SELECT * FROM milestones WHERE project_id = ?
      ORDER BY due_date ASC
    `, [projectId]);

    for (const task of tasks) {
      if (task.tags) {
        try { task.tags = JSON.parse(task.tags); } catch { task.tags = []; }
      }
    }

    return { tasks, milestones };
  }),

  addComment: wrapHandler(async (data) => {
    const taskId = data.taskId || data.task_id;
    const userId = data.userId || data.user_id || data._userId;
    const content = data.content;
    if (!taskId || !userId || !content) {
      throw new Error('任务ID、用户ID和评论内容不能为空');
    }

    const id = createRecord(db, 'task_comments', {
      task_id: taskId,
      user_id: userId,
      content,
    });

    const comment = getById(db, 'task_comments', id);
    const user = getById(db, 'users', userId);
    if (comment && user) {
      comment.user_name = user.display_name || user.username;
      comment.user_avatar = user.avatar;
    }

    addLog(userId, 'add_comment', 'task', taskId, `在任务 ${taskId} 添加评论`);

    return comment;
  }),

  getComments: wrapHandler(async (data) => {
    const taskId = data?.taskId;
    if (!taskId) {
      throw new Error('任务ID不能为空');
    }

    const comments = dbAll(db, `
      SELECT c.*, u.display_name as user_name, u.username, u.avatar as user_avatar
      FROM task_comments c
      LEFT JOIN users u ON c.user_id = u.id
      WHERE c.task_id = ?
      ORDER BY c.created_at ASC
    `, [taskId]);

    return comments;
  }),
};

// --- milestones 模块 ---

const milestoneHandlers = {
  create: wrapHandler(async (data) => {
    const { projectId, name, description, dueDate, status } = data;
    if (!projectId || !name || !dueDate) {
      throw new Error('项目ID、里程碑名称和截止日期不能为空');
    }

    const id = createRecord(db, 'milestones', {
      project_id: projectId,
      name,
      description: description || null,
      due_date: dueDate,
      status: status || 'pending',
    });

    addLog(data._userId, 'create_milestone', 'milestone', id, `创建里程碑 ${name}`);

    return { id };
  }),

  list: wrapHandler(async (data = {}) => {
    return getList(db, 'milestones', {
      project_id: data.projectId,
      status: data.status,
      _page: data._page,
      _limit: data._limit,
    });
  }),

  update: wrapHandler(async (data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('里程碑ID不能为空');
    }

    const fieldMap = {
      name: 'name',
      description: 'description',
      dueDate: 'due_date',
      actualDate: 'actual_date',
      status: 'status',
    };

    const dbData = {};
    for (const [key, col] of Object.entries(fieldMap)) {
      if (updateData[key] !== undefined) {
        dbData[col] = updateData[key];
      }
    }

    const success = updateRecord(db, 'milestones', id, dbData);
    if (!success) {
      throw new Error('里程碑不存在或更新失败');
    }

    addLog(data._userId, 'update_milestone', 'milestone', id, `更新里程碑 ${id}`);

    return { message: '里程碑更新成功' };
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('里程碑ID不能为空');
    }

    const success = deleteRecord(db, 'milestones', id);
    if (!success) {
      throw new Error('里程碑不存在或删除失败');
    }

    addLog(data._userId, 'delete_milestone', 'milestone', id, `删除里程碑 ${id}`);

    return { message: '里程碑删除成功' };
  }),
};

// --- documents 模块 ---

const documentHandlers = {
  create: wrapHandler(async (data) => {
    const projectId = data?.projectId || data?.project_id;
    const filePath = data?.filePath || data?.file_path;
    let { title, category, fileName, fileSize, fileType, version } = data;

    if (!projectId || !filePath) {
      throw new Error('项目ID和文件路径不能为空');
    }

    if (!title) {
      title = path.basename(filePath);
    }
    if (!fileName) {
      fileName = path.basename(filePath);
    }

    if (!fileSize) {
      try {
        const stat = fs.statSync(filePath);
        fileSize = stat.size;
      } catch (e) { /* ignore */ }
    }

    if (!fileType) {
      const ext = filePath.split('.').pop()?.toLowerCase() || '';
      const typeMap = {
        pdf: 'PDF', doc: 'Word', docx: 'Word', xls: 'Excel', xlsx: 'Excel',
        ppt: 'PPT', pptx: 'PPT', txt: '文本', md: 'Markdown',
        jpg: '图片', jpeg: '图片', png: '图片', gif: '图片', svg: '图片', bmp: '图片', webp: '图片',
        zip: '压缩包', rar: '压缩包', '7z': '压缩包', tar: '压缩包', gz: '压缩包',
        mp4: '视频', avi: '视频', mov: '视频', wmv: '视频', mkv: '视频',
        mp3: '音频', wav: '音频', flac: '音频', aac: '音频',
        json: 'JSON', csv: 'CSV', xml: 'XML', html: 'HTML',
      };
      fileType = typeMap[ext] || ext.toUpperCase() || '其他';
    }

    const id = createRecord(db, 'documents', {
      project_id: projectId,
      title,
      category: category || 'other',
      file_name: fileName || null,
      file_path: filePath,
      file_size: fileSize || null,
      file_type: fileType || null,
      version: version || 1,
      uploaded_by: data._userId || null,
    });

    addLog(data._userId, 'create_document', 'document', id, `上传文档 ${title}`);

    return { id };
  }),

  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.projectId) {
      conditions.push('project_id = ?');
      params.push(data.projectId);
    }

    if (data.category) {
      conditions.push('category = ?');
      params.push(data.category);
    }

    if (data.keyword) {
      conditions.push('(title LIKE ? OR file_name LIKE ?)');
      params.push(`%${data.keyword}%`, `%${data.keyword}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM documents ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const list = dbAll(db, `
      SELECT d.*, u.display_name as uploader_name, u.username as uploader_username
      FROM documents d
      LEFT JOIN users u ON d.uploaded_by = u.id
      ${whereClause}
      ORDER BY d.created_at DESC LIMIT ? OFFSET ?
    `, [...params, limit, offset]);

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  update: wrapHandler(async (data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('文档ID不能为空');
    }

    const fieldMap = {
      title: 'title',
      category: 'category',
      file_name: 'file_name',
      file_path: 'file_path',
      file_size: 'file_size',
      file_type: 'file_type',
      version: 'version',
    };

    const dbData = {};
    for (const [key, col] of Object.entries(fieldMap)) {
      if (updateData[key] !== undefined) {
        dbData[col] = updateData[key];
      }
    }

    const success = updateRecord(db, 'documents', id, dbData);
    if (!success) {
      throw new Error('文档不存在或更新失败');
    }

    addLog(data._userId, 'update_document', 'document', id, `更新文档 ${id}`);

    return { message: '文档更新成功' };
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('文档ID不能为空');
    }

    const doc = getById(db, 'documents', id);
    if (doc && doc.file_path) {
      try {
        if (fs.existsSync(doc.file_path)) {
          fs.unlinkSync(doc.file_path);
        }
      } catch (err) {
        console.warn(`[Documents] 删除文件失败: ${err.message}`);
      }
    }

    const success = deleteRecord(db, 'documents', id);
    if (!success) {
      throw new Error('文档不存在或删除失败');
    }

    addLog(data._userId, 'delete_document', 'document', id, `删除文档 ${id}`);

    return { message: '文档删除成功' };
  }),

  getById: wrapHandler(async (data) => {
    const doc = getById(db, 'documents', data.id);
    if (!doc) {
      throw new Error('文档不存在');
    }
    return doc;
  }),
};

// --- stakeholders 模块 ---

const stakeholderHandlers = {
  create: wrapHandler(async (data) => {
    const { projectId, name, role, organization, position, email, phone, influence, interest, communicationPreference, notes } = data;
    if (!projectId || !name) {
      throw new Error('项目ID和干系人名称不能为空');
    }

    const id = createRecord(db, 'stakeholders', {
      project_id: projectId,
      name,
      role: role || 'other',
      organization: organization || null,
      position: position || null,
      email: email || null,
      phone: phone || null,
      influence: influence || null,
      interest: interest || null,
      communication_preference: communicationPreference || null,
      notes: notes || null,
    });

    addLog(data._userId, 'create_stakeholder', 'stakeholder', id, `创建干系人 ${name}`);

    return { id };
  }),

  list: wrapHandler(async (data = {}) => {
    return getList(db, 'stakeholders', {
      project_id: data.projectId,
      _page: data._page,
      _limit: data._limit,
    });
  }),

  update: wrapHandler(async (data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('干系人ID不能为空');
    }

    const fieldMap = {
      name: 'name',
      role: 'role',
      organization: 'organization',
      position: 'position',
      email: 'email',
      phone: 'phone',
      influence: 'influence',
      interest: 'interest',
      communicationPreference: 'communication_preference',
      notes: 'notes',
    };

    const dbData = {};
    for (const [key, col] of Object.entries(fieldMap)) {
      if (updateData[key] !== undefined) {
        dbData[col] = updateData[key];
      }
    }

    const success = updateRecord(db, 'stakeholders', id, dbData);
    if (!success) {
      throw new Error('干系人不存在或更新失败');
    }

    addLog(data._userId, 'update_stakeholder', 'stakeholder', id, `更新干系人 ${id}`);

    return { message: '干系人更新成功' };
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('干系人ID不能为空');
    }

    const success = deleteRecord(db, 'stakeholders', id);
    if (!success) {
      throw new Error('干系人不存在或删除失败');
    }

    addLog(data._userId, 'delete_stakeholder', 'stakeholder', id, `删除干系人 ${id}`);

    return { message: '干系人删除成功' };
  }),

  getMatrix: wrapHandler(async (data) => {
    const projectId = data?.projectId;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }

    const stakeholders = dbAll(db, `
      SELECT * FROM stakeholders WHERE project_id = ?
    `, [projectId]);

    const matrix = {
      'high-high': [],
      'high-medium': [],
      'high-low': [],
      'medium-high': [],
      'medium-medium': [],
      'medium-low': [],
      'low-high': [],
      'low-medium': [],
      'low-low': [],
    };

    for (const s of stakeholders) {
      const influence = s.influence || 'medium';
      const interest = s.interest || 'medium';
      const key = `${influence}-${interest}`;
      if (matrix[key]) {
        matrix[key].push(s);
      }
    }

    return matrix;
  }),
};

// --- risks 模块 ---

const riskHandlers = {
  create: wrapHandler(async (data) => {
    const projectId = data?.projectId || data?.project_id;
    const { title, category, description, probability, impact, ownerId, triggerConditions, mitigationPlan, dueDate } = data;

    if (!projectId || !title) {
      throw new Error('项目ID和风险标题不能为空');
    }

    const likelihoodMap = { 1: 'rare', 2: 'unlikely', 3: 'possible', 4: 'likely', 5: 'almost_certain' };
    const impactMap = { 1: 'insignificant', 2: 'minor', 3: 'moderate', 4: 'major', 5: 'catastrophic' };
    const score = (Number(probability) || 3) * (Number(impact) || 3);
    const riskLevelMap = { 1: 'low', 2: 'low', 3: 'low', 4: 'medium', 5: 'medium', 6: 'medium', 7: 'high', 8: 'high', 9: 'high', 10: 'critical', 11: 'critical', 12: 'critical', 13: 'critical', 14: 'critical', 15: 'critical', 16: 'critical', 17: 'critical', 18: 'critical', 19: 'critical', 20: 'critical', 21: 'critical', 22: 'critical', 23: 'critical', 24: 'critical', 25: 'critical' };
    const riskLevel = riskLevelMap[score] || 'medium';

    const id = createRecord(db, 'risks', {
      project_id: projectId,
      title,
      category: category || 'other',
      risk_level: riskLevel,
      likelihood: likelihoodMap[Number(probability)] || 'possible',
      impact: impactMap[Number(impact)] || 'moderate',
      trigger: triggerConditions || null,
      response_plan: mitigationPlan || null,
      owner_id: ownerId || null,
      due_date: dueDate || null,
      status: 'identified',
    });

    addLog(data._userId, 'create_risk', 'risk', id, `创建风险 ${title}`);

    return { id };
  }),

  getById: wrapHandler(async (data) => {
    const risk = getById(db, 'risks', data.id);
    if (!risk) {
      throw new Error('风险不存在');
    }

    if (risk.owner_id) {
      const owner = getById(db, 'users', risk.owner_id);
      if (owner) {
        const { password_hash, ...ownerInfo } = owner;
        risk.owner = ownerInfo;
      }
    }

    return risk;
  }),

  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.projectId) {
      conditions.push('project_id = ?');
      params.push(data.projectId);
    }

    if (data.status) {
      conditions.push('status = ?');
      params.push(data.status);
    }

    if (data.riskLevel) {
      conditions.push('risk_level = ?');
      params.push(data.riskLevel);
    }

    if (data.category) {
      conditions.push('category = ?');
      params.push(data.category);
    }

    if (data.keyword) {
      conditions.push('title LIKE ?');
      params.push(`%${data.keyword}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM risks ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const list = dbAll(db, `
      SELECT r.*, u.display_name as owner_name, u.username as owner_username
      FROM risks r
      LEFT JOIN users u ON r.owner_id = u.id
      ${whereClause} ORDER BY r.created_at DESC LIMIT ? OFFSET ?
    `, [...params, limit, offset]);

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  update: wrapHandler(async (data) => {
    const { id, probability, impact, triggerConditions, mitigationPlan, ...updateData } = data;
    if (!id) {
      throw new Error('风险ID不能为空');
    }

    const likelihoodMap = { 1: 'rare', 2: 'unlikely', 3: 'possible', 4: 'likely', 5: 'almost_certain' };
    const impactMap = { 1: 'insignificant', 2: 'minor', 3: 'moderate', 4: 'major', 5: 'catastrophic' };

    const fieldMap = {
      title: 'title',
      category: 'category',
      riskLevel: 'risk_level',
      likelihood: 'likelihood',
      impact: 'impact',
      trigger: 'trigger',
      responsePlan: 'response_plan',
      ownerId: 'owner_id',
      dueDate: 'due_date',
      status: 'status',
    };

    const dbData = {};
    for (const [key, col] of Object.entries(fieldMap)) {
      if (updateData[key] !== undefined) {
        dbData[col] = updateData[key];
      }
    }

    if (probability !== undefined) {
      dbData.likelihood = likelihoodMap[Number(probability)] || 'possible';
      const currentImpact = Number(impact) || 3;
      const score = Number(probability) * currentImpact;
      if (score <= 3) dbData.risk_level = 'low';
      else if (score <= 6) dbData.risk_level = 'medium';
      else if (score <= 9) dbData.risk_level = 'high';
      else dbData.risk_level = 'critical';
    }
    if (impact !== undefined) {
      dbData.impact = impactMap[Number(impact)] || 'moderate';
    }
    if (triggerConditions !== undefined) {
      dbData.trigger = triggerConditions;
    }
    if (mitigationPlan !== undefined) {
      dbData.response_plan = mitigationPlan;
    }

    const success = updateRecord(db, 'risks', id, dbData);
    if (!success) {
      throw new Error('风险不存在或更新失败');
    }

    addLog(data._userId, 'update_risk', 'risk', id, `更新风险 ${id}`);

    return { message: '风险更新成功' };
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('风险ID不能为空');
    }

    const success = deleteRecord(db, 'risks', id);
    if (!success) {
      throw new Error('风险不存在或删除失败');
    }

    addLog(data._userId, 'delete_risk', 'risk', id, `删除风险 ${id}`);

    return { message: '风险删除成功' };
  }),

  getMatrixData: wrapHandler(async (data) => {
    const projectId = data?.projectId;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }

    const risks = dbAll(db, `
      SELECT * FROM risks WHERE project_id = ?
    `, [projectId]);

    const likelihoods = ['rare', 'unlikely', 'possible', 'likely', 'almost_certain'];
    const impacts = ['insignificant', 'minor', 'moderate', 'major', 'catastrophic'];

    const matrix = {};
    for (const likelihood of likelihoods) {
      matrix[likelihood] = {};
      for (const impact of impacts) {
        const cellRisks = risks.filter(r => r.likelihood === likelihood && r.impact === impact);
        matrix[likelihood][impact] = {
          count: cellRisks.length,
          risks: cellRisks,
        };
      }
    }

    return {
      matrix,
      likelihoods,
      impacts,
      total: risks.length,
    };
  }),
};

// --- aiAnalysis 模块 ---

const aiAnalysisHandlers = {
  create: wrapHandler(async (data) => {
    const { projectId, type, title, content, modelUsed, provider, inputTokens, outputTokens } = data;
    if (!projectId || !type || !content) {
      throw new Error('项目ID、分析类型和内容不能为空');
    }

    const id = createRecord(db, 'ai_analyses', {
      project_id: projectId,
      type,
      title: title || null,
      content,
      model_used: modelUsed || null,
      provider: provider || null,
      input_tokens: inputTokens || null,
      output_tokens: outputTokens || null,
      created_by: data._userId || null,
    });

    addLog(data._userId, 'create_ai_analysis', 'ai_analysis', id, `创建AI分析 ${type}`);

    return { id };
  }),

  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.projectId) {
      conditions.push('project_id = ?');
      params.push(data.projectId);
    }

    if (data.type) {
      conditions.push('type = ?');
      params.push(data.type);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM ai_analyses ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const list = dbAll(db, `SELECT * FROM ai_analyses ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  getById: wrapHandler(async (data) => {
    const analysis = getById(db, 'ai_analyses', data.id);
    if (!analysis) {
      throw new Error('分析记录不存在');
    }
    return analysis;
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('分析记录ID不能为空');
    }

    const success = deleteRecord(db, 'ai_analyses', id);
    if (!success) {
      throw new Error('分析记录不存在或删除失败');
    }

    addLog(data._userId, 'delete_ai_analysis', 'ai_analysis', id, `删除AI分析 ${id}`);

    return { message: '分析记录删除成功' };
  }),
};

// --- ai 模块 ---

const aiHandlers = {
  chat: wrapHandler(async (data) => {
    const { messages, options } = data;
    if (!messages || !Array.isArray(messages)) {
      throw new Error('消息列表不能为空');
    }
    const result = await aiService.chat(messages, options);
    return { content: result };
  }),

  analyzeTask: wrapHandler(async (data) => {
    const { taskData } = data;
    if (!taskData) {
      throw new Error('任务数据不能为空');
    }
    const result = await aiService.analyzeTask(taskData);
    return { content: result };
  }),

  suggestSubtasks: wrapHandler(async (data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    const project = getById(db, 'projects', projectId);
    const description = data?.description || project?.description || project?.name || '';
    const result = await aiService.suggestSubtasks(description);
    return { content: result };
  }),

  estimateTime: wrapHandler(async (data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    const project = getById(db, 'projects', projectId);
    const description = data?.description || project?.description || project?.name || '';
    const result = await aiService.estimateTime(description);
    return { content: result };
  }),

  identifyRisks: wrapHandler(async (data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    const project = getById(db, 'projects', projectId);
    const taskData = data?.taskData || { description: project?.description || project?.name || '' };
    const result = await aiService.identifyRisks(taskData);
    return { content: result };
  }),

  analyzeProject: wrapHandler(async (data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    const projectData = getById(db, 'projects', projectId);
    if (!projectData) {
      throw new Error('项目不存在');
    }
    const result = await aiService.analyzeProject(projectData);
    return { content: result };
  }),

  assessRisk: wrapHandler(async (data) => {
    const riskData = data?.riskData || data;
    if (!riskData || (!riskData.title && !riskData.riskId)) {
      throw new Error('风险数据不能为空');
    }
    const result = await aiService.assessRisk(riskData);
    return { content: result };
  }),

  generateReport: wrapHandler(async (data) => {
    const { projectData } = data;
    if (!projectData) {
      throw new Error('项目数据不能为空');
    }
    const result = await aiService.generateReport(projectData);
    return { content: result };
  }),

  projectQA: wrapHandler(async (data) => {
    const { question, context } = data;
    if (!question) {
      throw new Error('问题不能为空');
    }
    const result = await aiService.projectQA(question, context);
    return { content: result };
  }),

  getProviders: wrapHandler(async () => {
    return aiService.getProviders();
  }),

  saveApiKey: wrapHandler(async (data) => {
    const { provider, apiKey } = data;
    if (!provider || !apiKey) {
      throw new Error('提供商和 API Key 不能为空');
    }
    aiService.saveApiKey(provider, apiKey);
    addLog(data._userId, 'save_api_key', 'setting', null, `保存 ${provider} API Key`);
    return { message: 'API Key 保存成功' };
  }),

  testConnection: wrapHandler(async (data) => {
    const { provider, apiKey } = data;
    if (!provider || !apiKey) {
      throw new Error('提供商和 API Key 不能为空');
    }
    const result = await aiService.testConnection(provider, apiKey);
    return result;
  }),
};

// --- todos 模块 ---

const todoHandlers = {
  create: wrapHandler(async (data) => {
    const { projectId, title, description, priority, dueDate, assigneeId } = data;
    if (!projectId || !title) {
      throw new Error('项目ID和待办标题不能为空');
    }

    const id = createRecord(db, 'todos', {
      project_id: projectId,
      title,
      description: description || null,
      priority: priority || 'medium',
      status: 'pending',
      due_date: dueDate || null,
      assignee_id: assigneeId || null,
    });

    addLog(data._userId, 'create_todo', 'todo', id, `创建待办 ${title}`);

    return { id };
  }),

  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.projectId) {
      conditions.push('project_id = ?');
      params.push(data.projectId);
    }

    if (data.status) {
      conditions.push('status = ?');
      params.push(data.status);
    }

    if (data.assigneeId) {
      conditions.push('assignee_id = ?');
      params.push(data.assigneeId);
    }

    if (data.keyword) {
      conditions.push('title LIKE ?');
      params.push(`%${data.keyword}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM todos ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const list = dbAll(db, `SELECT * FROM todos ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`, [...params, limit, offset]);

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  update: wrapHandler(async (data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('待办ID不能为空');
    }

    const fieldMap = {
      title: 'title',
      description: 'description',
      priority: 'priority',
      dueDate: 'due_date',
      assigneeId: 'assignee_id',
    };

    const dbData = {};
    for (const [key, col] of Object.entries(fieldMap)) {
      if (updateData[key] !== undefined) {
        dbData[col] = updateData[key];
      }
    }

    const success = updateRecord(db, 'todos', id, dbData);
    if (!success) {
      throw new Error('待办不存在或更新失败');
    }

    addLog(data._userId, 'update_todo', 'todo', id, `更新待办 ${id}`);

    return { message: '待办更新成功' };
  }),

  updateStatus: wrapHandler(async (data) => {
    const { id, status } = data;
    if (!id || !status) {
      throw new Error('待办ID和状态不能为空');
    }

    const validStatuses = ['pending', 'in_progress', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      throw new Error(`无效的待办状态: ${status}`);
    }

    const updateData = { status };
    if (status === 'completed') {
      updateData.completed_at = new Date().toISOString();
    } else {
      updateData.completed_at = null;
    }

    const success = updateRecord(db, 'todos', id, updateData);
    if (!success) {
      throw new Error('待办不存在或更新失败');
    }

    addLog(data._userId, 'update_todo_status', 'todo', id, `待办 ${id} 状态变更为 ${status}`);

    return { message: '待办状态更新成功' };
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('待办ID不能为空');
    }

    const success = deleteRecord(db, 'todos', id);
    if (!success) {
      throw new Error('待办不存在或删除失败');
    }

    addLog(data._userId, 'delete_todo', 'todo', id, `删除待办 ${id}`);

    return { message: '待办删除成功' };
  }),
};

// --- attachments 模块 ---

const attachmentHandlers = {
  create: wrapHandler(async (data) => {
    const { projectId, targetType, targetId, fileName, filePath, fileSize, fileType } = data;
    if (!fileName || !filePath) {
      throw new Error('文件名和文件路径不能为空');
    }

    const id = createRecord(db, 'attachments', {
      project_id: projectId || null,
      target_type: targetType || null,
      target_id: targetId || null,
      file_name: fileName,
      file_path: filePath,
      file_size: fileSize || null,
      file_type: fileType || null,
      uploaded_by: data._userId || null,
    });

    addLog(data._userId, 'create_attachment', 'attachment', id, `上传附件 ${fileName}`);

    return { id };
  }),

  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.projectId) {
      conditions.push('project_id = ?');
      params.push(data.projectId);
    }

    if (data.targetType && data.targetId) {
      conditions.push('target_type = ?');
      params.push(data.targetType);
      conditions.push('target_id = ?');
      params.push(data.targetId);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const list = dbAll(db, `SELECT * FROM attachments ${whereClause} ORDER BY created_at DESC`, params);

    return list;
  }),

  delete: wrapHandler(async (data) => {
    const { id } = data;
    if (!id) {
      throw new Error('附件ID不能为空');
    }

    const attachment = getById(db, 'attachments', id);
    if (attachment && attachment.file_path) {
      try {
        if (fs.existsSync(attachment.file_path)) {
          fs.unlinkSync(attachment.file_path);
        }
      } catch (err) {
        console.warn(`[Attachments] 删除文件失败: ${err.message}`);
      }
    }

    const success = deleteRecord(db, 'attachments', id);
    if (!success) {
      throw new Error('附件不存在或删除失败');
    }

    addLog(data._userId, 'delete_attachment', 'attachment', id, `删除附件 ${id}`);

    return { message: '附件删除成功' };
  }),
};

// --- settings 模块 ---

const settingsHandlers = {
  get: wrapHandler(async (data) => {
    const { key } = data;
    if (!key) {
      throw new Error('设置键不能为空');
    }

    const row = dbGet(db, 'SELECT * FROM settings WHERE key = ?', [key]);
    return row || null;
  }),

  set: wrapHandler(async (data) => {
    const { key, value } = data;
    if (!key) {
      throw new Error('设置键不能为空');
    }

    dbRun(db, `
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `, [key, value !== undefined ? String(value) : null]);

    addLog(data._userId, 'update_setting', 'setting', key, `设置 ${key} = ${value}`);

    return { message: '设置保存成功' };
  }),

  getAll: wrapHandler(async () => {
    const rows = dbAll(db, 'SELECT * FROM settings ORDER BY key');
    const settings = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return settings;
  }),

  delete: wrapHandler(async (data) => {
    const { key } = data;
    if (!key) {
      throw new Error('设置键不能为空');
    }

    const success = deleteRecord(db, 'settings', key);
    if (!success) {
      throw new Error('设置不存在或删除失败');
    }

    return { message: '设置删除成功' };
  }),
};

// --- backup 模块 ---

const backupHandlers = {
  create: wrapHandler(async (data) => {
    try {
      const userDataPath = mockApp.getPath('userData');
      const dbDir = path.join(userDataPath, 'pm-assistant-system');
      const dbPath = path.join(dbDir, 'pm-assistant.db');
      const backupDir = path.join(dbDir, 'backups');

      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFileName = `pm-assistant-backup-${timestamp}.db`;
      const backupPath = path.join(backupDir, backupFileName);

      fs.copyFileSync(dbPath, backupPath);

      addLog(data?._userId, 'create_backup', 'system', null, `创建数据库备份 ${backupFileName}`);

      return { message: '备份创建成功', fileName: backupFileName, path: backupPath };
    } catch (err) {
      throw new Error(`备份失败: ${err.message}`);
    }
  }),

  restore: wrapHandler(async (data) => {
    try {
      const { fileName } = data;
      if (!fileName) {
        throw new Error('备份文件名不能为空');
      }

      const userDataPath = mockApp.getPath('userData');
      const dbDir = path.join(userDataPath, 'pm-assistant-system');
      const dbPath = path.join(dbDir, 'pm-assistant.db');
      const backupDir = path.join(dbDir, 'backups');
      const backupPath = path.join(backupDir, fileName);

      if (!fs.existsSync(backupPath)) {
        throw new Error('备份文件不存在');
      }

      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const preBackupFileName = `pm-assistant-pre-restore-${timestamp}.db`;
      const preBackupPath = path.join(backupDir, preBackupFileName);
      fs.copyFileSync(dbPath, preBackupPath);

      fs.copyFileSync(backupPath, dbPath);

      if (db) {
        db.close();
      }
      db = await initDatabase(mockApp);

      if (aiService) {
        aiService = new AIService(db);
      }

      addLog(data?._userId, 'restore_backup', 'system', null, `从备份 ${fileName} 恢复数据库`);

      return { message: '数据库恢复成功', preBackup: preBackupFileName };
    } catch (err) {
      throw new Error(`恢复失败: ${err.message}`);
    }
  }),

  list: wrapHandler(async () => {
    try {
      const userDataPath = mockApp.getPath('userData');
      const dbDir = path.join(userDataPath, 'pm-assistant-system');
      const backupDir = path.join(dbDir, 'backups');

      if (!fs.existsSync(backupDir)) {
        return [];
      }

      const files = fs.readdirSync(backupDir)
        .filter(f => f.endsWith('.db'))
        .map(f => {
          const filePath = path.join(backupDir, f);
          const stats = fs.statSync(filePath);
          return {
            fileName: f,
            size: stats.size,
            createdAt: stats.birthtime.toISOString(),
            path: filePath,
          };
        })
        .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

      return files;
    } catch (err) {
      throw new Error(`获取备份列表失败: ${err.message}`);
    }
  }),

  delete: wrapHandler(async (data) => {
    const { fileName } = data;
    if (!fileName) {
      throw new Error('备份文件名不能为空');
    }

    const userDataPath = mockApp.getPath('userData');
    const dbDir = path.join(userDataPath, 'pm-assistant-system');
    const backupDir = path.join(dbDir, 'backups');
    const backupPath = path.join(backupDir, fileName);

    if (!fs.existsSync(backupPath)) {
      throw new Error('备份文件不存在');
    }

    fs.unlinkSync(backupPath);

    addLog(data?._userId, 'delete_backup', 'system', null, `删除备份 ${fileName}`);

    return { message: '备份删除成功' };
  }),
};

// --- search 模块 ---

const searchHandlers = {
  global: wrapHandler(async (data) => {
    const { keyword, types } = data;
    if (!keyword) {
      throw new Error('搜索关键词不能为空');
    }

    const searchKeyword = `%${keyword}%`;
    const results = {};

    const searchTypes = types || ['projects', 'tasks', 'risks', 'stakeholders', 'documents'];

    if (searchTypes.includes('projects')) {
      results.projects = dbAll(db, `
        SELECT id, code, name, type, status, priority, created_at FROM projects
        WHERE name LIKE ? OR code LIKE ? OR description LIKE ?
        ORDER BY created_at DESC LIMIT 20
      `, [searchKeyword, searchKeyword, searchKeyword]);
    }

    if (searchTypes.includes('tasks')) {
      results.tasks = dbAll(db, `
        SELECT t.id, t.project_id, t.title, t.status, t.priority, t.due_date, t.created_at,
          p.name as project_name
        FROM tasks t
        LEFT JOIN projects p ON t.project_id = p.id
        WHERE t.title LIKE ? OR t.description LIKE ?
        ORDER BY t.created_at DESC LIMIT 20
      `, [searchKeyword, searchKeyword]);
    }

    if (searchTypes.includes('risks')) {
      results.risks = dbAll(db, `
        SELECT r.id, r.project_id, r.title, r.category, r.risk_level, r.status, r.created_at,
          p.name as project_name
        FROM risks r
        LEFT JOIN projects p ON r.project_id = p.id
        WHERE r.title LIKE ? OR r.response_plan LIKE ?
        ORDER BY r.created_at DESC LIMIT 20
      `, [searchKeyword, searchKeyword]);
    }

    if (searchTypes.includes('stakeholders')) {
      results.stakeholders = dbAll(db, `
        SELECT s.id, s.project_id, s.name, s.role, s.organization, s.created_at,
          p.name as project_name
        FROM stakeholders s
        LEFT JOIN projects p ON s.project_id = p.id
        WHERE s.name LIKE ? OR s.organization LIKE ?
        ORDER BY s.created_at DESC LIMIT 20
      `, [searchKeyword, searchKeyword]);
    }

    if (searchTypes.includes('documents')) {
      results.documents = dbAll(db, `
        SELECT d.id, d.project_id, d.title, d.category, d.file_name, d.created_at,
          p.name as project_name
        FROM documents d
        LEFT JOIN projects p ON d.project_id = p.id
        WHERE d.title LIKE ? OR d.file_name LIKE ?
        ORDER BY d.created_at DESC LIMIT 20
      `, [searchKeyword, searchKeyword]);
    }

    const totalResults = Object.values(results).reduce((sum, arr) => sum + arr.length, 0);

    return { results, totalResults };
  }),
};

// --- logs 模块 ---

const logHandlers = {
  list: wrapHandler(async (data = {}) => {
    const conditions = [];
    const params = [];

    if (data.userId) {
      conditions.push('user_id = ?');
      params.push(data.userId);
    }

    if (data.action) {
      conditions.push('action = ?');
      params.push(data.action);
    }

    if (data.targetType) {
      conditions.push('target_type = ?');
      params.push(data.targetType);
    }

    if (data.startDate) {
      conditions.push('created_at >= ?');
      params.push(data.startDate);
    }

    if (data.endDate) {
      conditions.push('created_at <= ?');
      params.push(data.endDate);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = dbGet(db, `SELECT COUNT(*) as count FROM operation_logs ${whereClause}`, params).count;

    const page = Math.max(1, parseInt(data._page, 10) || 1);
    const limit = Math.max(1, Math.min(100, parseInt(data._limit, 10) || 20));
    const offset = (page - 1) * limit;

    const list = dbAll(db, `
      SELECT ol.*, u.display_name, u.username
      FROM operation_logs ol
      LEFT JOIN users u ON ol.user_id = u.id
      ${whereClause}
      ORDER BY ol.created_at DESC
      LIMIT ? OFFSET ?
    `, [...params, limit, offset]);

    return { list, total, page, limit, totalPages: Math.ceil(total / limit) };
  }),

  clear: wrapHandler(async (data) => {
    const { beforeDate } = data || {};

    if (beforeDate) {
      const result = dbRun(db, 'DELETE FROM operation_logs WHERE created_at < ?', [beforeDate]);
      return { message: `已清除 ${result.changes} 条日志`, deleted: result.changes };
    } else {
      const result = dbRun(db, 'DELETE FROM operation_logs');
      addLog(data?._userId, 'clear_logs', 'system', null, '清除所有操作日志');
      return { message: `已清除全部 ${result.changes} 条日志`, deleted: result.changes };
    }
  }),
};

// --- dialog 模块（Electron-only，HTTP 模式返回错误） ---

const dialogHandlers = {
  openFile: wrapHandler(async () => {
    throw new Error('文件选择对话框仅在 Electron 桌面应用中可用');
  }),

  saveFile: wrapHandler(async () => {
    throw new Error('文件保存对话框仅在 Electron 桌面应用中可用');
  }),

  openPath: wrapHandler(async () => {
    throw new Error('文件打开功能仅在 Electron 桌面应用中可用');
  }),
};

// ============================================================
// Handler 路由映射
// ============================================================

const handlerMap = {
  auth: authHandlers,
  projects: projectHandlers,
  tasks: taskHandlers,
  milestones: milestoneHandlers,
  documents: documentHandlers,
  stakeholders: stakeholderHandlers,
  risks: riskHandlers,
  aiAnalysis: aiAnalysisHandlers,
  ai: aiHandlers,
  todos: todoHandlers,
  attachments: attachmentHandlers,
  settings: settingsHandlers,
  backup: backupHandlers,
  search: searchHandlers,
  logs: logHandlers,
  dialog: dialogHandlers,
};

// ============================================================
// HTTP 服务器
// ============================================================

const PORT = parseInt(process.env.PORT, 10) || 3000;

/**
 * 解析请求体为 JSON
 */
function parseBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks).toString('utf-8');
        if (!body) {
          resolve({});
          return;
        }
        resolve(JSON.parse(body));
      } catch (e) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * 设置 CORS 头
 */
function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Max-Age', '86400');
}

/**
 * 发送 JSON 响应
 */
function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

/**
 * 处理静态文件（从 dist/ 目录提供）
 */
function serveStatic(req, res) {
  let urlPath = req.url.split('?')[0];
  // 默认返回 index.html（SPA 支持）
  if (urlPath === '/') urlPath = '/index.html';

  const filePath = path.join(__dirname, 'dist', urlPath);

  // 安全检查：防止路径遍历
  if (!filePath.startsWith(path.join(__dirname, 'dist'))) {
    sendJson(res, 403, { _error: true, message: 'Forbidden' });
    return;
  }

  if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    // SPA fallback: 所有未匹配的路径返回 index.html
    const indexPath = path.join(__dirname, 'dist', 'index.html');
    if (fs.existsSync(indexPath)) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(indexPath).pipe(res);
    } else {
      sendJson(res, 404, { _error: true, message: 'Not Found' });
    }
    return;
  }

  // 简单 MIME 类型推断
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(filePath).pipe(res);
}

/**
 * 处理 API 请求
 */
async function handleApiRequest(req, res, urlPath) {
  // 解析 URL: /api/module/method → 跳过 /api 前缀
  const pathWithoutPrefix = urlPath.replace(/^\/api\/?/, '');
  const parts = pathWithoutPrefix.split('/').filter(Boolean);
  if (parts.length < 2) {
    sendJson(res, 400, { _error: true, message: 'Invalid API path' });
    return;
  }

  const module = parts[0];
  const method = parts[1];

  const handlers = handlerMap[module];
  if (!handlers) {
    sendJson(res, 404, { _error: true, message: `Unknown module: ${module}` });
    return;
  }

  const handler = handlers[method];
  if (!handler) {
    sendJson(res, 404, { _error: true, message: `Unknown method: ${module}:${method}` });
    return;
  }

  // 解析请求体
  let body = {};
  if (req.method === 'POST' || req.method === 'PUT') {
    try {
      body = await parseBody(req);
    } catch (e) {
      sendJson(res, 400, { _error: true, message: 'Invalid JSON body' });
      return;
    }
  }

  // GET 请求：将 query params 合并到 body
  if (req.method === 'GET') {
    const url = new URL(req.url, `http://${req.headers.host}`);
    for (const [key, value] of url.searchParams) {
      body[key] = value;
    }
  }

  // 认证：login 和 restoreSession 不需要 token
  const publicMethods = ['auth:login', 'auth:restoreSession'];
  const channel = `${module}:${method}`;

  let userId = null;
  if (!publicMethods.includes(channel)) {
    const authHeader = req.headers['authorization'];
    const token = authHeader ? authHeader.replace('Bearer ', '') : null;
    userId = verifyToken(token);
    if (!userId) {
      sendJson(res, 401, { _error: true, message: '未登录或会话已过期' });
      return;
    }
  }

  // 调用 handler
  try {
    const result = await handler(body, userId);
    const statusCode = result && result._error ? 400 : 200;
    sendJson(res, statusCode, result);
  } catch (err) {
    const errMsg = err?.message || 'Internal Server Error';
    console.error(`[Server Error] ${channel}: ${errMsg}`);
    sendJson(res, 500, { _error: true, message: errMsg });
  }
}

/**
 * 创建 HTTP 服务器（供 Electron 主进程调用）
 * @param {object} electronApp - Electron app 对象
 * @param {object} database - 已初始化的数据库实例
 * @param {object} aiSvc - AI 服务实例
 * @param {number} port - 端口号
 * @returns {Promise<http.Server>}
 */
export async function createHttpServer(electronApp, database, aiSvc, port = 3000) {
  // 使用 Electron 的 app 对象获取路径
  const appForPath = electronApp || mockApp;
  const baseDir = electronApp
    ? path.join(electronApp.getPath('userData'), 'pm-assistant-system')
    : BASE_DIR;

  // 更新全局 db 和 aiService
  db = database;
  aiService = aiSvc;

  // 静态文件目录
  let distDir;
  if (electronApp && electronApp.isPackaged && process.resourcesPath) {
    // Electron 打包后：dist/ 在 resources/dist/（extraResources 复制）
    distDir = path.join(process.resourcesPath, 'dist');
  } else {
    // 独立运行或开发环境：dist/ 在项目根目录下
    distDir = path.join(__dirname, 'dist');
  }

  // 替换 serveStatic 中的 dist 目录
  const origServeStatic = serveStatic;
  const newServeStatic = (req, res) => {
    let urlPath = req.url.split('?')[0];
    if (urlPath === '/') urlPath = '/index.html';
    const filePath = path.join(distDir, urlPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      // SPA fallback
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      fs.createReadStream(path.join(distDir, 'index.html')).pipe(res);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(filePath).pipe(res);
  };

  const httpServer = http.createServer(async (req, res) => {
    if (req.method === 'OPTIONS') {
      setCorsHeaders(res);
      res.writeHead(204);
      res.end();
      return;
    }
    setCorsHeaders(res);
    const urlPath = req.url.split('?')[0];
    if (urlPath.startsWith('/api/')) {
      await handleApiRequest(req, res, urlPath);
      return;
    }
    newServeStatic(req, res);
  });

  return new Promise((resolve, reject) => {
    httpServer.listen(port, '0.0.0.0', () => {
      // 获取本机局域网 IP
      const networkInterfaces = os.networkInterfaces();
      let localIP = '127.0.0.1';
      for (const name of Object.keys(networkInterfaces)) {
        for (const iface of networkInterfaces[name]) {
          if (iface.family === 'IPv4' && !iface.internal) {
            localIP = iface.address;
            break;
          }
        }
        if (localIP !== '127.0.0.1') break;
      }

      console.log('');
      console.log('  ╔══════════════════════════════════════════════╗');
      console.log('  ║       项目管理助手 - 局域网服务器已启动       ║');
      console.log('  ╠══════════════════════════════════════════════╣');
      console.log(`  ║  本机访问:  http://localhost:${port}              ║`);
      console.log(`  ║  局域网:    http://${localIP}:${port}    ║`);
      console.log('  ╠══════════════════════════════════════════════╣');
      console.log('  ║  默认账号:  admin / admin123                ║');
      console.log('  ║  按 Ctrl+C 停止服务器                        ║');
      console.log('  ╚══════════════════════════════════════════════╝');
      console.log('');

      resolve(httpServer);
    });

    httpServer.on('error', reject);
  });
}

// ============================================================
// 独立运行模式（node server.mjs）
// ============================================================

async function start() {
  console.log('[Server] 正在初始化数据库...');

  // 确保数据目录存在
  const dataDir = path.join(BASE_DIR, 'data', 'pm-assistant-system');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  db = await initDatabase(mockApp);
  aiService = new AIService(db);

  console.log('[Server] 数据库初始化完成');

  await createHttpServer(null, db, aiService, PORT);
}

// 仅在直接运行（node server.mjs）时启动，被 import 时不执行
if (import.meta.url === `file://${process.argv[1]}` || import.meta.url === process.argv[1]) {
  start().catch(err => {
    console.error('[Server] 启动失败:', err);
    process.exit(1);
  });
}
