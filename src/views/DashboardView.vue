<template>
  <div class="dashboard-view">
    <!-- 顶部统计卡片 -->
    <el-row :gutter="20" class="stat-row">
      <el-col :span="6">
        <StatCard
          title="项目总数"
          :value="stats.totalProjects"
          icon="Folder"
          color="#409EFF"
        />
      </el-col>
      <el-col :span="6">
        <StatCard
          title="任务总数"
          :value="stats.totalTasks"
          icon="List"
          color="#67C23A"
        />
      </el-col>
      <el-col :span="6">
        <StatCard
          title="风险数"
          :value="stats.totalRisks"
          icon="Warning"
          color="#E6A23C"
        />
      </el-col>
      <el-col :span="6">
        <StatCard
          title="待办数"
          :value="stats.totalTodos"
          icon="Bell"
          color="#F56C6C"
        />
      </el-col>
    </el-row>

    <!-- 中部两列布局 -->
    <el-row :gutter="20" class="middle-row">
      <!-- 左侧：项目状态分布 -->
      <el-col :span="12">
        <el-card shadow="hover" class="section-card">
          <template #header>
            <div class="card-header">
              <span class="card-title">项目状态分布</span>
            </div>
          </template>
          <div class="status-list">
            <div v-for="item in statusList" :key="item.status" class="status-item">
              <div class="status-label">
                <el-tag :type="item.tagType" size="small" effect="light">{{ item.label }}</el-tag>
                <span class="status-count">{{ item.count }} 个项目</span>
              </div>
              <el-progress
                :percentage="stats.totalProjects > 0 ? Math.round(item.count / stats.totalProjects * 100) : 0"
                :color="item.color"
                :stroke-width="12"
                :show-text="true"
              />
            </div>
            <el-empty v-if="statusList.length === 0" description="暂无项目数据" :image-size="60" />
          </div>
        </el-card>
      </el-col>

      <!-- 右侧：即将到期任务 -->
      <el-col :span="12">
        <el-card shadow="hover" class="section-card">
          <template #header>
            <div class="card-header">
              <span class="card-title">即将到期任务</span>
              <el-tag size="small" type="danger" effect="plain">{{ upcomingTasks.length }} 项</el-tag>
            </div>
          </template>
          <div class="timeline-wrapper">
            <el-timeline v-if="upcomingTasks.length > 0">
              <el-timeline-item
                v-for="task in upcomingTasks"
                :key="task.id"
                :timestamp="formatDate(task.due_date)"
                placement="top"
                :color="getTaskTimelineColor(task)"
              >
                <div class="timeline-content">
                  <div class="timeline-title">{{ task.title }}</div>
                  <div class="timeline-meta">
                    <span v-if="task.assignee" class="timeline-assignee">
                      <el-icon :size="12"><User /></el-icon>
                      {{ task.assignee }}
                    </span>
                    <el-tag size="small" :type="getTaskStatusType(task.status)">{{ getTaskStatusLabel(task.status) }}</el-tag>
                  </div>
                </div>
              </el-timeline-item>
            </el-timeline>
            <el-empty v-else description="暂无即将到期任务" :image-size="60" />
          </div>
        </el-card>
      </el-col>
    </el-row>

    <!-- 底部：最近活动 -->
    <el-card shadow="hover" class="section-card activity-card">
      <template #header>
        <div class="card-header">
          <span class="card-title">最近活动</span>
        </div>
      </template>
      <el-table :data="recentActivities" stripe style="width: 100%" max-height="300">
        <el-table-column prop="time" label="时间" width="180" />
        <el-table-column prop="content" label="活动内容" />
        <el-table-column prop="user" label="操作人" width="120" />
      </el-table>
      <el-empty v-if="recentActivities.length === 0" description="暂无活动记录" :image-size="60" />
    </el-card>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import StatCard from '@/components/StatCard.vue'

// 统计数据
const stats = reactive({
  totalProjects: 0,
  totalTasks: 0,
  totalRisks: 0,
  totalTodos: 0
})

// 项目状态分布数据
const statusList = ref([])

// 即将到期任务
const upcomingTasks = ref([])

// 最近活动
const recentActivities = ref([])

// 状态配置
const statusConfig = {
  planning: { label: '规划中', tagType: 'info', color: '#909399' },
  executing: { label: '执行中', tagType: 'primary', color: '#409EFF' },
  monitoring: { label: '监控中', tagType: 'warning', color: '#E6A23C' },
  completed: { label: '已完成', tagType: 'success', color: '#67C23A' },
  archived: { label: '已归档', tagType: '', color: '#C0C4CC' }
}

// 任务状态配置
const taskStatusMap = {
  todo: '待办',
  in_progress: '进行中',
  in_review: '审核中',
  done: '已完成',
  cancelled: '已取消'
}

const taskStatusTypeMap = {
  todo: 'info',
  in_progress: 'primary',
  in_review: 'warning',
  done: 'success',
  cancelled: 'danger'
}

function getTaskStatusLabel(status) {
  return taskStatusMap[status] || status
}

function getTaskStatusType(status) {
  return taskStatusTypeMap[status] || 'info'
}

function getTaskTimelineColor(task) {
  if (task.status === 'done') return '#67C23A'
  if (task.status === 'in_progress') return '#409EFF'
  if (task.status === 'in_review') return '#E6A23C'
  return '#909399'
}

function formatDate(dateStr) {
  if (!dateStr) return '未设置'
  const date = new Date(dateStr)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

async function loadStatistics() {
  try {
    const projectStats = await window.api.projects.getStatistics()
    if (projectStats) {
      stats.totalProjects = projectStats.totalProjects || 0
      stats.totalTasks = projectStats.totalTasks || 0
      stats.totalRisks = projectStats.totalRisks || 0

      // 构建状态分布
      const distribution = projectStats.statusDistribution || {}
      statusList.value = Object.entries(statusConfig).map(([key, config]) => ({
        status: key,
        label: config.label,
        tagType: config.tagType,
        color: config.color,
        count: distribution[key] || 0
      }))
    }
  } catch (error) {
    console.error('获取项目统计失败:', error)
  }
}

async function loadTodos() {
  try {
    const result = await window.api.todos.list({})
    const todos = result?.list || []
    stats.totalTodos = todos.filter(t => t.status !== 'completed' && t.status !== 'cancelled').length
  } catch (error) {
    console.error('获取待办列表失败:', error)
  }
}

async function loadUpcomingTasks() {
  try {
    const result = await window.api.tasks.list({})
    const taskList = result?.list || []
    const now = new Date()
    const sevenDaysLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
    // 筛选未完成且即将到期的任务（7天内）
    upcomingTasks.value = taskList
      .filter(task => {
        if (task.status === 'done' || task.status === 'cancelled') return false
        if (!task.due_date) return false
        const dueDate = new Date(task.due_date)
        return dueDate <= sevenDaysLater
      })
      .sort((a, b) => new Date(a.due_date) - new Date(b.due_date))
      .slice(0, 8)
  } catch (error) {
    console.error('获取即将到期任务失败:', error)
  }
}

async function loadRecentActivities() {
  try {
    const result = await window.api.logs.list({})
    const logs = result?.list || []
    recentActivities.value = logs.slice(0, 10).map(log => ({
      time: formatDate(log.created_at || log.time),
      content: log.content || log.action || log.message || '-',
      user: log.display_name || log.username || log.user || '-'
    }))
  } catch (error) {
    console.error('获取最近活动失败:', error)
  }
}

onMounted(async () => {
  await Promise.all([
    loadStatistics(),
    loadTodos(),
    loadUpcomingTasks(),
    loadRecentActivities()
  ])
})
</script>

<style scoped>
.dashboard-view {
  padding: 0;
}

.stat-row {
  margin-bottom: 20px;
}

.middle-row {
  margin-bottom: 20px;
}

.section-card {
  border-radius: 8px;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.card-title {
  font-size: 16px;
  font-weight: 600;
  color: #303133;
}

/* 状态分布 */
.status-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.status-item {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.status-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.status-count {
  font-size: 13px;
  color: #606266;
}

/* 时间线 */
.timeline-wrapper {
  max-height: 360px;
  overflow-y: auto;
}

.timeline-content {
  padding: 4px 0;
}

.timeline-title {
  font-size: 14px;
  font-weight: 500;
  color: #303133;
  margin-bottom: 4px;
}

.timeline-meta {
  display: flex;
  align-items: center;
  gap: 12px;
}

.timeline-assignee {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #909399;
}

/* 活动卡片 */
.activity-card {
  border-radius: 8px;
}
</style>
