/**
 * 项目管理助手系统 - Electron 主进程入口
 * ESM 模块
 */

import { app, BrowserWindow, ipcMain, dialog, shell } from 'electron';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { createHttpServer } from '../server.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
import { initDatabase, generateProjectCode, createRecord, getById, getList, updateRecord, deleteRecord, getCount, getStatistics, persistDatabase, dbGet, dbAll, dbRun } from './database.mjs';
import { AIService } from './ai-service.mjs';

// ============================================================
// 全局变量
// ============================================================

let mainWindow = null;
let db = null;
let aiService = null;

// ============================================================
// 窗口创建
// ============================================================

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.mjs'),
    },
  });

  // 开发环境加载 Vite dev server，生产环境加载打包后的文件
  if (process.env.NODE_ENV === 'development' || !app.isPackaged) {
    mainWindow.loadURL('http://localhost:5173');
    // mainWindow.webContents.openDevTools(); // 需要调试时取消注释
  } else {
    // 打包后 dist/ 在 resources/dist/（extraResources 复制）
    const distPath = path.join(process.resourcesPath, 'dist', 'index.html');
    mainWindow.loadFile(distPath);
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// ============================================================
// 应用生命周期
// ============================================================

app.whenReady().then(async () => {
  // 初始化数据库（sql.js 异步初始化）
  db = await initDatabase(app);

  // 从文件恢复用户会话（在任何 IPC 调用之前完成）
  loadSession();

  // 初始化 AI 服务
  aiService = new AIService(db);

  // 注册所有 IPC handlers
  registerAuthHandlers();
  registerProjectHandlers();
  registerTaskHandlers();
  registerMilestoneHandlers();
  registerDocumentHandlers();
  registerStakeholderHandlers();
  registerRiskHandlers();
  registerAiAnalysisHandlers();
  registerAiHandlers();
  registerTodoHandlers();
  registerAttachmentHandlers();
  registerSettingsHandlers();
  registerBackupHandlers();
  registerSearchHandlers();
  registerLogHandlers();
  registerDialogHandlers();

  createWindow();

  // 启动局域网 HTTP 服务器（让其他设备通过浏览器访问）
  try {
    const httpPort = parseInt(process.env.PORT, 10) || 3000;
    await createHttpServer(app, db, aiService, httpPort);
  } catch (err) {
    console.error('[Electron] HTTP 服务器启动失败:', err.message);
    // HTTP 服务器启动失败不影响桌面应用使用
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// ============================================================
// 用户会话管理（主进程级别，通过文件持久化，不依赖前端传递 _userId）
// ============================================================

let globalCurrentUserId = null;

function getSessionFilePath() {
  const userDataPath = app.getPath('userData');
  return path.join(userDataPath, 'pm-assistant-system', '.session');
}

function saveSession(userId) {
  globalCurrentUserId = userId;
  try {
    const sessionDir = path.dirname(getSessionFilePath());
    if (!fs.existsSync(sessionDir)) {
      fs.mkdirSync(sessionDir, { recursive: true });
    }
    fs.writeFileSync(getSessionFilePath(), userId.toString(), 'utf-8');
  } catch (e) {
    console.error('[Session] 保存会话文件失败:', e.message);
  }
}

function loadSession() {
  // 方案1：从会话文件恢复
  try {
    const filePath = getSessionFilePath();
    if (fs.existsSync(filePath)) {
      const userId = fs.readFileSync(filePath, 'utf-8').trim();
      if (userId) {
        globalCurrentUserId = userId;
        console.log('[Session] 从文件恢复会话，userId =', userId);
        return;
      }
    }
  } catch (e) {
    console.error('[Session] 读取会话文件失败:', e.message);
  }

  // 方案2：从数据库查询任意活跃用户（兜底）
  try {
    if (db) {
      const recentUser = dbGet(db,
        'SELECT id FROM users WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1'
      );
      if (recentUser?.id) {
        globalCurrentUserId = recentUser.id;
        console.log('[Session] 从数据库恢复会话（活跃用户），userId =', recentUser.id);
        return;
      }
    }
  } catch (e) {
    console.error('[Session] 从数据库恢复会话失败:', e.message);
  }

  console.log('[Session] 未找到可恢复的会话');
  globalCurrentUserId = null;
}

function clearSession() {
  globalCurrentUserId = null;
  try {
    const filePath = getSessionFilePath();
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch (e) {
    // 忽略
  }
}

// 兼容旧接口
function setCurrentUser(webContentsId, user) {
  saveSession(user?.id || null);
}

function getCurrentUser(webContentsId) {
  return globalCurrentUserId ? { id: globalCurrentUserId } : null;
}

function clearCurrentUser(webContentsId) {
  clearSession();
}

// ============================================================
// 辅助函数
// ============================================================

/**
 * 记录操作日志
 */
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

/**
 * snake_case 转 camelCase
 * 例如：project_id → projectId, due_date → dueDate
 */
function snakeToCamel(str) {
  return str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
}

/**
 * 将对象的 snake_case 键名转为 camelCase（仅转换第一层）
 */
function normalizeData(data) {
  if (!data || typeof data !== 'object') return data;
  const result = {};
  for (const [key, value] of Object.entries(data)) {
    // 跳过以下划线开头的内部字段（如 _userId），不做转换
    if (key.startsWith('_')) {
      result[key] = value;
    } else {
      result[snakeToCamel(key)] = value;
    }
  }
  return result;
}

/**
 * 统一 try-catch 包装 handler
 * sql.js 是内存数据库，每次操作后自动持久化到文件
 * 自动将前端传入的 snake_case 参数转为 camelCase
 * 自动从主进程会话中注入当前用户 ID
 */
function wrapHandler(fn) {
  return async (event, data) => {
    try {
      // 自动将 snake_case 参数转为 camelCase，兼容前端命名风格
      const normalizedData = normalizeData(data);

      // 自动注入当前用户 ID（从主进程会话获取，不依赖前端传递）
      if (normalizedData && typeof normalizedData === 'object') {
        const sessionUser = getCurrentUser(event.sender.id);
        if (sessionUser?.id && !normalizedData._userId) {
          normalizedData._userId = sessionUser.id;
        }
        // 调试：首次调用时打印会话状态
        if (!globalCurrentUserId) {
          console.log('[Session] 警告: globalCurrentUserId 为空，_userId 未注入');
        }
      }

      const result = await fn(event, normalizedData);
      // 每次操作后自动持久化数据库到文件
      if (db && app) {
        try { persistDatabase(db, app); } catch (e) { /* ignore persist error */ }
      }
      return result;
    } catch (err) {
      // 兼容非标准 Error 对象（sql.js 可能抛出没有 message 的对象）
      const errMsg = err?.message || err?.toString?.() || String(err) || '未知错误';
      console.error(`[IPC Error] ${errMsg}`, err);
      return { _error: true, message: errMsg };
    }
  };
}

// ============================================================
// auth 模块
// ============================================================

function registerAuthHandlers() {
  // 登录
  ipcMain.handle('auth:login', wrapHandler(async (_event, data) => {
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

    // 更新最后登录时间
    const now = new Date().toISOString();
    dbRun(db, 'UPDATE users SET last_login_at = ? WHERE id = ?', [now, user.id]);

    addLog(user.id, 'login', 'user', user.id, `用户 ${user.username} 登录`);

    // 生成简单 token（基于用户ID和时间戳）
    const token = Buffer.from(`${user.id}:${now}`).toString('base64');

    // 返回用户信息（不包含密码）
    const { password_hash, ...userInfo } = user;

    // 在主进程中保存用户会话
    setCurrentUser(_event.sender.id, userInfo);
    console.log('[Session] 登录成功，设置 globalCurrentUserId =', userInfo.id);

    return { user: userInfo, token };
  }));

  // 恢复会话（页面刷新后调用，用 token 查找用户）
  ipcMain.handle('auth:restoreSession', wrapHandler(async (_event, data) => {
    const token = data?.token;
    if (!token) return null;

    try {
      const decoded = Buffer.from(token, 'base64').toString('utf-8');
      const userId = decoded.split(':')[0];
      if (!userId) return null;

      const user = getById(db, 'users', userId);
      if (!user || !user.is_active) return null;

      const { password_hash, ...userInfo } = user;
      // 在主进程中恢复会话
      setCurrentUser(_event.sender.id, userInfo);
      return { user: userInfo };
    } catch (e) {
      return null;
    }
  }));

  // 注册（仅 admin 可创建）
  ipcMain.handle('auth:register', wrapHandler(async (event, data) => {
    const { username, password, displayName, role, department, email, phone } = data;
    const currentUserId = data._userId;

    if (!currentUserId) {
      throw new Error('未登录');
    }

    // 验证当前用户是否为 admin
    const currentUser = getById(db, 'users', currentUserId);
    if (!currentUser || currentUser.role !== 'admin') {
      throw new Error('仅管理员可创建用户');
    }

    if (!username || !password) {
      throw new Error('用户名和密码不能为空');
    }

    // 检查用户名是否已存在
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
  }));

  // 修改密码
  ipcMain.handle('auth:changePassword', wrapHandler(async (_event, data) => {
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
  }));

  // 获取当前用户信息
  ipcMain.handle('auth:getCurrentUser', wrapHandler(async (_event, data) => {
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
  }));

  // 获取用户列表
  ipcMain.handle('auth:getUserList', wrapHandler(async (_event, data = {}) => {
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
  }));

  // 更新用户信息
  ipcMain.handle('auth:updateUser', wrapHandler(async (_event, data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('用户ID不能为空');
    }

    // 不允许通过此接口修改密码
    delete updateData.password_hash;
    delete updateData.password;

    const success = updateRecord(db, 'users', id, updateData);
    if (!success) {
      throw new Error('用户不存在或更新失败');
    }

    addLog(data._userId, 'update_user', 'user', id, `更新用户信息 ${id}`);

    return { message: '用户信息更新成功' };
  }));

  // 删除用户（保护最后 admin）
  ipcMain.handle('auth:deleteUser', wrapHandler(async (_event, data) => {
    const { id } = data;
    const currentUserId = data._userId;

    if (!id) {
      throw new Error('用户ID不能为空');
    }

    const user = getById(db, 'users', id);
    if (!user) {
      throw new Error('用户不存在');
    }

    // 如果删除的是 admin，检查是否为最后一个 admin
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
  }));

  // 登出
  ipcMain.handle('auth:logout', wrapHandler(async (_event, data) => {
    const userId = data?.userId;
    if (userId) {
      addLog(userId, 'logout', 'user', userId, '用户登出');
    }
    return { message: '已登出' };
  }));
}

// ============================================================
// projects 模块
// ============================================================

function registerProjectHandlers() {
  // 创建项目
  ipcMain.handle('projects:create', wrapHandler(async (_event, data) => {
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
  }));

  // 获取项目详情
  ipcMain.handle('projects:getById', wrapHandler(async (_event, data) => {
    const project = getById(db, 'projects', data.id);
    if (!project) {
      throw new Error('项目不存在');
    }

    // 权限检查：非管理员只能查看自己参与的项目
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

    // 解析 team_members JSON
    if (project.team_members) {
      try {
        project.team_members = JSON.parse(project.team_members);
      } catch {
        project.team_members = [];
      }
    }

    // 获取项目经理信息
    if (project.manager_id) {
      const manager = getById(db, 'users', project.manager_id);
      if (manager) {
        const { password_hash, ...managerInfo } = manager;
        project.manager = managerInfo;
      }
    }

    return project;
  }));

  // 项目列表
  ipcMain.handle('projects:list', wrapHandler(async (_event, data = {}) => {
    const conditions = [];
    const params = [];

    // 权限过滤：非管理员只能看到自己参与的项目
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

    // 批量计算每个项目的任务进度统计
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
  }));

  // 更新项目
  ipcMain.handle('projects:update', wrapHandler(async (_event, data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('项目ID不能为空');
    }

    // 字段映射：前端驼峰 -> 数据库下划线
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

    // team_members 需要序列化为 JSON
    if (dbData.team_members && Array.isArray(dbData.team_members)) {
      dbData.team_members = JSON.stringify(dbData.team_members);
    }

    const success = updateRecord(db, 'projects', id, dbData);
    if (!success) {
      throw new Error('项目不存在或更新失败');
    }

    addLog(data._userId, 'update_project', 'project', id, `更新项目 ${id}`);

    return { message: '项目更新成功' };
  }));

  // 删除项目（级联）
  ipcMain.handle('projects:delete', wrapHandler(async (_event, data) => {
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
  }));

  // 获取项目统计
  ipcMain.handle('projects:getStatistics', wrapHandler(async (_event, data = {}) => {
    const projectId = data?.projectId;

    if (projectId) {
      // 单项目统计模式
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

      // 任务按状态分组
      const tasksByStatus = dbAll(db, `
        SELECT status, COUNT(*) as count FROM tasks WHERE project_id = ? GROUP BY status
      `, [projectId]);

      // 任务按优先级分组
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
      // 全局统计模式（仪表盘使用）
      const totalProjects = getCount(db, 'projects');
      const totalTasks = getCount(db, 'tasks');
      const totalRisks = getCount(db, 'risks');
      const totalTodos = getCount(db, 'todos');

      // 项目状态分布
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
  }));
}

// ============================================================
// tasks 模块
// ============================================================

function registerTaskHandlers() {
  // 创建任务
  ipcMain.handle('tasks:create', wrapHandler(async (_event, data) => {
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
  }));

  // 获取任务详情
  ipcMain.handle('tasks:getById', wrapHandler(async (_event, data) => {
    const task = getById(db, 'tasks', data.id);
    if (!task) {
      throw new Error('任务不存在');
    }

    // 解析 tags
    if (task.tags) {
      try {
        task.tags = JSON.parse(task.tags);
      } catch {
        task.tags = [];
      }
    }

    // 获取负责人信息
    if (task.assignee_id) {
      const assignee = getById(db, 'users', task.assignee_id);
      if (assignee) {
        const { password_hash, ...assigneeInfo } = assignee;
        task.assignee = assigneeInfo;
      }
    }

    // 获取子任务
    task.subtasks = dbAll(db, 'SELECT * FROM tasks WHERE parent_task_id = ? ORDER BY sort_order', [task.id]);

    return task;
  }));

  // 任务列表
  ipcMain.handle('tasks:list', wrapHandler(async (_event, data = {}) => {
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

    // 仅查询顶级任务（无父任务）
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
  }));

  // 更新任务
  ipcMain.handle('tasks:update', wrapHandler(async (_event, data) => {
    const { id, ...updateData } = data;
    if (!id) {
      throw new Error('任务ID不能为空');
    }

    // 字段映射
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

    // tags 序列化
    if (dbData.tags && Array.isArray(dbData.tags)) {
      dbData.tags = JSON.stringify(dbData.tags);
    }

    const success = updateRecord(db, 'tasks', id, dbData);
    if (!success) {
      throw new Error('任务不存在或更新失败');
    }

    addLog(data._userId, 'update_task', 'task', id, `更新任务 ${id}`);

    return { message: '任务更新成功' };
  }));

  // 删除任务
  ipcMain.handle('tasks:delete', wrapHandler(async (_event, data) => {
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
  }));

  // 更新任务状态
  ipcMain.handle('tasks:updateStatus', wrapHandler(async (_event, data) => {
    const { id, status } = data;
    if (!id || !status) {
      throw new Error('任务ID和状态不能为空');
    }

    const validStatuses = ['todo', 'in_progress', 'review', 'done', 'cancelled'];
    if (!validStatuses.includes(status)) {
      throw new Error(`无效的任务状态: ${status}`);
    }

    const updateData = { status };
    // 如果完成，设置进度为100%
    if (status === 'done') {
      updateData.progress = 100;
    }

    const success = updateRecord(db, 'tasks', id, updateData);
    if (!success) {
      throw new Error('任务不存在或更新失败');
    }

    addLog(data._userId, 'update_task_status', 'task', id, `任务 ${id} 状态变更为 ${status}`);

    return { message: '任务状态更新成功' };
  }));

  // 获取看板数据
  ipcMain.handle('tasks:getKanbanData', wrapHandler(async (_event, data) => {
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

      // 解析 tags
      for (const task of tasks) {
        if (task.tags) {
          try { task.tags = JSON.parse(task.tags); } catch { task.tags = []; }
        }
      }

      kanban[status] = tasks;
    }

    return kanban;
  }));

  // 获取甘特图数据
  ipcMain.handle('tasks:getGanttData', wrapHandler(async (_event, data) => {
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

    // 获取里程碑数据
    const milestones = dbAll(db, `
      SELECT * FROM milestones WHERE project_id = ?
      ORDER BY due_date ASC
    `, [projectId]);

    // 解析 tags
    for (const task of tasks) {
      if (task.tags) {
        try { task.tags = JSON.parse(task.tags); } catch { task.tags = []; }
      }
    }

    return { tasks, milestones };
  }));

  // 添加评论
  ipcMain.handle('tasks:addComment', wrapHandler(async (_event, data) => {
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

    // 获取完整评论信息
    const comment = getById(db, 'task_comments', id);
    const user = getById(db, 'users', userId);
    if (comment && user) {
      comment.user_name = user.display_name || user.username;
      comment.user_avatar = user.avatar;
    }

    addLog(userId, 'add_comment', 'task', taskId, `在任务 ${taskId} 添加评论`);

    return comment;
  }));

  // 获取评论列表
  ipcMain.handle('tasks:getComments', wrapHandler(async (_event, data) => {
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
  }));
}

// ============================================================
// milestones 模块
// ============================================================

function registerMilestoneHandlers() {
  // 创建里程碑
  ipcMain.handle('milestones:create', wrapHandler(async (_event, data) => {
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
  }));

  // 里程碑列表
  ipcMain.handle('milestones:list', wrapHandler(async (_event, data = {}) => {
    return getList(db, 'milestones', {
      project_id: data.projectId,
      status: data.status,
      _page: data._page,
      _limit: data._limit,
    });
  }));

  // 更新里程碑
  ipcMain.handle('milestones:update', wrapHandler(async (_event, data) => {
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
  }));

  // 删除里程碑
  ipcMain.handle('milestones:delete', wrapHandler(async (_event, data) => {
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
  }));
}

// ============================================================
// documents 模块
// ============================================================

function registerDocumentHandlers() {
  // 创建文档记录
  ipcMain.handle('documents:create', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId || data?.project_id;
    const filePath = data?.filePath || data?.file_path;
    let { title, category, fileName, fileSize, fileType, version } = data;

    if (!projectId || !filePath) {
      throw new Error('项目ID和文件路径不能为空');
    }

    // 如果没有传 title，从文件路径中提取文件名
    if (!title) {
      title = path.basename(filePath);
    }
    if (!fileName) {
      fileName = path.basename(filePath);
    }

    // 自动提取文件大小
    if (!fileSize) {
      try {
        const stat = fs.statSync(filePath);
        fileSize = stat.size;
      } catch (e) { /* ignore */ }
    }

    // 自动识别文件类型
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
  }));

  // 文档列表
  ipcMain.handle('documents:list', wrapHandler(async (_event, data = {}) => {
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
  }));

  // 更新文档
  ipcMain.handle('documents:update', wrapHandler(async (_event, data) => {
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
  }));

  // 删除文档
  ipcMain.handle('documents:delete', wrapHandler(async (_event, data) => {
    const { id } = data;
    if (!id) {
      throw new Error('文档ID不能为空');
    }

    // 先获取文档信息，尝试删除物理文件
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
  }));

  // 获取文档详情
  ipcMain.handle('documents:getById', wrapHandler(async (_event, data) => {
    const doc = getById(db, 'documents', data.id);
    if (!doc) {
      throw new Error('文档不存在');
    }
    return doc;
  }));
}

// ============================================================
// stakeholders 模块
// ============================================================

function registerStakeholderHandlers() {
  // 创建干系人
  ipcMain.handle('stakeholders:create', wrapHandler(async (_event, data) => {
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
  }));

  // 干系人列表
  ipcMain.handle('stakeholders:list', wrapHandler(async (_event, data = {}) => {
    return getList(db, 'stakeholders', {
      project_id: data.projectId,
      _page: data._page,
      _limit: data._limit,
    });
  }));

  // 更新干系人
  ipcMain.handle('stakeholders:update', wrapHandler(async (_event, data) => {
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
  }));

  // 删除干系人
  ipcMain.handle('stakeholders:delete', wrapHandler(async (_event, data) => {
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
  }));

  // 获取干系人矩阵数据（按 influence/interest 分组）
  ipcMain.handle('stakeholders:getMatrix', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }

    const stakeholders = dbAll(db, `
      SELECT * FROM stakeholders WHERE project_id = ?
    `, [projectId]);

    // 按影响力和兴趣分组
    const matrix = {
      'high-high': [],       // 重点管理
      'high-medium': [],     // 保持满意
      'high-low': [],        // 监督
      'medium-high': [],     // 保持满意
      'medium-medium': [],   // 保持满意
      'medium-low': [],      // 监督
      'low-high': [],        // 随时告知
      'low-medium': [],      // 随时告知
      'low-low': [],         // 监督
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
  }));
}

// ============================================================
// risks 模块
// ============================================================

function registerRiskHandlers() {
  // 创建风险
  ipcMain.handle('risks:create', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId || data?.project_id;
    const { title, category, description, probability, impact, ownerId, triggerConditions, mitigationPlan, dueDate } = data;

    if (!projectId || !title) {
      throw new Error('项目ID和风险标题不能为空');
    }

    // 数字 1-5 映射到 likelihood 枚举
    const likelihoodMap = { 1: 'rare', 2: 'unlikely', 3: 'possible', 4: 'likely', 5: 'almost_certain' };
    // 数字 1-5 映射到 impact 枚举
    const impactMap = { 1: 'insignificant', 2: 'minor', 3: 'moderate', 4: 'major', 5: 'catastrophic' };
    // 根据 probability * impact 计算风险等级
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
  }));

  // 获取风险详情
  ipcMain.handle('risks:getById', wrapHandler(async (_event, data) => {
    const risk = getById(db, 'risks', data.id);
    if (!risk) {
      throw new Error('风险不存在');
    }

    // 获取负责人信息
    if (risk.owner_id) {
      const owner = getById(db, 'users', risk.owner_id);
      if (owner) {
        const { password_hash, ...ownerInfo } = owner;
        risk.owner = ownerInfo;
      }
    }

    return risk;
  }));

  // 风险列表
  ipcMain.handle('risks:list', wrapHandler(async (_event, data = {}) => {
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
  }));

  // 更新风险
  ipcMain.handle('risks:update', wrapHandler(async (_event, data) => {
    const { id, probability, impact, triggerConditions, mitigationPlan, ...updateData } = data;
    if (!id) {
      throw new Error('风险ID不能为空');
    }

    // 数字 1-5 映射到枚举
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

    // 处理前端数字字段映射
    if (probability !== undefined) {
      dbData.likelihood = likelihoodMap[Number(probability)] || 'possible';
      // 重新计算风险等级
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
  }));

  // 删除风险
  ipcMain.handle('risks:delete', wrapHandler(async (_event, data) => {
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
  }));

  // 获取风险矩阵数据（5x5 矩阵）
  ipcMain.handle('risks:getMatrixData', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }

    const risks = dbAll(db, `
      SELECT * FROM risks WHERE project_id = ?
    `, [projectId]);

    const likelihoods = ['rare', 'unlikely', 'possible', 'likely', 'almost_certain'];
    const impacts = ['insignificant', 'minor', 'moderate', 'major', 'catastrophic'];

    // 构建 5x5 矩阵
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
  }));
}

// ============================================================
// aiAnalysis 模块
// ============================================================

function registerAiAnalysisHandlers() {
  // 创建 AI 分析记录
  ipcMain.handle('aiAnalysis:create', wrapHandler(async (_event, data) => {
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
  }));

  // AI 分析列表
  ipcMain.handle('aiAnalysis:list', wrapHandler(async (_event, data = {}) => {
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
  }));

  // 获取 AI 分析详情
  ipcMain.handle('aiAnalysis:getById', wrapHandler(async (_event, data) => {
    const analysis = getById(db, 'ai_analyses', data.id);
    if (!analysis) {
      throw new Error('分析记录不存在');
    }
    return analysis;
  }));

  // 删除 AI 分析记录
  ipcMain.handle('aiAnalysis:delete', wrapHandler(async (_event, data) => {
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
  }));
}

// ============================================================
// ai 模块（调用 AIService）
// ============================================================

function registerAiHandlers() {
  // AI 对话
  ipcMain.handle('ai:chat', wrapHandler(async (_event, data) => {
    const { messages, options } = data;
    if (!messages || !Array.isArray(messages)) {
      throw new Error('消息列表不能为空');
    }
    const result = await aiService.chat(messages, options);
    return { content: result };
  }));

  // 分析任务
  ipcMain.handle('ai:analyzeTask', wrapHandler(async (_event, data) => {
    const { taskData } = data;
    if (!taskData) {
      throw new Error('任务数据不能为空');
    }
    const result = await aiService.analyzeTask(taskData);
    return { content: result };
  }));

  // 建议子任务
  ipcMain.handle('ai:suggestSubtasks', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    // 获取项目描述作为上下文
    const project = getById(db, 'projects', projectId);
    const description = data?.description || project?.description || project?.name || '';
    const result = await aiService.suggestSubtasks(description);
    return { content: result };
  }));

  // 预估工时
  ipcMain.handle('ai:estimateTime', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    const project = getById(db, 'projects', projectId);
    const description = data?.description || project?.description || project?.name || '';
    const result = await aiService.estimateTime(description);
    return { content: result };
  }));

  // 识别风险
  ipcMain.handle('ai:identifyRisks', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    const project = getById(db, 'projects', projectId);
    const taskData = data?.taskData || { description: project?.description || project?.name || '' };
    const result = await aiService.identifyRisks(taskData);
    return { content: result };
  }));

  // 分析项目
  ipcMain.handle('ai:analyzeProject', wrapHandler(async (_event, data) => {
    const projectId = data?.projectId || data?.project_id;
    if (!projectId) {
      throw new Error('项目ID不能为空');
    }
    // 从数据库获取完整项目数据
    const projectData = getById(db, 'projects', projectId);
    if (!projectData) {
      throw new Error('项目不存在');
    }
    const result = await aiService.analyzeProject(projectData);
    return { content: result };
  }));

  // 评估风险
  ipcMain.handle('ai:assessRisk', wrapHandler(async (_event, data) => {
    // 兼容前端传入扁平字段或聚合对象
    const riskData = data?.riskData || data;
    if (!riskData || (!riskData.title && !riskData.riskId)) {
      throw new Error('风险数据不能为空');
    }
    const result = await aiService.assessRisk(riskData);
    return { content: result };
  }));

  // 生成报告
  ipcMain.handle('ai:generateReport', wrapHandler(async (_event, data) => {
    const { projectData } = data;
    if (!projectData) {
      throw new Error('项目数据不能为空');
    }
    const result = await aiService.generateReport(projectData);
    return { content: result };
  }));

  // 项目问答
  ipcMain.handle('ai:projectQA', wrapHandler(async (_event, data) => {
    const { question, context } = data;
    if (!question) {
      throw new Error('问题不能为空');
    }
    const result = await aiService.projectQA(question, context);
    return { content: result };
  }));

  // 获取 AI 提供商列表
  ipcMain.handle('ai:getProviders', wrapHandler(async () => {
    return aiService.getProviders();
  }));

  // 保存 API Key
  ipcMain.handle('ai:saveApiKey', wrapHandler(async (_event, data) => {
    const { provider, apiKey } = data;
    if (!provider || !apiKey) {
      throw new Error('提供商和 API Key 不能为空');
    }
    aiService.saveApiKey(provider, apiKey);
    addLog(data._userId, 'save_api_key', 'setting', null, `保存 ${provider} API Key`);
    return { message: 'API Key 保存成功' };
  }));

  // 测试连接
  ipcMain.handle('ai:testConnection', wrapHandler(async (_event, data) => {
    const { provider, apiKey } = data;
    if (!provider || !apiKey) {
      throw new Error('提供商和 API Key 不能为空');
    }
    const result = await aiService.testConnection(provider, apiKey);
    return result;
  }));
}

// ============================================================
// todos 模块
// ============================================================

function registerTodoHandlers() {
  // 创建待办
  ipcMain.handle('todos:create', wrapHandler(async (_event, data) => {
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
  }));

  // 待办列表
  ipcMain.handle('todos:list', wrapHandler(async (_event, data = {}) => {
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
  }));

  // 更新待办
  ipcMain.handle('todos:update', wrapHandler(async (_event, data) => {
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
  }));

  // 更新待办状态
  ipcMain.handle('todos:updateStatus', wrapHandler(async (_event, data) => {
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
  }));

  // 删除待办
  ipcMain.handle('todos:delete', wrapHandler(async (_event, data) => {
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
  }));
}

// ============================================================
// attachments 模块
// ============================================================

function registerAttachmentHandlers() {
  // 创建附件记录
  ipcMain.handle('attachments:create', wrapHandler(async (_event, data) => {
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
  }));

  // 附件列表
  ipcMain.handle('attachments:list', wrapHandler(async (_event, data = {}) => {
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
  }));

  // 删除附件
  ipcMain.handle('attachments:delete', wrapHandler(async (_event, data) => {
    const { id } = data;
    if (!id) {
      throw new Error('附件ID不能为空');
    }

    // 尝试删除物理文件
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
  }));
}

// ============================================================
// settings 模块
// ============================================================

function registerSettingsHandlers() {
  // 获取单个设置
  ipcMain.handle('settings:get', wrapHandler(async (_event, data) => {
    const { key } = data;
    if (!key) {
      throw new Error('设置键不能为空');
    }

    const row = dbGet(db, 'SELECT * FROM settings WHERE key = ?', [key]);
    return row || null;
  }));

  // 设置单个值
  ipcMain.handle('settings:set', wrapHandler(async (_event, data) => {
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
  }));

  // 获取所有设置
  ipcMain.handle('settings:getAll', wrapHandler(async () => {
    const rows = dbAll(db, 'SELECT * FROM settings ORDER BY key');
    const settings = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    return settings;
  }));

  // 删除设置
  ipcMain.handle('settings:delete', wrapHandler(async (_event, data) => {
    const { key } = data;
    if (!key) {
      throw new Error('设置键不能为空');
    }

    const success = deleteRecord(db, 'settings', key);
    if (!success) {
      throw new Error('设置不存在或删除失败');
    }

    return { message: '设置删除成功' };
  }));
}

// ============================================================
// backup 模块
// ============================================================

function registerBackupHandlers() {
  // 创建备份
  ipcMain.handle('backup:create', wrapHandler(async (_event, data) => {
    try {
      const userDataPath = app.getPath('userData');
      const dbDir = path.join(userDataPath, 'pm-assistant-system');
      const dbPath = path.join(dbDir, 'pm-assistant.db');
      const backupDir = path.join(dbDir, 'backups');

      // 确保备份目录存在
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }

      // 生成备份文件名（带时间戳）
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFileName = `pm-assistant-backup-${timestamp}.db`;
      const backupPath = path.join(backupDir, backupFileName);

      // 复制数据库文件
      fs.copyFileSync(dbPath, backupPath);

      addLog(data?._userId, 'create_backup', 'system', null, `创建数据库备份 ${backupFileName}`);

      return { message: '备份创建成功', fileName: backupFileName, path: backupPath };
    } catch (err) {
      throw new Error(`备份失败: ${err.message}`);
    }
  }));

  // 从备份恢复
  ipcMain.handle('backup:restore', wrapHandler(async (_event, data) => {
    try {
      const { fileName } = data;
      if (!fileName) {
        throw new Error('备份文件名不能为空');
      }

      const userDataPath = app.getPath('userData');
      const dbDir = path.join(userDataPath, 'pm-assistant-system');
      const dbPath = path.join(dbDir, 'pm-assistant.db');
      const backupDir = path.join(dbDir, 'backups');
      const backupPath = path.join(backupDir, fileName);

      // 检查备份文件是否存在
      if (!fs.existsSync(backupPath)) {
        throw new Error('备份文件不存在');
      }

      // 先自动备份当前数据库
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const preBackupFileName = `pm-assistant-pre-restore-${timestamp}.db`;
      const preBackupPath = path.join(backupDir, preBackupFileName);
      fs.copyFileSync(dbPath, preBackupPath);

      // 从备份恢复
      fs.copyFileSync(backupPath, dbPath);

      // 重新打开数据库连接
      if (db) {
        db.close();
      }
      db = await initDatabase(app);

      // 重新初始化 AI 服务
      if (aiService) {
        aiService = new AIService(db);
      }

      addLog(data?._userId, 'restore_backup', 'system', null, `从备份 ${fileName} 恢复数据库`);

      return { message: '数据库恢复成功', preBackup: preBackupFileName };
    } catch (err) {
      throw new Error(`恢复失败: ${err.message}`);
    }
  }));

  // 列出备份文件
  ipcMain.handle('backup:list', wrapHandler(async () => {
    try {
      const userDataPath = app.getPath('userData');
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
  }));

  // 删除备份
  ipcMain.handle('backup:delete', wrapHandler(async (_event, data) => {
    const { fileName } = data;
    if (!fileName) {
      throw new Error('备份文件名不能为空');
    }

    const userDataPath = app.getPath('userData');
    const dbDir = path.join(userDataPath, 'pm-assistant-system');
    const backupDir = path.join(dbDir, 'backups');
    const backupPath = path.join(backupDir, fileName);

    if (!fs.existsSync(backupPath)) {
      throw new Error('备份文件不存在');
    }

    fs.unlinkSync(backupPath);

    addLog(data?._userId, 'delete_backup', 'system', null, `删除备份 ${fileName}`);

    return { message: '备份删除成功' };
  }));
}

// ============================================================
// search 模块
// ============================================================

function registerSearchHandlers() {
  // 全局搜索
  ipcMain.handle('search:global', wrapHandler(async (_event, data) => {
    const { keyword, types } = data;
    if (!keyword) {
      throw new Error('搜索关键词不能为空');
    }

    const searchKeyword = `%${keyword}%`;
    const results = {};

    // 搜索范围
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

    // 统计总结果数
    const totalResults = Object.values(results).reduce((sum, arr) => sum + arr.length, 0);

    return { results, totalResults };
  }));
}

// ============================================================
// logs 模块
// ============================================================

function registerLogHandlers() {
  // 查询日志
  ipcMain.handle('logs:list', wrapHandler(async (_event, data = {}) => {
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
  }));

  // 清除日志
  ipcMain.handle('logs:clear', wrapHandler(async (_event, data) => {
    const { beforeDate } = data || {};

    if (beforeDate) {
      const result = dbRun(db, 'DELETE FROM operation_logs WHERE created_at < ?', [beforeDate]);
      return { message: `已清除 ${result.changes} 条日志`, deleted: result.changes };
    } else {
      const result = dbRun(db, 'DELETE FROM operation_logs', );
      addLog(data?._userId, 'clear_logs', 'system', null, '清除所有操作日志');
      return { message: `已清除全部 ${result.changes} 条日志`, deleted: result.changes };
    }
  }));
}

// ============================================================
// dialog 模块
// ============================================================

function registerDialogHandlers() {
  // 打开文件选择对话框
  ipcMain.handle('dialog:openFile', wrapHandler(async (_event, data = {}) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: data.title || '选择文件',
      defaultPath: data.defaultPath || undefined,
      buttonLabel: data.buttonLabel || '选择',
      filters: data.filters || [
        { name: '所有文件', extensions: ['*'] },
      ],
      properties: data.properties || ['openFile'],
    });

    if (result.canceled) {
      return { canceled: true, filePaths: [] };
    }

    return { canceled: false, filePaths: result.filePaths };
  }));

  // 保存文件对话框
  ipcMain.handle('dialog:saveFile', wrapHandler(async (_event, data = {}) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: data.title || '保存文件',
      defaultPath: data.defaultPath || undefined,
      buttonLabel: data.buttonLabel || '保存',
      filters: data.filters || [
        { name: '所有文件', extensions: ['*'] },
      ],
    });

    if (result.canceled) {
      return { canceled: true, filePath: '' };
    }

    return { canceled: false, filePath: result.filePath };
  }));

  // 打开文件/文件夹（用系统默认程序）
  ipcMain.handle('dialog:openPath', wrapHandler(async (_event, data) => {
    const filePath = data?.filePath || data?.file_path;
    if (!filePath) {
      throw new Error('文件路径不能为空');
    }
    await shell.openPath(filePath);
    return { success: true };
  }));
}
