<template>
  <div v-loading="loading" class="gantt-view">
    <!-- 顶部工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <el-radio-group v-model="timeScale" size="default">
          <el-radio-button value="day">日</el-radio-button>
          <el-radio-button value="week">周</el-radio-button>
          <el-radio-button value="month">月</el-radio-button>
        </el-radio-group>
        <el-button @click="scrollToToday">
          <el-icon><Location /></el-icon>
          今天
        </el-button>
      </div>
      <div class="toolbar-right">
        <span class="task-count-info">共 {{ ganttTasks.length }} 个任务</span>
      </div>
    </div>

    <!-- 甘特图区域 -->
    <div v-if="ganttTasks.length > 0" class="gantt-container">
      <!-- 左侧固定列：任务名称 -->
      <div class="gantt-left">
        <div class="gantt-left-header">
          <span class="left-header-title">任务名称</span>
        </div>
        <div class="gantt-left-body" ref="leftBodyRef">
          <div
            v-for="item in ganttRows"
            :key="item.id"
            class="gantt-row-left"
            :class="{ 'is-milestone': item.isMilestone, 'is-child': item.isChild }"
            :style="{ height: rowHeight + 'px' }"
          >
            <span
              v-if="item.isChild"
              class="tree-indent"
              :style="{ paddingLeft: (item.level * 20) + 'px' }"
            >
              <el-icon :size="12" class="tree-icon"><ArrowRight /></el-icon>
            </span>
            <span class="task-name" :title="item.title">
              <template v-if="item.isMilestone">
                <span class="milestone-marker">&#9670;</span>
              </template>
              {{ item.title }}
            </span>
          </div>
        </div>
      </div>

      <!-- 右侧滚动区域：时间轴 -->
      <div class="gantt-right" ref="rightBodyRef" @scroll="syncScroll">
        <!-- 时间刻度行 -->
        <div class="gantt-timeline-header" :style="{ width: totalWidth + 'px' }">
          <div
            v-for="(slot, index) in timeSlots"
            :key="index"
            class="time-slot"
            :style="{ width: slotWidth + 'px' }"
            :class="{ 'is-today': slot.isToday, 'is-weekend': slot.isWeekend }"
          >
            <span class="slot-label">{{ slot.label }}</span>
          </div>
        </div>

        <!-- 任务条区域 -->
        <div class="gantt-timeline-body" :style="{ width: totalWidth + 'px' }">
          <div
            v-for="item in ganttRows"
            :key="item.id"
            class="gantt-row-right"
            :style="{ height: rowHeight + 'px' }"
          >
            <!-- 里程碑标记 -->
            <template v-if="item.isMilestone">
              <div
                class="milestone-diamond"
                :style="getMilestoneStyle(item)"
                :title="item.title + ' - ' + formatDate(item.date)"
              >
                &#9670;
              </div>
            </template>
            <!-- 任务条 -->
            <template v-else-if="(item.start_date || item.startDate) && (item.due_date || item.end_date)">
              <div
                class="task-bar-wrapper"
                :style="getTaskBarStyle(item)"
              >
                <!-- 计划时间条（蓝色） -->
                <div
                  class="task-bar plan-bar"
                  :class="{ 'is-overdue': isOverdue(item) }"
                >
                  <span class="bar-label">{{ item.title }}</span>
                </div>
                <!-- 实际进度条（绿色叠加） -->
                <div
                  v-if="item.progress > 0"
                  class="task-bar progress-bar"
                  :style="{ width: item.progress + '%' }"
                />
              </div>
            </template>
          </div>

          <!-- 今天标记线 -->
          <div
            v-if="todayOffset >= 0"
            class="today-line"
            :style="{ left: todayOffset + 'px' }"
          >
            <div class="today-line-label">今天</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 空状态 -->
    <el-empty v-else description="暂无甘特图数据" :image-size="120" class="gantt-empty" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { Location, ArrowRight } from '@element-plus/icons-vue'

const route = useRoute()
const props = defineProps({
  projectId: {
    type: String,
    default: ''
  }
})
const projectId = computed(() => props.projectId || route.params.id)

// 页面状态
const loading = ref(false)
const timeScale = ref('day')
const rowHeight = 40

// 数据
const ganttTasks = ref([])
const milestones = ref([])

// DOM refs
const leftBodyRef = ref(null)
const rightBodyRef = ref(null)

// 时间刻度配置
const scaleConfig = {
  day: { slotWidth: 40, unit: 'day' },
  week: { slotWidth: 80, unit: 'week' },
  month: { slotWidth: 120, unit: 'month' }
}

const slotWidth = computed(() => scaleConfig[timeScale.value].slotWidth)

// 计算时间范围
const dateRange = computed(() => {
  if (ganttTasks.value.length === 0 && milestones.value.length === 0) {
    const now = new Date()
    return {
      start: new Date(now.getFullYear(), now.getMonth(), 1),
      end: new Date(now.getFullYear(), now.getMonth() + 3, 0)
    }
  }

  let minDate = null
  let maxDate = null

  ganttTasks.value.forEach(task => {
    if (task.start_date) {
      const d = new Date(task.start_date)
      if (!minDate || d < minDate) minDate = d
    }
    const taskEnd = task.due_date || task.end_date
    if (taskEnd) {
      const d = new Date(taskEnd)
      if (!maxDate || d > maxDate) maxDate = d
    }
  })

  milestones.value.forEach(ms => {
    if (ms.date || ms.due_date) {
      const d = new Date(ms.date || ms.due_date)
      if (!minDate || d < minDate) minDate = d
      if (!maxDate || d > maxDate) maxDate = d
    }
  })

  if (!minDate || !maxDate) {
    const now = new Date()
    minDate = new Date(now.getFullYear(), now.getMonth(), 1)
    maxDate = new Date(now.getFullYear(), now.getMonth() + 3, 0)
  }

  // 前后各留余量
  const buffer = timeScale.value === 'day' ? 7 : timeScale.value === 'week' ? 2 : 1
  const unitMs = timeScale.value === 'day' ? 86400000 : timeScale.value === 'week' ? 604800000 : 2592000000
  minDate = new Date(minDate.getTime() - buffer * unitMs)
  maxDate = new Date(maxDate.getTime() + buffer * unitMs)

  return { start: minDate, end: maxDate }
})

// 生成时间刻度
const timeSlots = computed(() => {
  const slots = []
  const { start, end } = dateRange.value
  const today = new Date(new Date().toDateString())

  if (timeScale.value === 'day') {
    const current = new Date(start)
    while (current <= end) {
      const slotDate = new Date(current)
      slots.push({
        label: `${slotDate.getMonth() + 1}/${slotDate.getDate()}`,
        date: slotDate,
        isToday: slotDate.getTime() === today.getTime(),
        isWeekend: slotDate.getDay() === 0 || slotDate.getDay() === 6
      })
      current.setDate(current.getDate() + 1)
    }
  } else if (timeScale.value === 'week') {
    const current = new Date(start)
    // 对齐到周一
    const dayOfWeek = current.getDay()
    const diff = dayOfWeek === 0 ? -6 : 1 - dayOfWeek
    current.setDate(current.getDate() + diff)

    while (current <= end) {
      const weekStart = new Date(current)
      const weekEnd = new Date(current)
      weekEnd.setDate(weekEnd.getDate() + 6)

      slots.push({
        label: `${weekStart.getMonth() + 1}/${weekStart.getDate()}-${weekEnd.getMonth() + 1}/${weekEnd.getDate()}`,
        date: weekStart,
        endDate: weekEnd,
        isToday: today >= weekStart && today <= weekEnd,
        isWeekend: false
      })
      current.setDate(current.getDate() + 7)
    }
  } else {
    // 月视图
    const current = new Date(start.getFullYear(), start.getMonth(), 1)
    while (current <= end) {
      const monthDate = new Date(current)
      slots.push({
        label: `${monthDate.getFullYear()}年${monthDate.getMonth() + 1}月`,
        date: monthDate,
        isToday: monthDate.getFullYear() === today.getFullYear() && monthDate.getMonth() === today.getMonth(),
        isWeekend: false
      })
      current.setMonth(current.getMonth() + 1)
    }
  }

  return slots
})

const totalWidth = computed(() => {
  return timeSlots.value.length * slotWidth.value
})

// 今天标记线的位置
const todayOffset = computed(() => {
  const today = new Date(new Date().toDateString())
  const { start } = dateRange.value
  const diffMs = today.getTime() - start.getTime()

  if (diffMs < 0) return -1

  if (timeScale.value === 'day') {
    return (diffMs / 86400000) * slotWidth.value + slotWidth.value / 2
  } else if (timeScale.value === 'week') {
    return (diffMs / (7 * 86400000)) * slotWidth.value + slotWidth.value / 2
  } else {
    const startMonth = new Date(start.getFullYear(), start.getMonth(), 1)
    const todayMonth = new Date(today.getFullYear(), today.getMonth(), 1)
    const monthsDiff = (todayMonth.getFullYear() - startMonth.getFullYear()) * 12 +
      (todayMonth.getMonth() - startMonth.getMonth())
    return monthsDiff * slotWidth.value + slotWidth.value / 2
  }
})

// 构建树形结构的任务行
const ganttRows = computed(() => {
  const rows = []
  const taskMap = {}
  const childrenMap = {}

  // 构建任务映射和子任务映射
  ganttTasks.value.forEach(task => {
    taskMap[task.id] = { ...task, isMilestone: false, isChild: false, level: 0 }
    if (task.parent_id) {
      if (!childrenMap[task.parent_id]) childrenMap[task.parent_id] = []
      childrenMap[task.parent_id].push(task.id)
    }
  })

  // 添加里程碑
  milestones.value.forEach(ms => {
    const row = {
      id: 'ms_' + ms.id,
      title: ms.title || ms.name || '里程碑',
      date: ms.date || ms.due_date,
      isMilestone: true,
      isChild: false,
      level: 0
    }
    rows.push(row)
  })

  // 递归构建树形行
  function buildTree(parentId, level) {
    const children = parentId ? (childrenMap[parentId] || []) :
      ganttTasks.value.filter(t => !t.parent_id).map(t => t.id)

    children.forEach(id => {
      const task = taskMap[id]
      if (task) {
        task.isChild = level > 0
        task.level = level
        rows.push(task)
        buildTree(id, level + 1)
      }
    })
  }

  buildTree(null, 0)
  return rows
})

// 获取任务条样式
function getTaskBarStyle(task) {
  const { start } = dateRange.value
  const taskStart = task.start_date || task.startDate
  const taskEnd = task.due_date || task.end_date || taskStart

  if (!taskStart || !taskEnd) {
    return { left: '0px', width: '0px', display: 'none' }
  }

  const startDate = new Date(taskStart)
  const endDate = new Date(taskEnd)

  let leftOffset = 0
  let barWidth = 0

  if (timeScale.value === 'day') {
    const startDiff = (startDate.getTime() - start.getTime()) / 86400000
    const duration = (endDate.getTime() - startDate.getTime()) / 86400000
    leftOffset = startDiff * slotWidth.value
    barWidth = Math.max(duration * slotWidth.value, slotWidth.value)
  } else if (timeScale.value === 'week') {
    const startDiff = (startDate.getTime() - start.getTime()) / (7 * 86400000)
    const duration = (endDate.getTime() - startDate.getTime()) / (7 * 86400000)
    leftOffset = startDiff * slotWidth.value
    barWidth = Math.max(duration * slotWidth.value, slotWidth.value)
  } else {
    const startMonth = new Date(start.getFullYear(), start.getMonth(), 1)
    const taskStartMonth = new Date(startDate.getFullYear(), startDate.getMonth(), 1)
    const taskEndMonth = new Date(endDate.getFullYear(), endDate.getMonth(), 1)
    const monthsDiff = (taskStartMonth.getFullYear() - startMonth.getFullYear()) * 12 +
      (taskStartMonth.getMonth() - startMonth.getMonth())
    const durationMonths = (taskEndMonth.getFullYear() - taskStartMonth.getFullYear()) * 12 +
      (taskEndMonth.getMonth() - taskStartMonth.getMonth()) + 1
    leftOffset = monthsDiff * slotWidth.value
    barWidth = Math.max(durationMonths * slotWidth.value, slotWidth.value)
  }

  return {
    left: leftOffset + 'px',
    width: barWidth + 'px'
  }
}

// 获取里程碑样式
function getMilestoneStyle(item) {
  const { start } = dateRange.value
  const msDate = new Date(item.date)

  let leftOffset = 0

  if (timeScale.value === 'day') {
    const diff = (msDate.getTime() - start.getTime()) / 86400000
    leftOffset = diff * slotWidth.value + slotWidth.value / 2 - 8
  } else if (timeScale.value === 'week') {
    const diff = (msDate.getTime() - start.getTime()) / (7 * 86400000)
    leftOffset = diff * slotWidth.value + slotWidth.value / 2 - 8
  } else {
    const startMonth = new Date(start.getFullYear(), start.getMonth(), 1)
    const msMonth = new Date(msDate.getFullYear(), msDate.getMonth(), 1)
    const monthsDiff = (msMonth.getFullYear() - startMonth.getFullYear()) * 12 +
      (msMonth.getMonth() - startMonth.getMonth())
    leftOffset = monthsDiff * slotWidth.value + slotWidth.value / 2 - 8
  }

  return {
    left: leftOffset + 'px'
  }
}

// 判断是否逾期
function isOverdue(task) {
  const dueDate = task.due_date || task.end_date
  if (!dueDate || task.status === 'done') return false
  return new Date(dueDate) < new Date(new Date().toDateString())
}

// 日期格式化
function formatDate(dateStr) {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

// 同步左右滚动
function syncScroll(event) {
  if (leftBodyRef.value) {
    leftBodyRef.value.scrollTop = event.target.scrollTop
  }
}

// 滚动到今天
function scrollToToday() {
  if (rightBodyRef.value && todayOffset.value >= 0) {
    const scrollLeft = todayOffset.value - rightBodyRef.value.clientWidth / 2
    rightBodyRef.value.scrollTo({ left: Math.max(0, scrollLeft), behavior: 'smooth' })
  }
}

// 加载甘特图数据
async function loadGanttData() {
  loading.value = true
  try {
    const [taskResult, milestoneResult] = await Promise.all([
      window.api.tasks.getGanttData({ projectId: projectId.value }),
      window.api.milestones.list({ projectId: projectId.value })
    ])
    // getGanttData 返回 { tasks, milestones } 对象
    ganttTasks.value = Array.isArray(taskResult?.tasks) ? taskResult.tasks : (Array.isArray(taskResult) ? taskResult : [])
    milestones.value = Array.isArray(milestoneResult) ? milestoneResult : []
  } catch (error) {
    console.error('获取甘特图数据失败:', error)
    ganttTasks.value = []
    milestones.value = []
  } finally {
    loading.value = false
  }
}

// 监听 projectId 变化，自动加载数据
watch(projectId, (newId) => {
  if (newId && newId !== 'undefined' && newId !== 'null') {
    loadGanttData().then(() => {
      nextTick(scrollToToday)
    })
  }
}, { immediate: true })
</script>

<style scoped>
.gantt-view {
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
}

.task-count-info {
  font-size: 13px;
  color: #909399;
}

/* 甘特图容器 */
.gantt-container {
  display: flex;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

/* 左侧固定列 */
.gantt-left {
  width: 30%;
  min-width: 200px;
  max-width: 400px;
  flex-shrink: 0;
  border-right: 1px solid #ebeef5;
  display: flex;
  flex-direction: column;
}

.gantt-left-header {
  height: 44px;
  display: flex;
  align-items: center;
  padding: 0 16px;
  background: #fafafa;
  border-bottom: 1px solid #ebeef5;
  font-weight: 600;
  font-size: 13px;
  color: #606266;
}

.gantt-left-body {
  overflow-y: auto;
  overflow-x: hidden;
}

.gantt-row-left {
  display: flex;
  align-items: center;
  padding: 0 16px;
  border-bottom: 1px solid #f5f5f5;
  font-size: 13px;
  color: #303133;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color 0.15s;
}

.gantt-row-left:hover {
  background-color: #f5f7fa;
}

.gantt-row-left.is-child {
  color: #606266;
  font-size: 12px;
}

.gantt-row-left.is-milestone {
  color: #E6A23C;
  font-weight: 500;
}

.tree-indent {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.tree-icon {
  color: #C0C4CC;
  margin-right: 4px;
}

.task-name {
  overflow: hidden;
  text-overflow: ellipsis;
}

.milestone-marker {
  margin-right: 4px;
  color: #E6A23C;
}

/* 右侧时间轴 */
.gantt-right {
  flex: 1;
  overflow-x: auto;
  overflow-y: auto;
}

/* 时间刻度行 */
.gantt-timeline-header {
  display: flex;
  height: 44px;
  border-bottom: 1px solid #ebeef5;
  background: #fafafa;
  position: sticky;
  top: 0;
  z-index: 10;
}

.time-slot {
  display: flex;
  align-items: center;
  justify-content: center;
  border-right: 1px solid #f0f0f0;
  flex-shrink: 0;
}

.time-slot.is-today {
  background-color: #ecf5ff;
}

.time-slot.is-weekend {
  background-color: #fafafa;
}

.slot-label {
  font-size: 11px;
  color: #909399;
  white-space: nowrap;
}

.time-slot.is-today .slot-label {
  color: #409EFF;
  font-weight: 600;
}

/* 任务条区域 */
.gantt-timeline-body {
  position: relative;
  min-height: 100%;
}

.gantt-row-right {
  border-bottom: 1px solid #f5f5f5;
  position: relative;
}

/* 任务条 */
.task-bar-wrapper {
  position: absolute;
  top: 8px;
  height: 24px;
  border-radius: 4px;
  overflow: hidden;
}

.task-bar {
  position: absolute;
  top: 0;
  left: 0;
  height: 100%;
  border-radius: 4px;
}

.plan-bar {
  width: 100%;
  background-color: #409EFF;
  opacity: 0.85;
}

.plan-bar.is-overdue {
  background-color: #F56C6C;
}

.progress-bar {
  background-color: #67C23A;
  opacity: 0.9;
  z-index: 1;
}

.bar-label {
  position: absolute;
  left: 6px;
  top: 50%;
  transform: translateY(-50%);
  font-size: 11px;
  color: #fff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: calc(100% - 12px);
}

/* 里程碑菱形 */
.milestone-diamond {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  font-size: 16px;
  color: #E6A23C;
  cursor: pointer;
  z-index: 2;
}

.milestone-diamond:hover {
  color: #d48806;
  font-size: 20px;
}

/* 今天标记线 */
.today-line {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background-color: #F56C6C;
  z-index: 5;
  pointer-events: none;
}

.today-line-label {
  position: absolute;
  top: -22px;
  left: 50%;
  transform: translateX(-50%);
  font-size: 10px;
  color: #F56C6C;
  white-space: nowrap;
  font-weight: 600;
  background: #fff;
  padding: 0 4px;
  border-radius: 2px;
}

/* 空状态 */
.gantt-empty {
  margin-top: 80px;
}
</style>
