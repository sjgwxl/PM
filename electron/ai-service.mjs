/**
 * 项目管理助手系统 - AI服务模块
 * 使用 axios 实现，支持多AI提供商（OpenAI兼容格式）
 * ESM 模块
 */

import axios from 'axios';
import CryptoJS from 'crypto-js';

// ============================================================
// Provider 配置（OpenAI 兼容格式）
// ============================================================

const PROVIDERS = {
  deepseek: { name: 'DeepSeek', defaultModel: 'deepseek-chat', baseUrl: 'https://api.deepseek.com/v1' },
  qwen: { name: '通义千问', defaultModel: 'qwen-turbo', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  hunyuan: { name: '腾讯元宝', defaultModel: 'hunyuan-pro', baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1' },
  doubao: { name: '豆包', defaultModel: 'doubao-pro-32k', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
};

// ============================================================
// 加密工具（AES-256-CBC）
// ============================================================

const AES_KEY = 'pm-assistant-aes-key-2026';

/**
 * AES-256-CBC 加密 API Key
 * @param {string} key - 明文密钥
 * @returns {string} 加密后的字符串
 */
function encryptApiKey(key) {
  return CryptoJS.AES.encrypt(key, AES_KEY).toString();
}

/**
 * AES-256-CBC 解密 API Key
 * @param {string} encrypted - 加密后的字符串
 * @returns {string} 明文密钥
 */
function decryptApiKey(encrypted) {
  const bytes = CryptoJS.AES.decrypt(encrypted, AES_KEY);
  return bytes.toString(CryptoJS.enc.Utf8);
}

// ============================================================
// Prompt 模板（中文）
// ============================================================

const PROMPTS = {
  taskSummary: (title, description) =>
    `请为以下任务生成简洁摘要（不超过200字）：\n任务名称：${title}\n任务描述：${description}`,

  subtasks: (description) =>
    `请将以下任务分解为子任务列表，以JSON数组格式返回：\n${description}`,

  timeEstimate: (description) =>
    `请预估以下任务的工作量，返回预计小时数：\n${description}`,

  riskIdentify: (taskData) =>
    `请识别以下任务中的潜在风险，按严重程度排序：\n${taskData}`,

  projectReport: (projectData) =>
    `请基于以下项目信息生成一份详细的项目报告：

## 项目基本信息
- 项目名称：${projectData.name || '未命名'}
- 项目类型：${projectData.type || '未指定'}
- 项目状态：${projectData.status || '未知'}
- 优先级：${projectData.priority || '未设定'}
- 开始日期：${projectData.startDate || '未设定'}
- 结束日期：${projectData.endDate || '未设定'}
- 预算：${projectData.budget || '未设定'}
- 项目经理：${projectData.manager || '未指定'}

## 任务列表
${projectData.tasks ? projectData.tasks.map((t, i) => `${i + 1}. [${t.status}] ${t.title} - ${t.priority}优先级 - 进度${t.progress}%`).join('\n') : '暂无任务数据'}

## 风险列表
${projectData.risks ? projectData.risks.map((r, i) => `${i + 1}. [${r.riskLevel}] ${r.title} - 类别：${r.category} - 状态：${r.status}`).join('\n') : '暂无风险数据'}

## 里程碑
${projectData.milestones ? projectData.milestones.map((m, i) => `${i + 1}. [${m.status}] ${m.name} - 截止日期：${m.dueDate || '未设定'}`).join('\n') : '暂无里程碑数据'}

请按以下结构生成报告：
1. 项目概况总结
2. 进度分析
3. 风险评估
4. 资源与预算分析
5. 问题与建议
6. 下一步行动计划`,

  riskAssess: (riskData) =>
    `请对以下风险进行评估：\n${riskData}\n\n请按以下格式输出：\n## 风险评估结论\n- 风险等级：\n- 发生可能性：\n- 影响程度：\n\n## 成因分析\n\n## 建议应对措施\n\n## 关联风险\n\n## 建议监控指标`,

  projectQA: (question, context) =>
    `你是一个项目管理专家。请基于项目管理知识回答以下问题：\n${question}\n\n项目上下文：${context}`,
};

// ============================================================
// 缓存工具
// ============================================================

/**
 * 生成缓存 key（MD5）
 * @param {string} text - 原始文本
 * @returns {string} MD5 哈希值
 */
function hashKey(text) {
  return CryptoJS.MD5(text).toString();
}

// ============================================================
// AIService 类
// ============================================================

export class AIService {
  /**
   * @param {import('better-sqlite3').Database} db - 数据库实例
   */
  constructor(db) {
    this.db = db;
    this.cache = new Map();
    this.cacheTTL = 24 * 60 * 60 * 1000; // 24小时过期
    this.maxRetries = 3;
    this.timeout = 180000; // 180秒超时
  }

  // --------------------------------------------------------
  // Provider 管理
  // --------------------------------------------------------

  /**
   * 返回提供商列表
   * @returns {Object} PROVIDERS 配置
   */
  getProviders() {
    return PROVIDERS;
  }

  /**
   * 从 settings 表读取当前活跃提供商和模型
   * @returns {{ provider: string, model: string }}
   */
  getActiveProvider() {
    const provider = this._getSetting('ai_provider') || '';
    const model = this._getSetting('ai_model') || '';
    return { provider, model };
  }

  // --------------------------------------------------------
  // API Key 管理
  // --------------------------------------------------------

  /**
   * AES-256-CBC 加密后存入 settings 表
   * @param {string} provider - 提供商标识
   * @param {string} apiKey - 明文 API Key
   */
  saveApiKey(provider, apiKey) {
    const encrypted = encryptApiKey(apiKey);
    const settingKey = `ai_api_key_${provider}`;
    this._setSetting(settingKey, encrypted);
  }

  /**
   * 从 settings 表读取并解密 API Key
   * @param {string} provider - 提供商标识
   * @returns {string|null} 明文 API Key，未设置返回 null
   */
  getApiKey(provider) {
    const settingKey = `ai_api_key_${provider}`;
    const encrypted = this._getSetting(settingKey);
    if (!encrypted) return null;
    try {
      return decryptApiKey(encrypted);
    } catch {
      return null;
    }
  }

  // --------------------------------------------------------
  // 连接测试
  // --------------------------------------------------------

  /**
   * 发送简单请求测试连接
   * @param {string} provider - 提供商标识
   * @param {string} apiKey - API Key
   * @returns {Promise<{ success: boolean, message: string }>}
   */
  async testConnection(provider, apiKey) {
    const config = PROVIDERS[provider];
    if (!config) {
      return { success: false, message: `不支持的提供商: ${provider}` };
    }

    try {
      const response = await axios.post(
        `${config.baseUrl}/chat/completions`,
        {
          model: config.defaultModel,
          messages: [{ role: 'user', content: '你好，请回复"连接成功"' }],
          max_tokens: 50,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          timeout: 30000,
        }
      );

      const reply = response.data?.choices?.[0]?.message?.content || '';
      return { success: true, message: `连接成功，模型回复: ${reply}` };
    } catch (error) {
      const msg = error.response?.data?.error?.message || error.message || '未知错误';
      return { success: false, message: `连接失败: ${msg}` };
    }
  }

  // --------------------------------------------------------
  // 核心对话方法
  // --------------------------------------------------------

  /**
   * 通用对话
   * @param {Array<{ role: string, content: string }>} messages - 消息列表
   * @param {Object} [options={}] - 选项
   * @param {number} [options.maxTokens] - 最大 token 数
   * @param {number} [options.temperature] - 温度
   * @param {string} [options.provider] - 指定提供商
   * @param {string} [options.model] - 指定模型
   * @returns {Promise<string>} AI 回复内容
   */
  async chat(messages, options = {}) {
    const { provider: activeProvider, model: activeModel } = this.getActiveProvider();
    const provider = options.provider || activeProvider;
    const model = options.model || activeModel;

    if (!provider || !PROVIDERS[provider]) {
      throw new Error(`未配置或无效的AI提供商: ${provider}`);
    }

    const apiKey = this.getApiKey(provider);
    if (!apiKey) {
      throw new Error(`未配置 ${PROVIDERS[provider]?.name || provider} 的 API Key`);
    }

    const config = PROVIDERS[provider];
    const maxTokens = options.maxTokens || parseInt(this._getSetting('ai_max_tokens'), 10) || 4096;
    const temperature = options.temperature ?? 0.7;

    const payload = {
      model: model || config.defaultModel,
      messages,
      max_tokens: maxTokens,
      temperature,
    };

    const response = await this._requestWithRetry(provider, config, apiKey, payload);
    return response.data?.choices?.[0]?.message?.content || '';
  }

  /**
   * 流式对话
   * @param {Array<{ role: string, content: string }>} messages - 消息列表
   * @param {Object} [options={}] - 选项
   * @param {string} [options.provider] - 指定提供商
   * @param {string} [options.model] - 指定模型
   * @param {number} [options.maxTokens] - 最大 token 数
   * @param {number} [options.temperature] - 温度
   * @param {Function} onChunk - 接收每个文本块的回调
   * @returns {Promise<string>} 完整回复内容
   */
  async chatStream(messages, options = {}, onChunk) {
    const { provider: activeProvider, model: activeModel } = this.getActiveProvider();
    const provider = options.provider || activeProvider;
    const model = options.model || activeModel;

    if (!provider || !PROVIDERS[provider]) {
      throw new Error(`未配置或无效的AI提供商: ${provider}`);
    }

    const apiKey = this.getApiKey(provider);
    if (!apiKey) {
      throw new Error(`未配置 ${PROVIDERS[provider]?.name || provider} 的 API Key`);
    }

    const config = PROVIDERS[provider];
    const maxTokens = options.maxTokens || parseInt(this._getSetting('ai_max_tokens'), 10) || 4096;
    const temperature = options.temperature ?? 0.7;

    const payload = {
      model: model || config.defaultModel,
      messages,
      max_tokens: maxTokens,
      temperature,
      stream: true,
    };

    let fullContent = '';

    try {
      const response = await axios.post(`${config.baseUrl}/chat/completions`, payload, {
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        timeout: this.timeout,
        responseType: 'stream',
      });

      for await (const chunk of response.data) {
        const data = chunk.toString();
        const lines = data.split('\n').filter((line) => line.startsWith('data: '));

        for (const line of lines) {
          const jsonStr = line.slice(6);
          if (jsonStr.trim() === '[DONE]') continue;

          try {
            const parsed = JSON.parse(jsonStr);
            const delta = parsed.choices?.[0]?.delta?.content;
            if (delta) {
              fullContent += delta;
              if (onChunk) onChunk(delta, fullContent);
            }
          } catch {
            // 忽略解析错误的行
          }
        }
      }
    } catch (error) {
      throw this._formatError(error);
    }

    return fullContent;
  }

  /**
   * 带降级的对话（按配置顺序尝试多个提供商）
   * @param {Array<{ role: string, content: string }>} messages - 消息列表
   * @param {Object} [options={}] - 选项
   * @returns {Promise<{ content: string, provider: string, model: string }>}
   */
  async chatWithFallback(messages, options = {}) {
    const { provider: activeProvider, model: activeModel } = this.getActiveProvider();
    const providerOrder = options.provider
      ? [options.provider]
      : [activeProvider, ...Object.keys(PROVIDERS).filter((p) => p !== activeProvider)];

    const maxTokens = options.maxTokens || parseInt(this._getSetting('ai_max_tokens'), 10) || 4096;
    const temperature = options.temperature ?? 0.7;
    const errors = [];

    for (const provider of providerOrder) {
      if (!provider || !PROVIDERS[provider]) continue;

      const apiKey = this.getApiKey(provider);
      if (!apiKey) {
        errors.push(`${PROVIDERS[provider].name}: 未配置 API Key`);
        continue;
      }

      const config = PROVIDERS[provider];
      const model = options.model || activeModel || config.defaultModel;

      const payload = {
        model,
        messages,
        max_tokens: maxTokens,
        temperature,
      };

      try {
        const response = await this._requestWithRetry(provider, config, apiKey, payload);
        const content = response.data?.choices?.[0]?.message?.content || '';
        return { content, provider, model };
      } catch (error) {
        errors.push(`${PROVIDERS[provider].name}: ${error.message}`);
        continue;
      }
    }

    throw new Error(`所有提供商均不可用:\n${errors.join('\n')}`);
  }

  // --------------------------------------------------------
  // AI 分析功能
  // --------------------------------------------------------

  /**
   * 分析任务，生成摘要
   * @param {Object} taskData - 任务数据 { title, description, ... }
   * @returns {Promise<string>} 任务摘要
   */
  async analyzeTask(taskData) {
    const prompt = PROMPTS.taskSummary(taskData.title || '未命名任务', taskData.description || '无描述');
    return this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 1024 }
    );
  }

  /**
   * 建议子任务分解
   * @param {string} description - 任务描述
   * @returns {Promise<string>} JSON 数组格式的子任务列表
   */
  async suggestSubtasks(description) {
    const prompt = PROMPTS.subtasks(description);
    return this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 2048 }
    );
  }

  /**
   * 预估工时
   * @param {string} description - 任务描述
   * @returns {Promise<string>} 预计小时数
   */
  async estimateTime(description) {
    const prompt = PROMPTS.timeEstimate(description);
    return this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 1024 }
    );
  }

  /**
   * 识别潜在风险
   * @param {Object} taskData - 任务数据
   * @returns {Promise<string>} 风险列表
   */
  async identifyRisks(taskData) {
    const taskStr = typeof taskData === 'string' ? taskData : JSON.stringify(taskData, null, 2);
    const prompt = PROMPTS.riskIdentify(taskStr);
    return this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 2048 }
    );
  }

  /**
   * 分析项目整体状态
   * @param {Object} projectData - 项目数据
   * @returns {Promise<string>} 项目分析结果
   */
  async analyzeProject(projectData) {
    const projectStr = typeof projectData === 'string' ? projectData : JSON.stringify(projectData, null, 2);
    const prompt = `请对以下项目进行整体分析，包括进度、风险、资源等方面：\n${projectStr}`;
    return this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 4096 }
    );
  }

  /**
   * 评估风险
   * @param {Object|string} riskData - 风险数据
   * @returns {Promise<string>} 风险评估报告
   */
  async assessRisk(riskData) {
    const riskStr = typeof riskData === 'string' ? riskData : JSON.stringify(riskData, null, 2);
    const prompt = PROMPTS.riskAssess(riskStr);
    return this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 4096 }
    );
  }

  /**
   * 生成项目报告
   * @param {Object} projectData - 项目数据
   * @returns {Promise<string>} 项目报告
   */
  async generateReport(projectData) {
    const prompt = PROMPTS.projectReport(projectData);
    return this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 4096 }
    );
  }

  /**
   * 智能问答（带缓存）
   * @param {string} question - 问题
   * @param {string} context - 项目上下文
   * @returns {Promise<string>} 回答
   */
  async projectQA(question, context) {
    // 检查缓存
    const cacheKey = hashKey(question + (context || ''));
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < this.cacheTTL) {
      return cached.content;
    }

    const prompt = PROMPTS.projectQA(question, context || '暂无上下文');
    const answer = await this.chat(
      [{ role: 'user', content: prompt }],
      { maxTokens: 2048 }
    );

    // 写入缓存
    this.cache.set(cacheKey, { content: answer, timestamp: Date.now() });

    return answer;
  }

  // --------------------------------------------------------
  // 缓存管理
  // --------------------------------------------------------

  /**
   * 清除缓存
   */
  clearCache() {
    this.cache.clear();
  }

  /**
   * 获取缓存统计
   * @returns {{ size: number, valid: number, expired: number }}
   */
  getCacheStats() {
    let valid = 0;
    let expired = 0;
    const now = Date.now();

    for (const entry of this.cache.values()) {
      if (now - entry.timestamp < this.cacheTTL) {
        valid++;
      } else {
        expired++;
      }
    }

    return {
      size: this.cache.size,
      valid,
      expired,
    };
  }

  // --------------------------------------------------------
  // 内部方法
  // --------------------------------------------------------

  /**
   * 从 settings 表读取配置
   * @param {string} key - 配置键
   * @returns {string|null}
   * @private
   */
  _getSetting(key) {
    try {
      const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      return row ? row.value : null;
    } catch {
      return null;
    }
  }

  /**
   * 写入 settings 表
   * @param {string} key - 配置键
   * @param {string} value - 配置值
   * @private
   */
  _setSetting(key, value) {
    this.db.prepare(`
      INSERT INTO settings (key, value, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
    `).run(key, value);
  }

  /**
   * 带重试机制的请求
   * @param {string} provider - 提供商标识
   * @param {Object} config - 提供商配置
   * @param {string} apiKey - API Key
   * @param {Object} payload - 请求体
   * @returns {Promise<Object>} axios 响应
   * @private
   */
  async _requestWithRetry(provider, config, apiKey, payload) {
    let lastError;
    let retryCount = 0;

    while (retryCount <= this.maxRetries) {
      try {
        const response = await axios.post(`${config.baseUrl}/chat/completions`, payload, {
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          timeout: this.timeout,
        });

        return response;
      } catch (error) {
        lastError = error;
        const status = error.response?.status;

        // 401/403 认证错误，直接报错不重试
        if (status === 401 || status === 403) {
          throw this._formatError(error, `${PROVIDERS[provider].name} 认证失败，请检查 API Key`);
        }

        // 400 请求错误，直接报错不重试
        if (status === 400) {
          throw this._formatError(error, `${PROVIDERS[provider].name} 请求参数错误`);
        }

        retryCount++;

        // 超过最大重试次数
        if (retryCount > this.maxRetries) {
          break;
        }

        // 超时错误：等待5秒后重试
        if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
          console.warn(`[AIService] ${PROVIDERS[provider].name} 请求超时，${5}秒后重试 (${retryCount}/${this.maxRetries})`);
          await this._delay(5000);
          continue;
        }

        // 网络错误：递增等待（2s -> 4s -> 6s）
        if (error.code === 'ECONNREFUSED' || error.code === 'ENOTFOUND' || !error.response) {
          const waitTime = retryCount * 2000;
          console.warn(`[AIService] ${PROVIDERS[provider].name} 网络错误 (${error.code || 'UNKNOWN'})，${waitTime}ms 后重试 (${retryCount}/${this.maxRetries})`);
          await this._delay(waitTime);
          continue;
        }

        // 其他错误：等待2秒后重试
        console.warn(`[AIService] ${PROVIDERS[provider].name} 请求失败 (${status || 'N/A'})，2秒后重试 (${retryCount}/${this.maxRetries})`);
        await this._delay(2000);
      }
    }

    throw this._formatError(lastError, `${PROVIDERS[provider].name} 请求失败，已重试 ${this.maxRetries} 次`);
  }

  /**
   * 格式化错误信息
   * @param {Error} error - 原始错误
   * @param {string} [prefix] - 错误前缀
   * @returns {Error}
   * @private
   */
  _formatError(error, prefix) {
    const apiMessage = error.response?.data?.error?.message;
    const status = error.response?.status;
    const message = prefix
      ? `${prefix}: ${apiMessage || error.message}`
      : apiMessage || error.message;

    const formatted = new Error(message);
    formatted.status = status;
    formatted.code = error.code;
    formatted.originalError = error;
    return formatted;
  }

  /**
   * 延迟工具
   * @param {number} ms - 毫秒
   * @returns {Promise<void>}
   * @private
   */
  _delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
