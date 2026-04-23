<template>
  <div v-loading="loading" class="risk-matrix-view">
    <!-- 顶部工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <h3 class="page-title">风险矩阵</h3>
        <el-tag size="small" type="info">{{ risks.length }} 个风险</el-tag>
      </div>
      <div class="toolbar-right">
        <el-button type="primary" :icon="Plus" @click="openCreateDialog">新建风险</el-button>
      </div>
    </div>

    <!-- 上部：5x5 风险矩阵热力图 -->
    <el-card shadow="hover" class="matrix-card">
      <template #header>
        <div class="card-header">
          <span class="card-title">风险热力图</span>
          <div class="matrix-legend">
            <span class="legend-item"><span class="legend-color" style="background: #e8f5e9"></span>低</span>
            <span class="legend-item"><span class="legend-color" style="background: #fff9c4"></span>中</span>
            <span class="legend-item"><span class="legend-color" style="background: #ffe0b2"></span>高</span>
            <span class="legend-item"><span class="legend-color" style="background: #ffcdd2"></span>严重</span>
          </div>
        </div>
      </template>

      <div class="matrix-container">
        <!-- Y轴标签 -->
        <div class="matrix-y-label">
          <span class="axis-label">影响程度</span>
        </div>

        <div class="matrix-body">
          <!-- Y轴刻度 -->
          <div class="matrix-y-axis">
            <div v-for="(label, index) in impactLabels" :key="'y-' + index" class="axis-y-item">
              {{ label }}
            </div>
          </div>

          <!-- 矩阵网格 -->
          <div class="matrix-grid">
            <div
              v-for="(cell, index) in matrixCells"
              :key="'cell-' + index"
              class="matrix-cell"
              :style="{ backgroundColor: cell.color }"
              @click="handleCellClick(cell)"
            >
              <span class="cell-count" :class="{ 'has-risks': cell.count > 0 }">
                {{ cell.count }}
              </span>
            </div>
          </div>

          <!-- X轴刻度 -->
          <div class="matrix-x-axis">
            <div v-for="(label, index) in probabilityLabels" :key="'x-' + index" class="axis-x-item">
              {{ label }}
            </div>
          </div>
        </div>

        <!-- X轴标签 -->
        <div class="matrix-x-label">
          <span class="axis-label">可能性</span>
        </div>
      </div>
    </el-card>

    <!-- 下部：风险详情表格 -->
    <el-card shadow="hover" class="table-card">
      <template #header>
        <div class="card-header">
          <span class="card-title">风险列表</span>
        </div>
      </template>

      <el-table :data="risks" stripe style="width: 100%">
        <el-table-column prop="title" label="风险标题" min-width="180" show-overflow-tooltip />
        <el-table-column prop="category" label="类别" width="120">
          <template #default="{ row }">
            {{ getCategoryLabel(row.category) }}
          </template>
        </el-table-column>
        <el-table-column label="等级" width="100">
          <template #default="{ row }">
            <el-tag :type="getLevelTagType(row)" size="small">{{ getRiskLevel(row) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="可能性" width="100" prop="probability">
          <template #default="{ row }">
            {{ getProbabilityLabel(row.probability) }}
          </template>
        </el-table-column>
        <el-table-column label="影响" width="100" prop="impact">
          <template #default="{ row }">
            {{ getImpactLabel(row.impact) }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <StatusTag v-if="row.status" :status="row.status" type="risk" size="small" />
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column prop="owner" label="负责人" width="120">
          <template #default="{ row }">
            {{ row.owner || '-' }}
          </template>
        </el-table-column>
        <el-table-column label="截止日期" width="120" prop="due_date">
          <template #default="{ row }">
            {{ row.due_date || '-' }}
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button type="primary" text size="small" @click="openEditDialog(row)">编辑</el-button>
            <el-popconfirm
              title="确定要删除该风险吗？"
              confirm-button-text="确定"
              cancel-button-text="取消"
              confirm-button-type="danger"
              @confirm="handleDeleteRisk(row)"
            >
              <template #reference>
                <el-button type="danger" text size="small">删除</el-button>
              </template>
            </el-popconfirm>
            <el-button type="warning" text size="small" :loading="aiAssessing[row.id]" @click="handleAiAssess(row)">
              AI评估
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="risks.length === 0" description="暂无风险记录" />
    </el-card>

    <!-- 新建/编辑风险对话框 -->
    <el-dialog
      v-model="showFormDialog"
      :title="isEditing ? '编辑风险' : '新建风险'"
      width="600px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="riskFormRef"
        :model="riskForm"
        :rules="riskRules"
        label-width="90px"
        label-position="right"
      >
        <el-form-item label="风险标题" prop="title">
          <el-input v-model="riskForm.title" placeholder="请输入风险标题" />
        </el-form-item>
        <el-form-item label="类别" prop="category">
          <el-select v-model="riskForm.category" placeholder="请选择类别" style="width: 100%">
            <el-option label="技术风险" value="technical" />
            <el-option label="管理风险" value="management" />
            <el-option label="资源风险" value="resource" />
            <el-option label="外部风险" value="external" />
            <el-option label="质量风险" value="quality" />
            <el-option label="进度风险" value="schedule" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="风险等级" prop="risk_level">
              <el-select v-model="riskForm.risk_level" placeholder="请选择" style="width: 100%">
                <el-option label="低" value="low" />
                <el-option label="中" value="medium" />
                <el-option label="高" value="high" />
                <el-option label="严重" value="critical" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="可能性" prop="probability">
              <el-select v-model="riskForm.probability" placeholder="请选择" style="width: 100%">
                <el-option label="罕见 (1)" :value="1" />
                <el-option label="不太可能 (2)" :value="2" />
                <el-option label="可能 (3)" :value="3" />
                <el-option label="很可能 (4)" :value="4" />
                <el-option label="几乎确定 (5)" :value="5" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="影响程度" prop="impact">
              <el-select v-model="riskForm.impact" placeholder="请选择" style="width: 100%">
                <el-option label="可忽略 (1)" :value="1" />
                <el-option label="轻微 (2)" :value="2" />
                <el-option label="中等 (3)" :value="3" />
                <el-option label="重大 (4)" :value="4" />
                <el-option label="灾难性 (5)" :value="5" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="负责人" prop="owner">
              <el-select v-model="riskForm.owner" placeholder="请选择负责人" clearable style="width: 100%">
                <el-option
                  v-for="user in userList"
                  :key="user.id"
                  :label="user.username || user.name"
                  :value="user.username || user.name"
                />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="触发条件" prop="trigger_conditions">
          <el-input v-model="riskForm.trigger_conditions" type="textarea" :rows="2" placeholder="请输入触发条件" />
        </el-form-item>
        <el-form-item label="应对方案" prop="mitigation_plan">
          <el-input v-model="riskForm.mitigation_plan" type="textarea" :rows="3" placeholder="请输入应对方案" />
        </el-form-item>
        <el-form-item label="截止日期" prop="due_date">
          <el-date-picker
            v-model="riskForm.due_date"
            type="date"
            placeholder="选择截止日期"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showFormDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmitRisk">确定</el-button>
      </template>
    </el-dialog>

    <!-- 矩阵单元格风险列表弹窗 -->
    <el-dialog
      v-model="showCellDialog"
      :title="cellDialogTitle"
      width="560px"
      destroy-on-close
    >
      <el-table :data="cellRisks" stripe style="width: 100%">
        <el-table-column prop="title" label="风险标题" min-width="180" />
        <el-table-column label="类别" width="100">
          <template #default="{ row }">
            {{ getCategoryLabel(row.category) }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="100">
          <template #default="{ row }">
            <StatusTag v-if="row.status" :status="row.status" type="risk" size="small" />
            <span v-else>-</span>
          </template>
        </el-table-column>
        <el-table-column prop="owner" label="负责人" width="100">
          <template #default="{ row }">
            {{ row.owner || '-' }}
          </template>
        </el-table-column>
      </el-table>
      <el-empty v-if="cellRisks.length === 0" description="该区域暂无风险" />
      <template #footer>
        <el-button @click="showCellDialog = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- AI评估结果对话框 -->
    <el-dialog
      v-model="showAiDialog"
      title="AI风险评估结果"
      width="640px"
      destroy-on-close
    >
      <div v-if="aiResult" class="ai-result">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="风险标题">{{ aiResult.riskTitle || currentRiskTitle }}</el-descriptions-item>
          <el-descriptions-item label="评估时间">{{ aiResult.evaluatedAt || new Date().toLocaleString() }}</el-descriptions-item>
        </el-descriptions>
        <el-divider content-position="left">评估详情</el-divider>
        <div class="ai-result-content" v-html="formatAiResult(aiResult)"></div>
      </div>
      <div v-else class="ai-loading">
        <el-icon class="is-loading" :size="32" color="#409EFF"><Loading /></el-icon>
        <p>AI正在评估风险，请稍候...</p>
      </div>
      <template #footer>
        <el-button @click="showAiDialog = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Plus, Loading } from '@element-plus/icons-vue'
import StatusTag from '@/components/StatusTag.vue'

const route = useRoute()
const projectId = computed(() => route.params.id)

// 页面状态
const loading = ref(false)
const submitting = ref(false)
const aiAssessing = reactive({})

// 数据
const risks = ref([])
const userList = ref([])

// 对话框状态
const showFormDialog = ref(false)
const showCellDialog = ref(false)
const showAiDialog = ref(false)
const isEditing = ref(false)
const editingRiskId = ref(null)

// AI评估
const aiResult = ref(null)
const currentRiskTitle = ref('')

// 矩阵单元格弹窗
const cellDialogTitle = ref('')
const cellRisks = ref([])

// 表单
const riskFormRef = ref(null)
const riskForm = reactive({
  title: '',
  category: '',
  risk_level: 'medium',
  probability: 3,
  impact: 3,
  trigger_conditions: '',
  mitigation_plan: '',
  owner: '',
  due_date: ''
})

const riskRules = {
  title: [{ required: true, message: '请输入风险标题', trigger: 'blur' }],
  category: [{ required: true, message: '请选择类别', trigger: 'change' }],
  risk_level: [{ required: true, message: '请选择风险等级', trigger: 'change' }],
  probability: [{ required: true, message: '请选择可能性', trigger: 'change' }],
  impact: [{ required: true, message: '请选择影响程度', trigger: 'change' }]
}

// 矩阵配置
// 横轴：可能性（罕见 -> 几乎确定），1-5
// 纵轴：影响程度（灾难性 -> 可忽略），5-1（从上到下）
const probabilityLabels = ['罕见', '不太可能', '可能', '很可能', '几乎确定']
const impactLabels = ['灾难性', '重大', '中等', '轻微', '可忽略']

// 风险等级颜色映射
function getCellColor(probability, impact) {
  const score = probability * impact
  if (score >= 15) return '#ffcdd2'  // 严重 - 红
  if (score >= 10) return '#ffe0b2'  // 高 - 橙
  if (score >= 4) return '#fff9c4'   // 中 - 黄
  return '#e8f5e9'                   // 低 - 绿
}

// 构建矩阵单元格
const matrixCells = computed(() => {
  const cells = []
  // 从上到下：影响程度 5 -> 1
  for (let impact = 5; impact >= 1; impact--) {
    // 从左到右：可能性 1 -> 5
    for (let probability = 1; probability <= 5; probability++) {
      const count = risks.value.filter(r =>
        Number(r.probability) === probability && Number(r.impact) === impact
      ).length

      cells.push({
        probability,
        impact,
        count,
        color: getCellColor(probability, impact)
      })
    }
  }
  return cells
})

// 类别映射
const categoryMap = {
  technical: '技术风险',
  management: '管理风险',
  resource: '资源风险',
  external: '外部风险',
  quality: '质量风险',
  schedule: '进度风险',
  other: '其他'
}

function getCategoryLabel(category) {
  return categoryMap[category] || category || '-'
}

// 可能性标签
function getProbabilityLabel(val) {
  const labels = { 1: '罕见', 2: '不太可能', 3: '可能', 4: '很可能', 5: '几乎确定' }
  return labels[Number(val)] || val || '-'
}

// 影响标签
function getImpactLabel(val) {
  const labels = { 1: '可忽略', 2: '轻微', 3: '中等', 4: '重大', 5: '灾难性' }
  return labels[Number(val)] || val || '-'
}

// 风险等级
function getRiskLevel(risk) {
  const p = Number(risk.probability) || 0
  const i = Number(risk.impact) || 0
  const score = p * i
  if (risk.risk_level) {
    const levelMap = { low: '低', medium: '中', high: '高', critical: '严重' }
    return levelMap[risk.risk_level] || risk.risk_level
  }
  if (score >= 15) return '严重'
  if (score >= 10) return '高'
  if (score >= 4) return '中'
  return '低'
}

function getLevelTagType(risk) {
  const p = Number(risk.probability) || 0
  const i = Number(risk.impact) || 0
  const score = p * i
  if (risk.risk_level === 'critical' || score >= 15) return 'danger'
  if (risk.risk_level === 'high' || score >= 10) return 'warning'
  if (risk.risk_level === 'medium' || score >= 4) return ''
  return 'success'
}

// 格式化AI评估结果
function formatAiResult(result) {
  if (!result) return '<p>暂无评估结果</p>'
  if (typeof result === 'string') {
    return result.replace(/\n/g, '<br/>')
  }
  // 如果是对象，尝试提取内容
  const content = result.content || result.result || result.analysis || result.suggestion || JSON.stringify(result, null, 2)
  return String(content).replace(/\n/g, '<br/>')
}

// 加载风险列表
async function loadRisks() {
  loading.value = true
  try {
    const result = await window.api.risks.list({ project_id: projectId.value })
    risks.value = result?.list || []
  } catch (error) {
    console.error('获取风险列表失败:', error)
    risks.value = []
  } finally {
    loading.value = false
  }
}

// 加载用户列表
async function loadUsers() {
  try {
    const result = await window.api.auth.getUserList({})
    userList.value = result?.list || []
  } catch (error) {
    console.error('获取用户列表失败:', error)
    userList.value = []
  }
}

// 矩阵单元格点击
function handleCellClick(cell) {
  const filtered = risks.value.filter(r =>
    Number(r.probability) === cell.probability && Number(r.impact) === cell.impact
  )
  cellDialogTitle.value = `可能性: ${getProbabilityLabel(cell.probability)} / 影响: ${getImpactLabel(cell.impact)} (${cell.count}个风险)`
  cellRisks.value = filtered
  showCellDialog.value = true
}

// 新建风险
function openCreateDialog() {
  isEditing.value = false
  editingRiskId.value = null
  Object.assign(riskForm, {
    title: '',
    category: '',
    risk_level: 'medium',
    probability: 3,
    impact: 3,
    trigger_conditions: '',
    mitigation_plan: '',
    owner: '',
    due_date: ''
  })
  showFormDialog.value = true
}

// 编辑风险
function openEditDialog(risk) {
  isEditing.value = true
  editingRiskId.value = risk.id
  Object.assign(riskForm, {
    title: risk.title || '',
    category: risk.category || '',
    risk_level: risk.risk_level || 'medium',
    probability: Number(risk.probability) || 3,
    impact: Number(risk.impact) || 3,
    trigger_conditions: risk.trigger_conditions || '',
    mitigation_plan: risk.mitigation_plan || '',
    owner: risk.owner || '',
    due_date: risk.due_date || ''
  })
  showFormDialog.value = true
}

// 提交风险表单
async function handleSubmitRisk() {
  const valid = await riskFormRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    if (isEditing.value) {
      await window.api.risks.update({
        id: editingRiskId.value,
        ...JSON.parse(JSON.stringify(riskForm))
      })
      ElMessage.success('风险更新成功')
    } else {
      await window.api.risks.create({
        project_id: projectId.value,
        ...JSON.parse(JSON.stringify(riskForm))
      })
      ElMessage.success('风险创建成功')
    }
    showFormDialog.value = false
    riskFormRef.value.resetFields()
    await loadRisks()
  } catch (error) {
    console.error(isEditing.value ? '更新风险失败:' : '创建风险失败:', error)
    ElMessage.error(isEditing.value ? '更新风险失败' : '创建风险失败')
  } finally {
    submitting.value = false
  }
}

// 删除风险
async function handleDeleteRisk(risk) {
  try {
    await window.api.risks.delete({ id: risk.id })
    ElMessage.success('风险已删除')
    await loadRisks()
  } catch (error) {
    console.error('删除风险失败:', error)
    ElMessage.error('删除风险失败')
  }
}

// AI评估
async function handleAiAssess(risk) {
  currentRiskTitle.value = risk.title
  aiResult.value = null
  showAiDialog.value = true

  aiAssessing[risk.id] = true
  try {
    const result = await window.api.ai.assessRisk({
      project_id: projectId.value,
      risk_id: risk.id,
      title: risk.title,
      description: risk.description,
      category: risk.category,
      probability: risk.probability,
      impact: risk.impact,
      trigger_conditions: risk.trigger_conditions,
      mitigation_plan: risk.mitigation_plan
    })
    aiResult.value = result
  } catch (error) {
    console.error('AI评估失败:', error)
    ElMessage.error('AI评估失败，请检查AI配置')
    aiResult.value = { content: 'AI评估失败，请检查AI配置后重试。' }
  } finally {
    aiAssessing[risk.id] = false
  }
}

// 监听 projectId 变化
watch(projectId, (newId) => {
  if (newId) {
    loadRisks()
  }
})

onMounted(async () => {
  if (projectId.value === 'undefined' || projectId.value === 'null') return
  await Promise.all([loadRisks(), loadUsers()])
})
</script>

<style scoped>
.risk-matrix-view {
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

.page-title {
  margin: 0;
  font-size: 18px;
  font-weight: 600;
  color: #303133;
}

.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 卡片通用 */
.matrix-card,
.table-card {
  border-radius: 8px;
  margin-bottom: 16px;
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

/* 矩阵图例 */
.matrix-legend {
  display: flex;
  align-items: center;
  gap: 16px;
}

.legend-item {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #606266;
}

.legend-color {
  width: 16px;
  height: 16px;
  border-radius: 3px;
  border: 1px solid #e0e0e0;
}

/* 矩阵容器 */
.matrix-container {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 0;
}

.matrix-y-label,
.matrix-x-label {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.matrix-y-label {
  writing-mode: vertical-lr;
  transform: rotate(180deg);
}

.axis-label {
  font-size: 13px;
  font-weight: 600;
  color: #606266;
  white-space: nowrap;
}

.matrix-body {
  display: flex;
  flex-direction: column;
  gap: 0;
}

/* Y轴 */
.matrix-y-axis {
  display: flex;
  flex-direction: column;
  width: 70px;
  flex-shrink: 0;
}

.axis-y-item {
  height: 64px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-right: 8px;
  font-size: 12px;
  color: #606266;
}

/* 矩阵网格 */
.matrix-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  grid-template-rows: repeat(5, 64px);
  gap: 2px;
  border: 1px solid #e0e0e0;
  border-radius: 4px;
  overflow: hidden;
}

.matrix-cell {
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s;
  min-width: 80px;
  position: relative;
}

.matrix-cell:hover {
  filter: brightness(0.95);
  transform: scale(1.02);
  z-index: 1;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
}

.cell-count {
  font-size: 20px;
  font-weight: 700;
  color: #C0C4CC;
  transition: color 0.2s;
}

.cell-count.has-risks {
  color: #303133;
}

/* X轴 */
.matrix-x-axis {
  display: flex;
  width: 100%;
  margin-left: 70px;
}

.axis-x-item {
  flex: 1;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  color: #606266;
}

/* AI评估结果 */
.ai-result {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.ai-result-content {
  font-size: 14px;
  line-height: 1.8;
  color: #303133;
  padding: 16px;
  background: #f5f7fa;
  border-radius: 6px;
  white-space: pre-wrap;
}

.ai-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  padding: 40px 0;
  color: #909399;
}
</style>
