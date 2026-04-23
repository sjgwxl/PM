<template>
  <div class="settings-view">
    <el-tabs v-model="activeTab" type="border-card" class="settings-tabs">

      <!-- Tab 1: 个人设置 -->
      <el-tab-pane label="个人设置" name="profile">
        <div class="tab-content">
          <h3 class="section-title">修改密码</h3>
          <el-form
            ref="passwordFormRef"
            :model="passwordForm"
            :rules="passwordRules"
            label-width="120px"
            label-position="right"
            style="max-width: 480px"
          >
            <el-form-item label="当前密码" prop="currentPassword">
              <el-input
                v-model="passwordForm.currentPassword"
                type="password"
                placeholder="请输入当前密码"
                show-password
              />
            </el-form-item>
            <el-form-item label="新密码" prop="newPassword">
              <el-input
                v-model="passwordForm.newPassword"
                type="password"
                placeholder="请输入新密码（至少6位）"
                show-password
              />
            </el-form-item>
            <el-form-item label="确认新密码" prop="confirmPassword">
              <el-input
                v-model="passwordForm.confirmPassword"
                type="password"
                placeholder="请再次输入新密码"
                show-password
              />
            </el-form-item>
            <el-form-item>
              <el-button type="primary" :loading="changingPassword" @click="handleChangePassword">
                修改密码
              </el-button>
              <el-button @click="resetPasswordForm">重置</el-button>
            </el-form-item>
          </el-form>
        </div>
      </el-tab-pane>

      <!-- Tab 2: AI服务配置 -->
      <el-tab-pane label="AI服务配置" name="ai">
        <div class="tab-content">
          <h3 class="section-title">AI 提供商配置</h3>
          <el-form
            ref="aiFormRef"
            :model="aiForm"
            :rules="aiRules"
            label-width="120px"
            label-position="right"
            style="max-width: 560px"
          >
            <el-form-item label="提供商" prop="provider">
              <el-select v-model="aiForm.provider" placeholder="请选择AI提供商" style="width: 100%">
                <el-option label="DeepSeek" value="deepseek" />
                <el-option label="通义千问" value="tongyi" />
                <el-option label="腾讯元宝" value="tencent" />
                <el-option label="豆包" value="doubao" />
              </el-select>
            </el-form-item>
            <el-form-item label="API Key" prop="apiKey">
              <el-input
                v-model="aiForm.apiKey"
                type="password"
                placeholder="请输入API Key"
                show-password
              />
            </el-form-item>
            <el-form-item label="模型名称" prop="model">
              <el-input
                v-model="aiForm.model"
                placeholder="请输入模型名称，如 deepseek-chat"
              />
            </el-form-item>
            <el-form-item>
              <el-button type="success" :loading="testingConnection" @click="handleTestConnection">
                测试连接
              </el-button>
              <el-button type="primary" :loading="savingAiConfig" @click="handleSaveAiConfig">
                保存配置
              </el-button>
            </el-form-item>
          </el-form>

          <el-divider />

          <h3 class="section-title">降级顺序配置</h3>
          <p class="section-desc">拖拽调整AI提供商的优先级顺序，当首选提供商不可用时将自动降级到下一个。</p>
          <div class="sortable-list">
            <div
              v-for="(item, index) in fallbackOrder"
              :key="item.value"
              class="sortable-item"
              :draggable="true"
              @dragstart="onDragStart(index, $event)"
              @dragover.prevent="onDragOver(index, $event)"
              @drop="onDrop(index)"
              @dragend="onDragEnd"
            >
              <div class="drag-handle">
                <el-icon><Rank /></el-icon>
              </div>
              <span class="sort-index">{{ index + 1 }}</span>
              <span class="provider-name">{{ item.label }}</span>
              <el-tag size="small" :type="item.configured ? 'success' : 'info'">
                {{ item.configured ? '已配置' : '未配置' }}
              </el-tag>
            </div>
          </div>
        </div>
      </el-tab-pane>

      <!-- Tab 3: 数据备份 -->
      <el-tab-pane label="数据备份" name="backup">
        <div class="tab-content">
          <div class="backup-header">
            <h3 class="section-title">备份管理</h3>
            <el-button type="primary" :icon="FolderAdd" :loading="creatingBackup" @click="handleCreateBackup">
              创建备份
            </el-button>
          </div>
          <el-table :data="backupList" v-loading="loadingBackups" stripe style="width: 100%">
            <el-table-column prop="filename" label="文件名" min-width="200" show-overflow-tooltip />
            <el-table-column prop="size" label="大小" width="120">
              <template #default="{ row }">
                {{ formatFileSize(row.size) }}
              </template>
            </el-table-column>
            <el-table-column prop="created_at" label="创建时间" width="200">
              <template #default="{ row }">
                {{ formatDateTime(row.created_at) }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="180" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" link size="small" @click="handleRestore(row)">
                  恢复
                </el-button>
                <el-popconfirm
                  title="确定要删除此备份吗？此操作不可恢复。"
                  confirm-button-text="确定"
                  cancel-button-text="取消"
                  @confirm="handleDeleteBackup(row)"
                >
                  <template #reference>
                    <el-button type="danger" link size="small">删除</el-button>
                  </template>
                </el-popconfirm>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!loadingBackups && backupList.length === 0" description="暂无备份数据" />
        </div>
      </el-tab-pane>

      <!-- Tab 4: 系统信息 -->
      <el-tab-pane label="系统信息" name="system">
        <div class="tab-content">
          <h3 class="section-title">系统信息</h3>
          <el-descriptions :column="2" border class="system-info-table">
            <el-descriptions-item label="系统版本">
              {{ systemInfo.version || '1.0.0' }}
            </el-descriptions-item>
            <el-descriptions-item label="运行环境">
              {{ systemInfo.platform || 'Electron' }}
            </el-descriptions-item>
            <el-descriptions-item label="数据库路径">
              <span class="db-path">{{ systemInfo.dbPath || '本地 SQLite' }}</span>
            </el-descriptions-item>
            <el-descriptions-item label="数据目录">
              {{ systemInfo.dataDir || '-' }}
            </el-descriptions-item>
          </el-descriptions>

          <el-divider />

          <h3 class="section-title">数据统计</h3>
          <el-descriptions :column="2" border class="system-info-table">
            <el-descriptions-item label="项目总数">
              <el-tag>{{ systemStats.totalProjects || 0 }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="任务总数">
              <el-tag type="success">{{ systemStats.totalTasks || 0 }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="用户总数">
              <el-tag type="warning">{{ systemStats.totalUsers || 0 }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="风险总数">
              <el-tag type="danger">{{ systemStats.totalRisks || 0 }}</el-tag>
            </el-descriptions-item>
            <el-descriptions-item label="数据库大小">
              {{ formatFileSize(systemStats.dbSize || 0) }}
            </el-descriptions-item>
            <el-descriptions-item label="备份数量">
              {{ systemStats.backupCount || 0 }}
            </el-descriptions-item>
          </el-descriptions>
        </div>
      </el-tab-pane>

    </el-tabs>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { ElMessage, ElMessageBox } from 'element-plus'
import { FolderAdd } from '@element-plus/icons-vue'

const router = useRouter()
const authStore = useAuthStore()

// 当前激活的标签页
const activeTab = ref('profile')

// ==================== Tab 1: 个人设置 ====================
const passwordFormRef = ref(null)
const changingPassword = ref(false)

const passwordForm = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: ''
})

const validateConfirmPassword = (rule, value, callback) => {
  if (value !== passwordForm.newPassword) {
    callback(new Error('两次输入的密码不一致'))
  } else {
    callback()
  }
}

const passwordRules = {
  currentPassword: [
    { required: true, message: '请输入当前密码', trigger: 'blur' }
  ],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 6, message: '新密码长度不能少于6位', trigger: 'blur' }
  ],
  confirmPassword: [
    { required: true, message: '请确认新密码', trigger: 'blur' },
    { validator: validateConfirmPassword, trigger: 'blur' }
  ]
}

async function handleChangePassword() {
  const valid = await passwordFormRef.value.validate().catch(() => false)
  if (!valid) return

  changingPassword.value = true
  try {
    await window.api.auth.changePassword({
      currentPassword: passwordForm.currentPassword,
      newPassword: passwordForm.newPassword
    })
    ElMessage.success('密码修改成功，请重新登录')
    // 清除登录状态
    authStore.logout()
    setTimeout(() => {
      router.push('/login')
    }, 1000)
  } catch (error) {
    console.error('修改密码失败:', error)
    ElMessage.error(error.message || '修改密码失败')
  } finally {
    changingPassword.value = false
  }
}

function resetPasswordForm() {
  if (passwordFormRef.value) {
    passwordFormRef.value.resetFields()
  }
}

// ==================== Tab 2: AI服务配置 ====================
const aiFormRef = ref(null)
const testingConnection = ref(false)
const savingAiConfig = ref(false)

const aiForm = reactive({
  provider: '',
  apiKey: '',
  model: ''
})

const aiRules = {
  provider: [{ required: true, message: '请选择AI提供商', trigger: 'change' }],
  apiKey: [{ required: true, message: '请输入API Key', trigger: 'blur' }],
  model: [{ required: true, message: '请输入模型名称', trigger: 'blur' }]
}

// 降级顺序
const fallbackOrder = ref([
  { value: 'deepseek', label: 'DeepSeek', configured: false },
  { value: 'tongyi', label: '通义千问', configured: false },
  { value: 'tencent', label: '腾讯元宝', configured: false },
  { value: 'doubao', label: '豆包', configured: false }
])

// 拖拽排序相关
const dragIndex = ref(null)

function onDragStart(index, event) {
  dragIndex.value = index
  event.dataTransfer.effectAllowed = 'move'
  event.target.style.opacity = '0.5'
}

function onDragOver(index, event) {
  event.dataTransfer.dropEffect = 'move'
}

function onDrop(index) {
  if (dragIndex.value === null || dragIndex.value === index) return
  const item = fallbackOrder.value.splice(dragIndex.value, 1)[0]
  fallbackOrder.value.splice(index, 0, item)
  dragIndex.value = null
}

function onDragEnd(event) {
  event.target.style.opacity = '1'
  dragIndex.value = null
}

async function handleTestConnection() {
  const valid = await aiFormRef.value.validate().catch(() => false)
  if (!valid) return

  testingConnection.value = true
  try {
    const result = await window.api.ai.testConnection({
      provider: aiForm.provider,
      apiKey: aiForm.apiKey,
      model: aiForm.model
    })
    if (result && result.success) {
      ElMessage.success('连接测试成功')
    } else {
      ElMessage.warning(result?.message || '连接测试返回异常')
    }
  } catch (error) {
    console.error('连接测试失败:', error)
    ElMessage.error(error.message || '连接测试失败，请检查配置')
  } finally {
    testingConnection.value = false
  }
}

async function handleSaveAiConfig() {
  const valid = await aiFormRef.value.validate().catch(() => false)
  if (!valid) return

  savingAiConfig.value = true
  try {
    await window.api.ai.saveApiKey({
      provider: aiForm.provider,
      apiKey: aiForm.apiKey,
      model: aiForm.model
    })
    ElMessage.success('AI服务配置保存成功')
    // 更新降级顺序中的配置状态
    const target = fallbackOrder.value.find(item => item.value === aiForm.provider)
    if (target) {
      target.configured = true
    }
  } catch (error) {
    console.error('保存AI配置失败:', error)
    ElMessage.error(error.message || '保存AI配置失败')
  } finally {
    savingAiConfig.value = false
  }
}

// ==================== Tab 3: 数据备份 ====================
const backupList = ref([])
const loadingBackups = ref(false)
const creatingBackup = ref(false)

async function loadBackupList() {
  loadingBackups.value = true
  try {
    const result = await window.api.backup.list()
    backupList.value = result || []
  } catch (error) {
    console.error('获取备份列表失败:', error)
    ElMessage.error('获取备份列表失败')
    backupList.value = []
  } finally {
    loadingBackups.value = false
  }
}

async function handleCreateBackup() {
  creatingBackup.value = true
  try {
    await window.api.backup.create()
    ElMessage.success('备份创建成功')
    await loadBackupList()
  } catch (error) {
    console.error('创建备份失败:', error)
    ElMessage.error(error.message || '创建备份失败')
  } finally {
    creatingBackup.value = false
  }
}

async function handleRestore(row) {
  try {
    await ElMessageBox.confirm(
      `确定要恢复备份 "${row.filename}" 吗？当前数据将被覆盖，此操作不可撤销。`,
      '恢复备份确认',
      {
        confirmButtonText: '确定恢复',
        cancelButtonText: '取消',
        type: 'warning'
      }
    )
  } catch {
    // 用户取消
    return
  }

  try {
    await window.api.backup.restore({ filename: row.filename })
    ElMessage.success('备份恢复成功，请重新登录')
    authStore.logout()
    setTimeout(() => {
      router.push('/login')
    }, 1500)
  } catch (error) {
    console.error('恢复备份失败:', error)
    ElMessage.error(error.message || '恢复备份失败')
  }
}

async function handleDeleteBackup(row) {
  try {
    await window.api.backup.delete({ filename: row.filename })
    ElMessage.success('备份删除成功')
    await loadBackupList()
  } catch (error) {
    console.error('删除备份失败:', error)
    ElMessage.error(error.message || '删除备份失败')
  }
}

// ==================== Tab 4: 系统信息 ====================
const systemInfo = reactive({
  version: '',
  platform: '',
  dbPath: '',
  dataDir: ''
})

const systemStats = reactive({
  totalProjects: 0,
  totalTasks: 0,
  totalUsers: 0,
  totalRisks: 0,
  dbSize: 0,
  backupCount: 0
})

async function loadSystemInfo() {
  try {
    const result = await window.api.system.getInfo()
    if (result) {
      systemInfo.version = result.version || '1.0.0'
      systemInfo.platform = result.platform || 'Electron'
      systemInfo.dbPath = result.dbPath || '本地 SQLite'
      systemInfo.dataDir = result.dataDir || '-'
    }
  } catch (error) {
    console.error('获取系统信息失败:', error)
  }
}

async function loadSystemStats() {
  try {
    const result = await window.api.system.getStats()
    if (result) {
      systemStats.totalProjects = result.totalProjects || 0
      systemStats.totalTasks = result.totalTasks || 0
      systemStats.totalUsers = result.totalUsers || 0
      systemStats.totalRisks = result.totalRisks || 0
      systemStats.dbSize = result.dbSize || 0
      systemStats.backupCount = result.backupCount || 0
    }
  } catch (error) {
    console.error('获取系统统计失败:', error)
  }
}

// ==================== 工具函数 ====================
function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  const k = 1024
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  const size = (bytes / Math.pow(k, i)).toFixed(2)
  return `${size} ${units[i]}`
}

function formatDateTime(dateStr) {
  if (!dateStr) return '-'
  const date = new Date(dateStr)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  const seconds = String(date.getSeconds()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`
}

// ==================== 生命周期 ====================
onMounted(async () => {
  await Promise.all([
    loadBackupList(),
    loadSystemInfo(),
    loadSystemStats()
  ])
})
</script>

<style scoped>
.settings-view {
  padding: 0;
}

.settings-tabs {
  border-radius: 8px;
}

.tab-content {
  padding: 24px 20px;
}

.section-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 20px;
}

.section-desc {
  font-size: 13px;
  color: #909399;
  margin-bottom: 16px;
}

/* 降级排序 */
.sortable-list {
  max-width: 560px;
}

.sortable-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  margin-bottom: 8px;
  background: #fafafa;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  cursor: grab;
  transition: background-color 0.2s, box-shadow 0.2s;
  user-select: none;
}

.sortable-item:hover {
  background: #f5f7fa;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

.sortable-item:active {
  cursor: grabbing;
}

.drag-handle {
  color: #c0c4cc;
  font-size: 18px;
}

.sort-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: #409EFF;
  color: #fff;
  font-size: 12px;
  font-weight: 600;
}

.provider-name {
  flex: 1;
  font-size: 14px;
  color: #303133;
  font-weight: 500;
}

/* 备份管理 */
.backup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}

.backup-header .section-title {
  margin-bottom: 0;
}

/* 系统信息 */
.system-info-table {
  margin-bottom: 8px;
}

.db-path {
  font-size: 12px;
  color: #909399;
  word-break: break-all;
}
</style>
