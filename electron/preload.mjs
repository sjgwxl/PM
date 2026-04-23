/**
 * 项目管理助手系统 - 预加载脚本
 * 使用 contextBridge 将 IPC 调用安全地暴露给渲染进程
 */

const { contextBridge, ipcRenderer } = require('electron');

// 统一 IPC 调用包装器：将后端返回的 _error 对象转为 rejected Promise
function ipc(channel, data) {
  return ipcRenderer.invoke(channel, data).then(result => {
    if (result && result._error) {
      const err = new Error(result.message);
      throw err;
    }
    return result;
  });
}

contextBridge.exposeInMainWorld('api', {

  // ============================================================
  // auth 模块
  // ============================================================
  auth: {
    login: (data) => ipc('auth:login', data),
    register: (data) => ipc('auth:register', data),
    changePassword: (data) => ipc('auth:changePassword', data),
    getCurrentUser: (data) => ipc('auth:getCurrentUser', data),
    getUserList: (data) => ipc('auth:getUserList', data),
    updateUser: (data) => ipc('auth:updateUser', data),
    deleteUser: (data) => ipc('auth:deleteUser', data),
    logout: (data) => ipc('auth:logout', data),
    restoreSession: (data) => ipc('auth:restoreSession', data),
  },

  // ============================================================
  // projects 模块
  // ============================================================
  projects: {
    create: (data) => ipc('projects:create', data),
    getById: (data) => ipc('projects:getById', data),
    list: (data) => ipc('projects:list', data),
    update: (data) => ipc('projects:update', data),
    delete: (data) => ipc('projects:delete', data),
    getStatistics: (data) => ipc('projects:getStatistics', data),
  },

  // ============================================================
  // tasks 模块
  // ============================================================
  tasks: {
    create: (data) => ipc('tasks:create', data),
    getById: (data) => ipc('tasks:getById', data),
    list: (data) => ipc('tasks:list', data),
    update: (data) => ipc('tasks:update', data),
    delete: (data) => ipc('tasks:delete', data),
    updateStatus: (data) => ipc('tasks:updateStatus', data),
    getKanbanData: (data) => ipc('tasks:getKanbanData', data),
    getGanttData: (data) => ipc('tasks:getGanttData', data),
    addComment: (data) => ipc('tasks:addComment', data),
    getComments: (data) => ipc('tasks:getComments', data),
  },

  // ============================================================
  // milestones 模块
  // ============================================================
  milestones: {
    create: (data) => ipc('milestones:create', data),
    list: (data) => ipc('milestones:list', data),
    update: (data) => ipc('milestones:update', data),
    delete: (data) => ipc('milestones:delete', data),
  },

  // ============================================================
  // documents 模块
  // ============================================================
  documents: {
    create: (data) => ipc('documents:create', data),
    list: (data) => ipc('documents:list', data),
    update: (data) => ipc('documents:update', data),
    delete: (data) => ipc('documents:delete', data),
    getById: (data) => ipc('documents:getById', data),
  },

  // ============================================================
  // stakeholders 模块
  // ============================================================
  stakeholders: {
    create: (data) => ipc('stakeholders:create', data),
    list: (data) => ipc('stakeholders:list', data),
    update: (data) => ipc('stakeholders:update', data),
    delete: (data) => ipc('stakeholders:delete', data),
    getMatrix: (data) => ipc('stakeholders:getMatrix', data),
  },

  // ============================================================
  // risks 模块
  // ============================================================
  risks: {
    create: (data) => ipc('risks:create', data),
    getById: (data) => ipc('risks:getById', data),
    list: (data) => ipc('risks:list', data),
    update: (data) => ipc('risks:update', data),
    delete: (data) => ipc('risks:delete', data),
    getMatrixData: (data) => ipc('risks:getMatrixData', data),
  },

  // ============================================================
  // aiAnalysis 模块
  // ============================================================
  aiAnalysis: {
    create: (data) => ipc('aiAnalysis:create', data),
    list: (data) => ipc('aiAnalysis:list', data),
    getById: (data) => ipc('aiAnalysis:getById', data),
    delete: (data) => ipc('aiAnalysis:delete', data),
  },

  // ============================================================
  // ai 模块
  // ============================================================
  ai: {
    chat: (data) => ipc('ai:chat', data),
    analyzeTask: (data) => ipc('ai:analyzeTask', data),
    suggestSubtasks: (data) => ipc('ai:suggestSubtasks', data),
    estimateTime: (data) => ipc('ai:estimateTime', data),
    identifyRisks: (data) => ipc('ai:identifyRisks', data),
    analyzeProject: (data) => ipc('ai:analyzeProject', data),
    assessRisk: (data) => ipc('ai:assessRisk', data),
    generateReport: (data) => ipc('ai:generateReport', data),
    projectQA: (data) => ipc('ai:projectQA', data),
    getProviders: (data) => ipc('ai:getProviders', data),
    saveApiKey: (data) => ipc('ai:saveApiKey', data),
    testConnection: (data) => ipc('ai:testConnection', data),
  },

  // ============================================================
  // todos 模块
  // ============================================================
  todos: {
    create: (data) => ipc('todos:create', data),
    list: (data) => ipc('todos:list', data),
    update: (data) => ipc('todos:update', data),
    delete: (data) => ipc('todos:delete', data),
    updateStatus: (data) => ipc('todos:updateStatus', data),
  },

  // ============================================================
  // attachments 模块
  // ============================================================
  attachments: {
    create: (data) => ipc('attachments:create', data),
    list: (data) => ipc('attachments:list', data),
    delete: (data) => ipc('attachments:delete', data),
  },

  // ============================================================
  // settings 模块
  // ============================================================
  settings: {
    get: (data) => ipc('settings:get', data),
    set: (data) => ipc('settings:set', data),
    getAll: (data) => ipc('settings:getAll', data),
    delete: (data) => ipc('settings:delete', data),
  },

  // ============================================================
  // backup 模块
  // ============================================================
  backup: {
    create: (data) => ipc('backup:create', data),
    restore: (data) => ipc('backup:restore', data),
    list: (data) => ipc('backup:list', data),
    delete: (data) => ipc('backup:delete', data),
  },

  // ============================================================
  // search 模块
  // ============================================================
  search: {
    global: (data) => ipc('search:global', data),
  },

  // ============================================================
  // logs 模块
  // ============================================================
  logs: {
    list: (data) => ipc('logs:list', data),
    clear: (data) => ipc('logs:clear', data),
  },

  // ============================================================
  // dialog 模块
  // ============================================================
  dialog: {
    openFile: (data) => ipc('dialog:openFile', data),
    saveFile: (data) => ipc('dialog:saveFile', data),
    openPath: (data) => ipc('dialog:openPath', data),
  },
});
