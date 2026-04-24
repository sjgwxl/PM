/**
 * 项目管理助手系统 - 前端 API 适配器
 * 自动检测运行环境（Electron 或浏览器），统一 API 调用方式
 *
 * Electron 模式：使用 window.api.* (preload.mjs 暴露的 IPC 调用)
 * 浏览器模式：使用 fetch() 调用 HTTP API
 */

// ============================================================
// 环境检测
// ============================================================

const isElectron = !!(window && window.api);

// ============================================================
// HTTP API 客户端（浏览器模式）
// ============================================================

/**
 * 获取存储的 token
 */
function getToken() {
  try {
    return localStorage.getItem('pm_token');
  } catch {
    return null;
  }
}

/**
 * 保存 token
 */
function saveToken(token) {
  try {
    if (token) {
      localStorage.setItem('pm_token', token);
    } else {
      localStorage.removeItem('pm_token');
    }
  } catch {
    // localStorage 不可用时忽略
  }
}

/**
 * 通用 HTTP API 调用
 * @param {string} module - 模块名 (如 'auth', 'projects')
 * @param {string} method - 方法名 (如 'login', 'create')
 * @param {object} [data] - 请求数据
 * @param {boolean} [isGet] - 是否为 GET 请求
 * @returns {Promise<any>} API 返回数据
 */
async function httpApiCall(module, method, data, isGet = false) {
  let url = `/api/${module}/${method}`;

  const options = {
    method: isGet ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
  };

  // 添加认证 token（login 和 restoreSession 除外）
  const publicMethods = ['auth/login', 'auth/restoreSession'];
  if (!publicMethods.includes(`${module}/${method}`)) {
    const token = getToken();
    if (token) {
      options.headers['Authorization'] = `Bearer ${token}`;
    }
  }

  if (isGet && data) {
    // GET 请求：将 data 作为 query params
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(data)) {
      if (value !== undefined && value !== null) {
        params.append(key, typeof value === 'object' ? JSON.stringify(value) : value);
      }
    }
    const queryString = params.toString();
    if (queryString) {
      url += `?${queryString}`;
    }
  } else if (data) {
    // POST 请求：将 data 作为 JSON body
    options.body = JSON.stringify(data);
  }

  const response = await fetch(url, options);
  const result = await response.json();

  // 登录成功时保存 token
  if (module === 'auth' && method === 'login' && result.token) {
    saveToken(result.token);
  }

  // 登出时清除 token
  if (module === 'auth' && method === 'logout') {
    saveToken(null);
  }

  if (result && result._error) {
    const err = new Error(result.message);
    throw err;
  }

  return result;
}

// ============================================================
// 构建 API 代理（匹配 window.api 结构）
// ============================================================

/**
 * 判断方法是否应该使用 GET 请求
 */
const GET_METHODS = new Set([
  'projects:list',
  'projects:getById',
  'projects:getStatistics',
  'tasks:list',
  'tasks:getById',
  'tasks:getKanbanData',
  'tasks:getGanttData',
  'tasks:getComments',
  'milestones:list',
  'documents:list',
  'documents:getById',
  'stakeholders:list',
  'stakeholders:getMatrix',
  'risks:list',
  'risks:getById',
  'risks:getMatrixData',
  'aiAnalysis:list',
  'aiAnalysis:getById',
  'ai:getProviders',
  'todos:list',
  'attachments:list',
  'settings:get',
  'settings:getAll',
  'backup:list',
  'search:global',
  'logs:list',
  'auth:getCurrentUser',
  'auth:getUserList',
]);

/**
 * 为浏览器模式构建 HTTP API 代理
 */
function buildHttpApi() {
  const api = {};

  // --- auth 模块 ---
  api.auth = {
    login: (data) => httpApiCall('auth', 'login', data),
    register: (data) => httpApiCall('auth', 'register', data),
    changePassword: (data) => httpApiCall('auth', 'changePassword', data),
    getCurrentUser: (data) => httpApiCall('auth', 'getCurrentUser', data, true),
    getUserList: (data) => httpApiCall('auth', 'getUserList', data, true),
    updateUser: (data) => httpApiCall('auth', 'updateUser', data),
    deleteUser: (data) => httpApiCall('auth', 'deleteUser', data),
    logout: (data) => httpApiCall('auth', 'logout', data),
    restoreSession: (data) => httpApiCall('auth', 'restoreSession', data),
  };

  // --- projects 模块 ---
  api.projects = {
    create: (data) => httpApiCall('projects', 'create', data),
    getById: (data) => httpApiCall('projects', 'getById', data, true),
    list: (data) => httpApiCall('projects', 'list', data, true),
    update: (data) => httpApiCall('projects', 'update', data),
    delete: (data) => httpApiCall('projects', 'delete', data),
    getStatistics: (data) => httpApiCall('projects', 'getStatistics', data, true),
  };

  // --- tasks 模块 ---
  api.tasks = {
    create: (data) => httpApiCall('tasks', 'create', data),
    getById: (data) => httpApiCall('tasks', 'getById', data, true),
    list: (data) => httpApiCall('tasks', 'list', data, true),
    update: (data) => httpApiCall('tasks', 'update', data),
    delete: (data) => httpApiCall('tasks', 'delete', data),
    updateStatus: (data) => httpApiCall('tasks', 'updateStatus', data),
    getKanbanData: (data) => httpApiCall('tasks', 'getKanbanData', data, true),
    getGanttData: (data) => httpApiCall('tasks', 'getGanttData', data, true),
    addComment: (data) => httpApiCall('tasks', 'addComment', data),
    getComments: (data) => httpApiCall('tasks', 'getComments', data, true),
  };

  // --- milestones 模块 ---
  api.milestones = {
    create: (data) => httpApiCall('milestones', 'create', data),
    list: (data) => httpApiCall('milestones', 'list', data, true),
    update: (data) => httpApiCall('milestones', 'update', data),
    delete: (data) => httpApiCall('milestones', 'delete', data),
  };

  // --- documents 模块 ---
  api.documents = {
    create: (data) => httpApiCall('documents', 'create', data),
    list: (data) => httpApiCall('documents', 'list', data, true),
    update: (data) => httpApiCall('documents', 'update', data),
    delete: (data) => httpApiCall('documents', 'delete', data),
    getById: (data) => httpApiCall('documents', 'getById', data, true),
  };

  // --- stakeholders 模块 ---
  api.stakeholders = {
    create: (data) => httpApiCall('stakeholders', 'create', data),
    list: (data) => httpApiCall('stakeholders', 'list', data, true),
    update: (data) => httpApiCall('stakeholders', 'update', data),
    delete: (data) => httpApiCall('stakeholders', 'delete', data),
    getMatrix: (data) => httpApiCall('stakeholders', 'getMatrix', data, true),
  };

  // --- risks 模块 ---
  api.risks = {
    create: (data) => httpApiCall('risks', 'create', data),
    getById: (data) => httpApiCall('risks', 'getById', data, true),
    list: (data) => httpApiCall('risks', 'list', data, true),
    update: (data) => httpApiCall('risks', 'update', data),
    delete: (data) => httpApiCall('risks', 'delete', data),
    getMatrixData: (data) => httpApiCall('risks', 'getMatrixData', data, true),
  };

  // --- aiAnalysis 模块 ---
  api.aiAnalysis = {
    create: (data) => httpApiCall('aiAnalysis', 'create', data),
    list: (data) => httpApiCall('aiAnalysis', 'list', data, true),
    getById: (data) => httpApiCall('aiAnalysis', 'getById', data, true),
    delete: (data) => httpApiCall('aiAnalysis', 'delete', data),
  };

  // --- ai 模块 ---
  api.ai = {
    chat: (data) => httpApiCall('ai', 'chat', data),
    analyzeTask: (data) => httpApiCall('ai', 'analyzeTask', data),
    suggestSubtasks: (data) => httpApiCall('ai', 'suggestSubtasks', data),
    estimateTime: (data) => httpApiCall('ai', 'estimateTime', data),
    identifyRisks: (data) => httpApiCall('ai', 'identifyRisks', data),
    analyzeProject: (data) => httpApiCall('ai', 'analyzeProject', data),
    assessRisk: (data) => httpApiCall('ai', 'assessRisk', data),
    generateReport: (data) => httpApiCall('ai', 'generateReport', data),
    projectQA: (data) => httpApiCall('ai', 'projectQA', data),
    getProviders: (data) => httpApiCall('ai', 'getProviders', null, true),
    saveApiKey: (data) => httpApiCall('ai', 'saveApiKey', data),
    testConnection: (data) => httpApiCall('ai', 'testConnection', data),
  };

  // --- todos 模块 ---
  api.todos = {
    create: (data) => httpApiCall('todos', 'create', data),
    list: (data) => httpApiCall('todos', 'list', data, true),
    update: (data) => httpApiCall('todos', 'update', data),
    delete: (data) => httpApiCall('todos', 'delete', data),
    updateStatus: (data) => httpApiCall('todos', 'updateStatus', data),
  };

  // --- attachments 模块 ---
  api.attachments = {
    create: (data) => httpApiCall('attachments', 'create', data),
    list: (data) => httpApiCall('attachments', 'list', data, true),
    delete: (data) => httpApiCall('attachments', 'delete', data),
  };

  // --- settings 模块 ---
  api.settings = {
    get: (data) => httpApiCall('settings', 'get', data, true),
    set: (data) => httpApiCall('settings', 'set', data),
    getAll: (data) => httpApiCall('settings', 'getAll', null, true),
    delete: (data) => httpApiCall('settings', 'delete', data),
  };

  // --- backup 模块 ---
  api.backup = {
    create: (data) => httpApiCall('backup', 'create', data),
    restore: (data) => httpApiCall('backup', 'restore', data),
    list: (data) => httpApiCall('backup', 'list', null, true),
    delete: (data) => httpApiCall('backup', 'delete', data),
  };

  // --- search 模块 ---
  api.search = {
    global: (data) => httpApiCall('search', 'global', data, true),
  };

  // --- logs 模块 ---
  api.logs = {
    list: (data) => httpApiCall('logs', 'list', data, true),
    clear: (data) => httpApiCall('logs', 'clear', data),
  };

  // --- dialog 模块（Electron-only，浏览器模式返回错误） ---
  api.dialog = {
    openFile: (data) => Promise.reject(new Error('文件选择对话框仅在 Electron 桌面应用中可用')),
    saveFile: (data) => Promise.reject(new Error('文件保存对话框仅在 Electron 桌面应用中可用')),
    openPath: (data) => Promise.reject(new Error('文件打开功能仅在 Electron 桌面应用中可用')),
  };

  return api;
}

// ============================================================
// 导出统一的 API 接口
// ============================================================

/**
 * 获取 API 实例
 * Electron 模式返回 window.api，浏览器模式返回 HTTP 代理
 */
function getApi() {
  if (isElectron) {
    return window.api;
  }
  return buildHttpApi();
}

export { getApi, isElectron, getToken, saveToken };
export default getApi;
