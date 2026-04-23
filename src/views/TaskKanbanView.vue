<template>
  <div v-loading="loading" class="task-kanban-view">
    <!-- 顶部工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <el-radio-group v-model="viewMode" size="default">
          <el-radio-button value="kanban">看板</el-radio-button>
          <el-radio-button value="list">列表</el-radio-button>
        </el-radio-group>
        <el-select
          v-model="filterAssignee"
          placeholder="负责人筛选"
          clearable
          style="width: 160px"
          @change="loadTasks"
        >
          <el-option
            v-for="user in userList"
            :key="user.id"
            :label="user.display_name || user.username"
            :value="user.id"
          />
        </el-select>
        <el-select
          v-model="filterPriority"
          placeholder="优先级筛选"
          clearable
          style="width: 140px"
          @change="loadTasks"
        >
          <el-option label="低" value="low" />
          <el-option label="中" value="medium" />
          <el-option label="高" value="high" />
          <el-option label="紧急" value="urgent" />
        </el-select>
      </div>
      <div class="toolbar-right">
        <el-button type="primary" :icon="Plus" @click="openCreateDialog">新建任务</el-button>
      </div>
    </div>

    <!-- 看板视图 -->
    <div v-if="viewMode === 'kanban'" class="kanban-board">
      <el-row :gutter="16">
        <el-col
          v-for="column in kanbanColumns"
          :key="column.status"
          :span="6"
        >
          <el-card shadow="hover" class="kanban-column">
            <template #header>
              <div class="column-header">
                <span class="column-title">{{ column.label }}</span>
                <el-tag size="small" round>{{ getColumnTaskCount(column.status) }}</el-tag>
              </div>
            </template>
            <div
              class="column-body"
              :data-status="column.status"
              @dragover.prevent="onDragOver"
              @drop="onDrop($event, column.status)"
              @dragleave="onDragLeave($event, column.status)"
            >
              <div
                v-for="task in getColumnTasks(column.status)"
                :key="task.id"
                class="task-card"
                draggable="true"
                @dragstart="onDragStart($event, task)"
                @dragend="onDragEnd"
                @click="openDetailDialog(task)"
              >
                <div class="task-card-title">{{ task.title }}</div>
                <div class="task-card-meta">
                  <div v-if="task.assignee_name || task.assignee" class="task-card-assignee">
                    <el-avatar :size="24" class="assignee-avatar">
                      {{ (task.assignee_name || task.assignee || '?').charAt(0) }}
                    </el-avatar>
                    <span class="assignee-name">{{ task.assignee_name || task.assignee }}</span>
                  </div>
                  <PriorityTag v-if="task.priority" :priority="task.priority" size="small" />
                </div>
                <div v-if="task.due_date" class="task-card-due">
                  <el-icon :size="12"><Calendar /></el-icon>
                  <span :class="{ 'overdue': isOverdue(task) }">{{ formatDate(task.due_date) }}</span>
                </div>
                <el-progress
                  v-if="task.progress !== undefined && task.progress !== null"
                  :percentage="Number(task.progress)"
                  :stroke-width="6"
                  :show-text="false"
                  :color="getProgressColor(task.progress)"
                  class="task-card-progress"
                />
                <div v-if="task.subtask_count > 0" class="task-card-subtasks">
                  <el-icon :size="12"><List /></el-icon>
                  <span>{{ task.subtask_count }} 个子任务</span>
                </div>
              </div>
              <div v-if="getColumnTasks(column.status).length === 0" class="column-empty">
                <el-empty description="暂无任务" :image-size="40" />
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>
    </div>

    <!-- 列表视图 -->
    <div v-else class="list-view">
      <el-table
        :data="filteredTasks"
        stripe
        style="width: 100%"
        :default-sort="{ prop: 'priority_order', order: 'descending' }"
        @sort-change="handleSortChange"
      >
        <el-table-column prop="title" label="任务名称" min-width="200" sortable="custom">
          <template #default="{ row }">
            <el-button type="primary" text @click="openDetailDialog(row)">
              {{ row.title }}
            </el-button>
          </template>
        </el-table-column>
        <el-table-column label="负责人" width="140" sortable="custom" prop="assignee_name">
          <template #default="{ row }">
            <div v-if="row.assignee_name || row.assignee" class="table-assignee">
              <el-avatar :size="24" class="assignee-avatar">
                {{ (row.assignee_name || row.assignee || '?').charAt(0) }}
              </el-avatar>
              <span>{{ row.assignee_name || row.assignee }}</span>
            </div>
            <span v-else class="text-muted">未分配</span>
          </template>
        </el-table-column>
        <el-table-column label="优先级" width="100" sortable="custom" prop="priority_order">
          <template #default="{ row }">
            <PriorityTag v-if="row.priority" :priority="row.priority" size="small" />
            <span v-else class="text-muted">-</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110" sortable="custom" prop="status">
          <template #default="{ row }">
            <StatusTag :status="row.status" type="task" size="small" />
          </template>
        </el-table-column>
        <el-table-column label="截止日期" width="120" sortable="custom" prop="due_date">
          <template #default="{ row }">
            <span v-if="row.due_date" :class="{ 'overdue': isOverdue(row) }">
              {{ formatDate(row.due_date) }}
            </span>
            <span v-else class="text-muted">-</span>
          </template>
        </el-table-column>
        <el-table-column label="进度" width="140" sortable="custom" prop="progress">
          <template #default="{ row }">
            <el-progress
              v-if="row.progress !== undefined && row.progress !== null"
              :percentage="Number(row.progress)"
              :stroke-width="10"
              :color="getProgressColor(row.progress)"
            />
            <span v-else class="text-muted">0%</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" text size="small" @click="openDetailDialog(row)">详情</el-button>
            <el-popconfirm
              title="确定要删除该任务吗？"
              confirm-button-text="确定"
              cancel-button-text="取消"
              confirm-button-type="danger"
              @confirm="handleDeleteTask(row)"
            >
              <template #reference>
                <el-button type="danger" text size="small">删除</el-button>
              </template>
            </el-popconfirm>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <!-- 新建任务对话框 -->
    <el-dialog
      v-model="showCreateDialog"
      title="新建任务"
      width="600px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="createFormRef"
        :model="createForm"
        :rules="createRules"
        label-width="90px"
        label-position="right"
      >
        <el-form-item label="任务标题" prop="title">
          <el-input v-model="createForm.title" placeholder="请输入任务标题" />
        </el-form-item>
        <el-form-item label="任务描述" prop="description">
          <el-input v-model="createForm.description" type="textarea" :rows="3" placeholder="请输入任务描述" />
        </el-form-item>
        <el-form-item label="负责人" prop="assignee_id">
          <el-select v-model="createForm.assignee_id" placeholder="请选择负责人" clearable style="width: 100%">
            <el-option
              v-for="user in userList"
              :key="user.id"
              :label="user.display_name || user.username"
              :value="user.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="优先级" prop="priority">
          <el-select v-model="createForm.priority" placeholder="请选择优先级" style="width: 100%">
            <el-option label="低" value="low" />
            <el-option label="中" value="medium" />
            <el-option label="高" value="high" />
            <el-option label="紧急" value="urgent" />
          </el-select>
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="开始日期" prop="start_date">
              <el-date-picker
                v-model="createForm.start_date"
                type="date"
                placeholder="选择开始日期"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="截止日期" prop="due_date">
              <el-date-picker
                v-model="createForm.due_date"
                type="date"
                placeholder="选择截止日期"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="预估工时" prop="estimated_hours">
              <el-input-number
                v-model="createForm.estimated_hours"
                :min="0"
                :precision="1"
                :step="0.5"
                placeholder="小时"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="父任务" prop="parent_id">
              <el-select
                v-model="createForm.parent_id"
                placeholder="选择父任务"
                clearable
                style="width: 100%"
              >
                <el-option
                  v-for="task in parentTaskOptions"
                  :key="task.id"
                  :label="task.title"
                  :value="task.id"
                />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="showCreateDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleCreateTask">确定</el-button>
      </template>
    </el-dialog>

    <!-- 任务详情对话框 -->
    <el-dialog
      v-model="showDetailDialog"
      :title="currentTask ? currentTask.title : '任务详情'"
      width="680px"
      destroy-on-close
    >
      <div v-if="currentTask" class="task-detail">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="任务标题" :span="2">{{ currentTask.title }}</el-descriptions-item>
          <el-descriptions-item label="任务描述" :span="2">
            {{ currentTask.description || '暂无描述' }}
          </el-descriptions-item>
          <el-descriptions-item label="负责人">
            {{ currentTask.assignee_name || currentTask.assignee || '未分配' }}
          </el-descriptions-item>
          <el-descriptions-item label="优先级">
            <PriorityTag v-if="currentTask.priority" :priority="currentTask.priority" size="small" />
            <span v-else>-</span>
          </el-descriptions-item>
          <el-descriptions-item label="状态">
            <StatusTag :status="currentTask.status" type="task" size="small" />
          </el-descriptions-item>
          <el-descriptions-item label="进度">
            {{ currentTask.progress !== undefined && currentTask.progress !== null ? currentTask.progress + '%' : '0%' }}
          </el-descriptions-item>
          <el-descriptions-item label="开始日期">{{ currentTask.start_date || '-' }}</el-descriptions-item>
          <el-descriptions-item label="截止日期">{{ currentTask.due_date || '-' }}</el-descriptions-item>
          <el-descriptions-item label="预估工时">{{ currentTask.estimated_hours ? currentTask.estimated_hours + 'h' : '-' }}</el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ currentTask.created_at || '-' }}</el-descriptions-item>
        </el-descriptions>

        <!-- 进度更新 -->
        <div class="detail-progress">
          <span class="progress-label">任务进度</span>
          <el-slider
            v-model="detailProgress"
            :min="0"
            :max="100"
            :step="5"
            show-input
            input-size="small"
            @change="handleProgressChange"
          />
        </div>

        <!-- 评论区 -->
        <el-divider content-position="left">评论</el-divider>
        <div class="comment-section">
          <div v-if="comments.length > 0" class="comment-list">
            <div v-for="comment in comments" :key="comment.id" class="comment-item">
              <div class="comment-header">
                <el-avatar :size="28" class="comment-avatar">
                  {{ (comment.user_name || comment.username || '?').charAt(0) }}
                </el-avatar>
                <span class="comment-user">{{ comment.user_name || comment.username }}</span>
                <span class="comment-time">{{ comment.created_at }}</span>
              </div>
              <div class="comment-content">{{ comment.content }}</div>
            </div>
          </div>
          <el-empty v-else description="暂无评论" :image-size="40" />
          <div class="comment-input">
            <el-input
              v-model="newComment"
              type="textarea"
              :rows="2"
              placeholder="添加评论..."
            />
            <el-button
              type="primary"
              size="small"
              :loading="commentSubmitting"
              :disabled="!newComment.trim()"
              @click="handleAddComment"
            >
              发送
            </el-button>
          </div>
        </div>
      </div>
      <template #footer>
        <el-button type="danger" plain @click="handleDeleteTask(currentTask)">删除</el-button>
        <el-button type="primary" @click="openEditDialog(currentTask)">编辑任务</el-button>
        <el-button @click="showDetailDialog = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 编辑任务弹窗 -->
    <el-dialog
      v-model="showEditDialog"
      title="编辑任务"
      width="560px"
      destroy-on-close
    >
      <el-form ref="editFormRef" :model="editForm" :rules="createRules" label-width="80px">
        <el-form-item label="任务标题" prop="title">
          <el-input v-model="editForm.title" placeholder="请输入任务标题" />
        </el-form-item>
        <el-form-item label="任务描述">
          <el-input v-model="editForm.description" type="textarea" :rows="3" placeholder="请输入任务描述" />
        </el-form-item>
        <el-form-item label="负责人">
          <el-select v-model="editForm.assignee_id" placeholder="选择负责人" clearable style="width: 100%">
            <el-option v-for="user in userList" :key="user.id" :label="user.display_name || user.username" :value="user.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="优先级">
          <el-select v-model="editForm.priority" style="width: 100%">
            <el-option label="低" value="low" />
            <el-option label="中" value="medium" />
            <el-option label="高" value="high" />
            <el-option label="紧急" value="urgent" />
          </el-select>
        </el-form-item>
        <el-form-item label="开始日期">
          <el-date-picker v-model="editForm.start_date" type="date" placeholder="选择日期" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="截止日期">
          <el-date-picker v-model="editForm.due_date" type="date" placeholder="选择日期" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="预估工时">
          <el-input-number v-model="editForm.estimated_hours" :min="0" :max="999" placeholder="小时" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditDialog = false">取消</el-button>
        <el-button type="primary" :loading="editSubmitting" @click="handleUpdateTask">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Calendar, List } from '@element-plus/icons-vue'
import PriorityTag from '@/components/PriorityTag.vue'
import StatusTag from '@/components/StatusTag.vue'

const route = useRoute()
const projectId = computed(() => route.params.id)

// 页面状态
const loading = ref(false)
const submitting = ref(false)
const commentSubmitting = ref(false)
const viewMode = ref('kanban')
const filterAssignee = ref('')
const filterPriority = ref('')

// 数据
const tasks = ref([])
const userList = ref([])
const comments = ref([])
const newComment = ref('')
const detailProgress = ref(0)

// 看板列定义
const kanbanColumns = [
  { status: 'todo', label: '待办' },
  { status: 'in_progress', label: '进行中' },
  { status: 'review', label: '审核中' },
  { status: 'done', label: '已完成' }
]

// 优先级排序映射
const priorityOrder = { urgent: 4, high: 3, medium: 2, low: 1, undefined: 0 }

// 排序状态
const sortProp = ref('')
const sortOrder = ref('')

// 对话框状态
const showCreateDialog = ref(false)
const showDetailDialog = ref(false)
const showEditDialog = ref(false)
const currentTask = ref(null)

// 编辑表单
const editFormRef = ref(null)
const editSubmitting = ref(false)
const editForm = reactive({
  id: '',
  title: '',
  description: '',
  assignee_id: '',
  priority: 'medium',
  start_date: '',
  due_date: '',
  estimated_hours: null
})

// 表单
const createFormRef = ref(null)
const createForm = reactive({
  title: '',
  description: '',
  assignee_id: '',
  priority: 'medium',
  start_date: '',
  due_date: '',
  estimated_hours: null,
  parent_id: ''
})

const createRules = {
  title: [{ required: true, message: '请输入任务标题', trigger: 'blur' }]
}

// 父任务选项（排除子任务，只取顶级任务）
const parentTaskOptions = computed(() => {
  return tasks.value.filter(t => !t.parent_id)
})

// 筛选后的任务列表
const filteredTasks = computed(() => {
  let result = [...tasks.value]

  if (filterAssignee.value) {
    result = result.filter(t =>
      t.assignee_id === filterAssignee.value ||
      t.assignee === filterAssignee.value
    )
  }

  if (filterPriority.value) {
    result = result.filter(t => t.priority === filterPriority.value)
  }

  // 排序
  if (sortProp.value && sortOrder.value) {
    const asc = sortOrder.value === 'ascending' ? 1 : -1
    result.sort((a, b) => {
      let valA = a[sortProp.value]
      let valB = b[sortProp.value]

      if (sortProp.value === 'priority_order') {
        valA = priorityOrder[a.priority] || 0
        valB = priorityOrder[b.priority] || 0
      }

      if (valA == null) valA = ''
      if (valB == null) valB = ''

      if (typeof valA === 'number' && typeof valB === 'number') {
        return (valA - valB) * asc
      }
      return String(valA).localeCompare(String(valB)) * asc
    })
  }

  return result
})

// 获取指定状态列的任务
function getColumnTasks(status) {
  return filteredTasks.value.filter(t => t.status === status)
}

function getColumnTaskCount(status) {
  return getColumnTasks(status).length
}

// 日期格式化
function formatDate(dateStr) {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${month}-${day}`
}

// 判断是否逾期
function isOverdue(task) {
  if (!task.due_date || task.status === 'done') return false
  return new Date(task.due_date) < new Date(new Date().toDateString())
}

// 进度条颜色
function getProgressColor(progress) {
  const p = Number(progress)
  if (p >= 80) return '#67C23A'
  if (p >= 50) return '#409EFF'
  if (p >= 20) return '#E6A23C'
  return '#F56C6C'
}

// 加载任务列表
async function loadTasks() {
  loading.value = true
  try {
    const result = await window.api.tasks.list({ project_id: projectId.value })
    tasks.value = result?.list || []
  } catch (error) {
    console.error('获取任务列表失败:', error)
    tasks.value = []
  } finally {
    loading.value = false
  }
}

const stakeholderList = ref([])

// 加载用户列表
async function loadUsers() {
  try {
    const result = await window.api.auth.getUserList({})
    // 排除管理员，管理员不参与项目任务分配
    userList.value = (result?.list || []).filter(u => u.role !== 'admin')
  } catch (error) {
    console.error('获取用户列表失败:', error)
    userList.value = []
  }
}

async function loadStakeholders() {
  if (!projectId.value) return
  try {
    const result = await window.api.stakeholders.list({ projectId: projectId.value })
    stakeholderList.value = Array.isArray(result) ? result : (result?.list || [])
  } catch (error) {
    console.error('获取干系人列表失败:', error)
    stakeholderList.value = []
  }
}

// 拖拽相关
let dragTaskId = null
let dragFromStatus = null

function onDragStart(event, task) {
  dragTaskId = task.id
  dragFromStatus = task.status
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', task.id)
  // 添加拖拽样式
  event.target.style.opacity = '0.5'
}

function onDragEnd(event) {
  event.target.style.opacity = '1'
  // 清除所有列的拖拽高亮
  document.querySelectorAll('.column-body.drag-over').forEach(el => {
    el.classList.remove('drag-over')
  })
}

function onDragOver(event) {
  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  const columnBody = event.currentTarget
  if (!columnBody.classList.contains('drag-over')) {
    columnBody.classList.add('drag-over')
  }
}

function onDragLeave(event, status) {
  const columnBody = event.currentTarget
  // 检查是否真正离开了列（而非进入子元素）
  const relatedTarget = event.relatedTarget
  if (columnBody.contains(relatedTarget)) return
  columnBody.classList.remove('drag-over')
}

async function onDrop(event, toStatus) {
  event.preventDefault()
  const columnBody = event.currentTarget
  columnBody.classList.remove('drag-over')

  if (!dragTaskId || dragFromStatus === toStatus) return

  try {
    await window.api.tasks.updateStatus({
      id: dragTaskId,
      status: toStatus
    })
    ElMessage.success('任务状态已更新')
    await loadTasks()
  } catch (error) {
    console.error('更新任务状态失败:', error)
    ElMessage.error('更新任务状态失败')
  } finally {
    dragTaskId = null
    dragFromStatus = null
  }
}

// 排序处理
function handleSortChange({ prop, order }) {
  sortProp.value = prop
  sortOrder.value = order
}

// 新建任务
function openCreateDialog() {
  Object.assign(createForm, {
    title: '',
    description: '',
    assignee_id: '',
    priority: 'medium',
    start_date: '',
    due_date: '',
    estimated_hours: null,
    parent_id: ''
  })
  showCreateDialog.value = true
}

async function handleCreateTask() {
  const valid = await createFormRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    await window.api.tasks.create({
      project_id: projectId.value,
      ...JSON.parse(JSON.stringify(createForm))
    })
    ElMessage.success('任务创建成功')
    showCreateDialog.value = false
    createFormRef.value.resetFields()
    await loadTasks()
  } catch (error) {
    console.error('创建任务失败:', error)
    ElMessage.error('创建任务失败')
  } finally {
    submitting.value = false
  }
}

// 任务详情
async function openDetailDialog(task) {
  currentTask.value = task
  detailProgress.value = task.progress !== undefined && task.progress !== null ? Number(task.progress) : 0
  newComment.value = ''
  comments.value = []
  showDetailDialog.value = true

  // 加载评论
  try {
    const result = await window.api.tasks.getComments({ task_id: task.id })
    comments.value = Array.isArray(result) ? result : []
  } catch (error) {
    console.error('获取评论失败:', error)
    comments.value = []
  }
}

async function handleProgressChange(value) {
  if (!currentTask.value) return
  try {
    await window.api.tasks.update({
      id: currentTask.value.id,
      progress: value
    })
    currentTask.value.progress = value
    await loadTasks()
  } catch (error) {
    console.error('更新进度失败:', error)
    ElMessage.error('更新进度失败')
  }
}

async function handleAddComment() {
  if (!currentTask.value || !newComment.value.trim()) return

  commentSubmitting.value = true
  try {
    await window.api.tasks.addComment({
      task_id: currentTask.value.id,
      content: newComment.value.trim()
    })
    ElMessage.success('评论发送成功')
    newComment.value = ''

    // 刷新评论
    const result = await window.api.tasks.getComments({ task_id: currentTask.value.id })
    comments.value = Array.isArray(result) ? result : []
  } catch (error) {
    console.error('添加评论失败:', error)
    ElMessage.error('添加评论失败')
  } finally {
    commentSubmitting.value = false
  }
}

// 删除任务
async function handleDeleteTask(task) {
  try {
    await ElMessageBox.confirm('确定要删除该任务吗？', '提示', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    })
    await window.api.tasks.delete({ id: task.id })
    ElMessage.success('任务已删除')
    showDetailDialog.value = false
    await loadTasks()
  } catch (e) {
    if (e !== 'cancel') {
      console.error('删除任务失败:', e)
      ElMessage.error('删除任务失败')
    }
  }
}

// 打开编辑弹窗
function openEditDialog(task) {
  editForm.id = task.id
  editForm.title = task.title || ''
  editForm.description = task.description || ''
  editForm.assignee_id = task.assignee_id || ''
  editForm.priority = task.priority || 'medium'
  editForm.start_date = task.start_date || ''
  editForm.due_date = task.due_date || ''
  editForm.estimated_hours = task.estimated_hours || null
  showEditDialog.value = true
}

// 保存编辑
async function handleUpdateTask() {
  const valid = await editFormRef.value.validate().catch(() => false)
  if (!valid) return

  editSubmitting.value = true
  try {
    await window.api.tasks.update({
      id: editForm.id,
      title: editForm.title,
      description: editForm.description,
      assignee_id: editForm.assignee_id,
      priority: editForm.priority,
      start_date: editForm.start_date,
      due_date: editForm.due_date,
      estimated_hours: editForm.estimated_hours
    })
    ElMessage.success('任务更新成功')
    showEditDialog.value = false
    showDetailDialog.value = false
    await loadTasks()
  } catch (error) {
    console.error('更新任务失败:', error)
    ElMessage.error('更新任务失败')
  } finally {
    editSubmitting.value = false
  }
}

// 监听 projectId 变化
watch(projectId, (newId) => {
  if (newId) {
    loadTasks()
  }
})

onMounted(async () => {
  // 仅在 projectId 是无效字面量字符串时跳过（全局模式下 projectId 为 undefined 是正常的）
  if (projectId.value === 'undefined' || projectId.value === 'null') return
  await Promise.all([loadTasks(), loadUsers(), loadStakeholders()])
})
</script>

<style scoped>
.task-kanban-view {
  padding: 0;
}

/* 工具栏 */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 20px;
  background: #fff;
  border-radius: 8px;
  margin-bottom: 16px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.toolbar-left {
  display: flex;
  align-items: center;
  gap: 12px;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 看板视图 */
.kanban-board {
  min-height: calc(100vh - 240px);
}

.kanban-column {
  height: calc(100vh - 300px);
  display: flex;
  flex-direction: column;
}

.kanban-column :deep(.el-card__body) {
  flex: 1;
  padding: 12px;
  overflow: hidden;
}

.kanban-column :deep(.el-card__header) {
  padding: 12px 16px;
}

.column-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.column-title {
  font-size: 15px;
  font-weight: 600;
  color: #303133;
}

.column-body {
  min-height: 100px;
  max-height: calc(100vh - 400px);
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px;
  border-radius: 6px;
  transition: background-color 0.2s;
}

.column-body.drag-over {
  background-color: #ecf5ff;
}

.column-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  flex: 1;
  min-height: 80px;
}

/* 任务卡片 */
.task-card {
  padding: 12px;
  background: #fff;
  border: 1px solid #ebeef5;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.2s;
}

.task-card:hover {
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.12);
  border-color: #409EFF;
}

.task-card-title {
  font-size: 14px;
  font-weight: 500;
  color: #303133;
  margin-bottom: 8px;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
}

.task-card-assignee {
  display: flex;
  align-items: center;
  gap: 6px;
}

.assignee-avatar {
  background-color: #409EFF;
  color: #fff;
  font-size: 12px;
}

.assignee-name {
  font-size: 12px;
  color: #606266;
}

.task-card-due {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #909399;
  margin-bottom: 6px;
}

.task-card-due .overdue {
  color: #F56C6C;
  font-weight: 500;
}

.task-card-progress {
  margin-bottom: 6px;
}

.task-card-subtasks {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #909399;
}

/* 列表视图 */
.list-view {
  background: #fff;
  border-radius: 8px;
  padding: 16px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.table-assignee {
  display: flex;
  align-items: center;
  gap: 6px;
}

.text-muted {
  color: #C0C4CC;
}

.overdue {
  color: #F56C6C;
  font-weight: 500;
}

/* 任务详情 */
.task-detail {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.detail-progress {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 8px;
}

.progress-label {
  font-size: 14px;
  color: #606266;
  white-space: nowrap;
  min-width: 60px;
}

.detail-progress .el-slider {
  flex: 1;
}

/* 评论区 */
.comment-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.comment-list {
  max-height: 300px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.comment-item {
  padding: 10px 12px;
  background: #f5f7fa;
  border-radius: 6px;
}

.comment-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}

.comment-avatar {
  background-color: #409EFF;
  color: #fff;
  font-size: 12px;
}

.comment-user {
  font-size: 13px;
  font-weight: 500;
  color: #303133;
}

.comment-time {
  font-size: 12px;
  color: #C0C4CC;
}

.comment-content {
  font-size: 14px;
  color: #606266;
  line-height: 1.6;
  padding-left: 36px;
}

.comment-input {
  display: flex;
  gap: 8px;
  align-items: flex-end;
}

.comment-input .el-input {
  flex: 1;
}
</style>
