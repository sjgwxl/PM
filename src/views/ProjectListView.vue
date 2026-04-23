<template>
  <div class="project-list-view">
    <!-- 顶部工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <el-select
          v-model="filterType"
          placeholder="项目类型"
          clearable
          style="width: 150px"
          @change="handleFilter"
        >
          <el-option label="全部" value="" />
          <el-option label="软件研发" value="software" />
          <el-option label="市场营销" value="marketing" />
          <el-option label="工程建设" value="engineering" />
          <el-option label="研发创新" value="research" />
          <el-option label="其他" value="other" />
        </el-select>
        <el-select
          v-model="filterStatus"
          placeholder="项目状态"
          clearable
          style="width: 150px"
          @change="handleFilter"
        >
          <el-option label="全部" value="" />
          <el-option label="规划中" value="planning" />
          <el-option label="执行中" value="executing" />
          <el-option label="监控中" value="monitoring" />
          <el-option label="已完成" value="completed" />
          <el-option label="已归档" value="archived" />
        </el-select>
        <el-input
          v-model="searchKeyword"
          placeholder="搜索项目名称..."
          clearable
          style="width: 240px"
          :prefix-icon="Search"
          @input="handleFilter"
          @clear="handleFilter"
        />
      </div>
      <div class="toolbar-right">
        <el-button type="primary" :icon="Plus" @click="showCreateDialog = true">
          新建项目
        </el-button>
      </div>
    </div>

    <!-- 项目卡片网格 -->
    <div v-loading="loading" class="project-grid">
      <el-row :gutter="20">
        <el-col
          v-for="project in filteredProjects"
          :key="project.id"
          :span="8"
          class="project-col"
        >
          <el-card
            shadow="hover"
            class="project-card"
            @click="goToDetail(project.id)"
          >
            <div class="card-body">
              <!-- 项目名称 -->
              <div class="project-name">{{ project.name }}</div>

              <!-- 标签行 -->
              <div class="project-tags">
                <el-tag size="small" type="info" effect="plain">{{ getTypeLabel(project.type) }}</el-tag>
                <StatusTag :status="project.status" type="project" size="small" />
                <PriorityTag v-if="project.priority" :priority="project.priority" size="small" />
              </div>

              <!-- 进度条 -->
              <div class="project-progress">
                <div class="progress-label">
                  <span>任务进度</span>
                  <span class="progress-text">{{ getProjectProgress(project) }}%</span>
                </div>
                <el-progress
                  :percentage="getProjectProgress(project)"
                  :stroke-width="8"
                  :color="getProgressColor(getProjectProgress(project))"
                  :show-text="false"
                />
              </div>

              <!-- 计划周期 -->
              <div class="project-date">
                <el-icon :size="14"><Calendar /></el-icon>
                <span>{{ formatDate(project.start_date) }} ~ {{ formatDate(project.end_date) }}</span>
              </div>

              <!-- 客户名称 -->
              <div v-if="project.client" class="project-client">
                <el-icon :size="14"><User /></el-icon>
                <span>{{ project.client }}</span>
              </div>
            </div>
          </el-card>
        </el-col>
      </el-row>
      <el-empty v-if="!loading && filteredProjects.length === 0" description="暂无项目" />
    </div>

    <!-- 新建项目对话框 -->
    <el-dialog
      v-model="showCreateDialog"
      title="新建项目"
      width="560px"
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
        <el-form-item label="项目名称" prop="name">
          <el-input v-model="createForm.name" placeholder="请输入项目名称" />
        </el-form-item>
        <el-form-item label="项目类型" prop="type">
          <el-select v-model="createForm.type" placeholder="请选择项目类型" style="width: 100%">
            <el-option label="软件研发" value="software" />
            <el-option label="市场营销" value="marketing" />
            <el-option label="工程建设" value="engineering" />
            <el-option label="研发创新" value="research" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="项目描述" prop="description">
          <el-input
            v-model="createForm.description"
            type="textarea"
            :rows="3"
            placeholder="请输入项目描述"
          />
        </el-form-item>
        <el-form-item label="客户名称" prop="client">
          <el-input v-model="createForm.client" placeholder="请输入客户名称" />
        </el-form-item>
        <el-form-item label="优先级" prop="priority">
          <el-select v-model="createForm.priority" placeholder="请选择优先级" style="width: 100%">
            <el-option label="低" value="low" />
            <el-option label="中" value="medium" />
            <el-option label="高" value="high" />
            <el-option label="紧急" value="urgent" />
          </el-select>
        </el-form-item>
        <el-form-item label="开始日期" prop="start_date">
          <el-date-picker
            v-model="createForm.start_date"
            type="date"
            placeholder="选择开始日期"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="结束日期" prop="end_date">
          <el-date-picker
            v-model="createForm.end_date"
            type="date"
            placeholder="选择结束日期"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="预算" prop="budget">
          <el-input-number
            v-model="createForm.budget"
            :min="0"
            :precision="2"
            :step="10000"
            placeholder="请输入预算金额"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="团队成员">
          <el-select v-model="createForm.team_members" multiple placeholder="选择团队成员" style="width: 100%">
            <el-option v-for="user in nonAdminUsers" :key="user.id" :label="user.display_name || user.username" :value="user.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showCreateDialog = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="handleCreate">确定创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import StatusTag from '@/components/StatusTag.vue'
import PriorityTag from '@/components/PriorityTag.vue'

const router = useRouter()

// 列表数据
const projects = ref([])
const nonAdminUsers = ref([])
const loading = ref(false)

// 筛选条件
const filterType = ref('')
const filterStatus = ref('')
const searchKeyword = ref('')

// 新建对话框
const showCreateDialog = ref(false)
const creating = ref(false)
const createFormRef = ref(null)

const createForm = reactive({
  name: '',
  type: '',
  description: '',
  client: '',
  priority: 'medium',
  start_date: '',
  end_date: '',
  budget: 0,
  team_members: []
})

const createRules = {
  name: [{ required: true, message: '请输入项目名称', trigger: 'blur' }],
  type: [{ required: true, message: '请选择项目类型', trigger: 'change' }]
}

// 类型标签映射
const typeMap = {
  software: '软件研发',
  marketing: '市场营销',
  engineering: '工程建设',
  research: '研发创新',
  other: '其他'
}

function getTypeLabel(type) {
  return typeMap[type] || type || '未分类'
}

function formatDate(dateStr) {
  if (!dateStr) return '未设置'
  const date = new Date(dateStr)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function getProgressColor(percentage) {
  if (percentage >= 80) return '#67C23A'
  if (percentage >= 50) return '#409EFF'
  if (percentage >= 20) return '#E6A23C'
  return '#F56C6C'
}

function getProjectProgress(project) {
  if (!project.task_stats) return 0
  const { total = 0, completed = 0 } = project.task_stats
  if (total === 0) return 0
  return Math.round((completed / total) * 100)
}

// 筛选后的项目列表
const filteredProjects = computed(() => {
  let list = [...projects.value]

  if (filterType.value) {
    list = list.filter(p => p.type === filterType.value)
  }
  if (filterStatus.value) {
    list = list.filter(p => p.status === filterStatus.value)
  }
  if (searchKeyword.value.trim()) {
    const keyword = searchKeyword.value.trim().toLowerCase()
    list = list.filter(p => p.name && p.name.toLowerCase().includes(keyword))
  }

  return list
})

function handleFilter() {
  // computed会自动响应
}

function goToDetail(id) {
  router.push(`/projects/${id}`)
}

async function loadProjects() {
  loading.value = true
  try {
    const result = await window.api.projects.list({})
    projects.value = result?.list || []
  } catch (error) {
    console.error('获取项目列表失败:', error)
    ElMessage.error('获取项目列表失败')
    projects.value = []
  } finally {
    loading.value = false
  }
}

async function loadNonAdminUsers() {
  try {
    const result = await window.api.auth.getUserList({})
    nonAdminUsers.value = (result?.list || []).filter(u => u.role !== 'admin')
  } catch (e) {
    nonAdminUsers.value = []
  }
}

async function handleCreate() {
  const valid = await createFormRef.value.validate().catch(() => false)
  if (!valid) return

  creating.value = true
  try {
    // reactive 对象不能通过 IPC 传递，需要转为普通对象
    const formData = JSON.parse(JSON.stringify(createForm))
    await window.api.projects.create(formData)
    ElMessage.success('项目创建成功')
    showCreateDialog.value = false
    // 重置表单
    createFormRef.value.resetFields()
    // 刷新列表
    await loadProjects()
  } catch (error) {
    console.error('创建项目失败:', error)
    ElMessage.error(error.message || '创建项目失败')
  } finally {
    creating.value = false
  }
}

onMounted(() => {
  loadProjects()
  loadNonAdminUsers()
})
</script>

<style scoped>
.project-list-view {
  padding: 0;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  padding: 16px 20px;
  background: #fff;
  border-radius: 8px;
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
}

.project-grid {
  min-height: 300px;
}

.project-col {
  margin-bottom: 20px;
}

.project-card {
  border-radius: 8px;
  cursor: pointer;
  transition: transform 0.2s, box-shadow 0.2s;
}

.project-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
}

.card-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.project-name {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.project-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.project-progress {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.progress-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #909399;
}

.progress-text {
  font-weight: 600;
  color: #606266;
}

.project-date,
.project-client {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  color: #909399;
}
</style>
