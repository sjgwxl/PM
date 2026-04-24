<template>
  <div v-loading="pageLoading" class="project-detail-view">
    <!-- 顶部项目信息头 -->
    <div v-if="project" class="project-header">
      <div class="header-left">
        <el-button text @click="router.push('/projects')">
          <el-icon><ArrowLeft /></el-icon>
          返回列表
        </el-button>
        <div class="header-info">
          <h1 class="project-title">{{ project.name }}</h1>
          <div class="header-tags">
            <el-dropdown trigger="click" @command="handleStatusChange">
              <el-button class="status-dropdown-btn" size="small">
                <StatusTag :status="project.status" type="project" />
                <el-icon class="el-icon--right"><ArrowDown /></el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-for="opt in statusOptions"
                    :key="opt.value"
                    :command="opt.value"
                    :disabled="opt.value === project.status"
                  >
                    {{ opt.label }}
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <PriorityTag v-if="project.priority" :priority="project.priority" />
          </div>
        </div>
      </div>
      <div class="header-actions">
        <el-button :icon="Edit" @click="showEditDialog = true">编辑</el-button>
        <el-popconfirm
          title="确定要删除该项目吗？删除后不可恢复。"
          confirm-button-text="确定删除"
          cancel-button-text="取消"
          confirm-button-type="danger"
          @confirm="handleDelete"
        >
          <template #reference>
            <el-button type="danger" :icon="Delete">删除</el-button>
          </template>
        </el-popconfirm>
      </div>
    </div>

    <!-- 标签页 -->
    <el-tabs v-if="project" v-model="activeTab" class="detail-tabs">
      <!-- 基本信息 -->
      <el-tab-pane label="基本信息" name="info">
        <el-card shadow="never" class="tab-card">
          <template #header>
            <div class="tab-card-header">
              <span>项目基本信息</span>
              <el-button v-if="!isEditing" type="primary" text :icon="Edit" @click="isEditing = true">编辑</el-button>
              <div v-else class="edit-actions">
                <el-button @click="cancelEdit">取消</el-button>
                <el-button type="primary" :loading="saving" @click="saveEdit">保存</el-button>
              </div>
            </div>
          </template>
          <!-- 查看模式 -->
          <el-descriptions v-if="!isEditing" :column="2" border>
            <el-descriptions-item label="项目名称">{{ project.name }}</el-descriptions-item>
            <el-descriptions-item label="项目类型">{{ getTypeLabel(project.type) }}</el-descriptions-item>
            <el-descriptions-item label="项目状态">
              <StatusTag :status="project.status" type="project" />
            </el-descriptions-item>
            <el-descriptions-item label="优先级">
              <PriorityTag v-if="project.priority" :priority="project.priority" />
              <span v-else>-</span>
            </el-descriptions-item>
            <el-descriptions-item label="开始日期">{{ project.start_date || '-' }}</el-descriptions-item>
            <el-descriptions-item label="结束日期">{{ project.end_date || '-' }}</el-descriptions-item>
            <el-descriptions-item label="客户名称">{{ project.client || '-' }}</el-descriptions-item>
            <el-descriptions-item label="项目负责人">{{ project.manager?.display_name || project.manager?.username || '-' }}</el-descriptions-item>
            <el-descriptions-item label="预算">
              {{ project.budget ? `¥${Number(project.budget).toLocaleString()}` : '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="创建时间">{{ project.created_at || '-' }}</el-descriptions-item>
            <el-descriptions-item label="更新时间">{{ project.updated_at || '-' }}</el-descriptions-item>
            <el-descriptions-item label="项目描述" :span="2">
              {{ project.description || '-' }}
            </el-descriptions-item>
          </el-descriptions>
          <!-- 编辑模式 -->
          <el-form
            v-else
            ref="editFormRef"
            :model="editForm"
            :rules="editRules"
            label-width="90px"
            label-position="right"
            style="max-width: 700px"
          >
            <el-form-item label="项目名称" prop="name">
              <el-input v-model="editForm.name" placeholder="请输入项目名称" />
            </el-form-item>
            <el-form-item label="项目类型" prop="type">
              <el-select v-model="editForm.type" placeholder="请选择项目类型" style="width: 100%">
                <el-option label="软件研发" value="software" />
                <el-option label="市场营销" value="marketing" />
                <el-option label="工程建设" value="engineering" />
                <el-option label="研发创新" value="research" />
                <el-option label="其他" value="other" />
              </el-select>
            </el-form-item>
            <el-form-item label="项目描述" prop="description">
              <el-input v-model="editForm.description" type="textarea" :rows="3" placeholder="请输入项目描述" />
            </el-form-item>
            <el-form-item label="客户名称" prop="client">
              <el-input v-model="editForm.client" placeholder="请输入客户名称" />
            </el-form-item>
            <el-form-item label="项目负责人" prop="manager_id">
              <el-select v-model="editForm.manager_id" placeholder="请选择项目负责人" clearable style="width: 100%">
                <el-option v-for="user in pmUserList" :key="user.id" :label="user.display_name || user.username" :value="user.id" />
              </el-select>
            </el-form-item>
            <el-form-item label="优先级" prop="priority">
              <el-select v-model="editForm.priority" placeholder="请选择优先级" style="width: 100%">
                <el-option label="低" value="low" />
                <el-option label="中" value="medium" />
                <el-option label="高" value="high" />
                <el-option label="紧急" value="urgent" />
              </el-select>
            </el-form-item>
            <el-form-item label="开始日期" prop="start_date">
              <el-date-picker v-model="editForm.start_date" type="date" placeholder="选择开始日期" value-format="YYYY-MM-DD" style="width: 100%" />
            </el-form-item>
            <el-form-item label="结束日期" prop="end_date">
              <el-date-picker v-model="editForm.end_date" type="date" placeholder="选择结束日期" value-format="YYYY-MM-DD" style="width: 100%" />
            </el-form-item>
            <el-form-item label="预算" prop="budget">
              <el-input-number v-model="editForm.budget" :min="0" :precision="2" :step="10000" style="width: 100%" />
            </el-form-item>
            <el-form-item label="团队成员">
              <el-select v-model="editForm.team_members" multiple placeholder="选择团队成员" style="width: 100%">
                <el-option v-for="user in pmUserList" :key="user.id" :label="user.display_name || user.username" :value="user.id" />
              </el-select>
            </el-form-item>
          </el-form>
        </el-card>
      </el-tab-pane>

      <!-- 任务管理 -->
      <el-tab-pane label="任务管理" name="tasks">
        <el-card shadow="never" class="tab-card">
          <TaskKanbanView v-if="projectId" />
        </el-card>
      </el-tab-pane>

      <!-- 进度管理 -->
      <el-tab-pane label="进度管理" name="gantt">
        <el-card shadow="never" class="tab-card">
          <GanttView v-if="activeTab === 'gantt' && projectId" :key="activeTab" :project-id="projectId" />
        </el-card>
      </el-tab-pane>

      <!-- 文档管理 -->
      <el-tab-pane label="文档管理" name="documents">
        <el-card shadow="never" class="tab-card">
          <template #header>
            <div class="tab-card-header">
              <span>项目文档</span>
              <el-button type="primary" :icon="Upload" @click="handleUploadDocument">上传文档</el-button>
            </div>
          </template>
          <el-table :data="documents" stripe style="width: 100%">
            <el-table-column prop="title" label="文档名称" min-width="200" show-overflow-tooltip />
            <el-table-column label="类型" width="100">
              <template #default="{ row }">
                <el-tag size="small" effect="plain">{{ formatFileType(row.file_type || row.file_name) }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="大小" width="100">
              <template #default="{ row }">
                {{ formatFileSize(row.file_size) }}
              </template>
            </el-table-column>
            <el-table-column label="上传人" width="120">
              <template #default="{ row }">
                {{ row.uploader_name || row.uploader_username || row.uploaded_by || '-' }}
              </template>
            </el-table-column>
            <el-table-column prop="created_at" label="上传时间" width="180" />
            <el-table-column label="操作" width="150" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" text size="small" @click="handleOpenDocument(row)">打开</el-button>
                <el-button type="danger" text size="small" @click="handleDeleteDocument(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="documents.length === 0" description="暂无文档" />
        </el-card>
      </el-tab-pane>

      <!-- 干系人 -->
      <el-tab-pane label="干系人" name="stakeholders">
        <el-card shadow="never" class="tab-card">
          <template #header>
            <div class="tab-card-header">
              <span>项目干系人</span>
              <el-button type="primary" :icon="Plus" @click="editingStakeholderId = null; showStakeholderDialog = true">新增干系人</el-button>
            </div>
          </template>
          <el-table :data="stakeholders" stripe style="width: 100%">
            <el-table-column prop="name" label="姓名" width="120" />
            <el-table-column prop="role" label="角色" width="150" />
            <el-table-column prop="organization" label="组织" width="150" />
            <el-table-column prop="email" label="邮箱" min-width="200" />
            <el-table-column prop="influence" label="影响力" width="100" />
            <el-table-column prop="interest" label="关注度" width="100" />
            <el-table-column label="操作" width="150" fixed="right">
              <template #default="{ row }">
                <el-button type="primary" text size="small" @click="handleEditStakeholder(row)">编辑</el-button>
                <el-button type="danger" text size="small" @click="handleDeleteStakeholder(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="stakeholders.length === 0" description="暂无干系人" />
        </el-card>
      </el-tab-pane>

      <!-- 风险 -->
      <el-tab-pane label="风险" name="risks">
        <el-card shadow="never" class="tab-card">
          <template #header>
            <div class="tab-card-header">
              <span>项目风险</span>
              <el-button type="primary" :icon="Plus" @click="showRiskDialog = true">新增风险</el-button>
            </div>
          </template>
          <el-table :data="risks" stripe style="width: 100%">
            <el-table-column prop="title" label="风险标题" min-width="200" />
            <el-table-column prop="category" label="类别" width="120" />
            <el-table-column label="概率" width="80">
              <template #default="{ row }">{{ row.probability || '-' }}</template>
            </el-table-column>
            <el-table-column label="影响" width="80">
              <template #default="{ row }">{{ row.impact || '-' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <StatusTag v-if="row.status" :status="row.status" type="risk" size="small" />
                <span v-else>-</span>
              </template>
            </el-table-column>
            <el-table-column label="负责人" width="120">
              <template #default="{ row }">
                {{ row.owner_name || row.owner_username || row.owner || '-' }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button type="danger" text size="small" @click="handleDeleteRisk(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="risks.length === 0" description="暂无风险记录" />
        </el-card>
      </el-tab-pane>

      <!-- AI分析 -->
      <el-tab-pane label="AI分析" name="ai">
        <el-card shadow="never" class="tab-card">
          <template #header>
            <div class="tab-card-header">
              <span>AI智能分析</span>
              <el-button type="primary" :icon="MagicStick" @click="handleAiAnalyze">开始分析</el-button>
            </div>
          </template>
          <div class="ai-section">
            <div class="ai-actions">
              <el-button @click="handleAiSuggestSubtasks">AI建议子任务</el-button>
              <el-button @click="handleAiIdentifyRisks">AI识别风险</el-button>
              <el-button @click="handleAiEstimateTime">AI估算时间</el-button>
            </div>
            <el-divider content-position="left">历史分析记录</el-divider>
            <el-table :data="aiAnalyses" stripe style="width: 100%">
              <el-table-column prop="type" label="分析类型" width="150" />
              <el-table-column prop="summary" label="摘要" min-width="300" />
              <el-table-column prop="created_at" label="分析时间" width="180" />
              <el-table-column label="操作" width="120" fixed="right">
                <template #default="{ row }">
                  <el-button type="primary" text size="small" @click="viewAiAnalysis(row)">查看详情</el-button>
                </template>
              </el-table-column>
            </el-table>
            <el-empty v-if="aiAnalyses.length === 0" description="暂无分析记录" />
          </div>
        </el-card>
      </el-tab-pane>

      <!-- 待办 -->
      <el-tab-pane label="待办" name="todos">
        <el-card shadow="never" class="tab-card">
          <template #header>
            <div class="tab-card-header">
              <span>待办事项</span>
              <el-button type="primary" :icon="Plus" @click="showTodoDialog = true">新增待办</el-button>
            </div>
          </template>
          <el-table :data="todos" stripe style="width: 100%">
            <el-table-column label="状态" width="100">
              <template #default="{ row }">
                <el-checkbox
                  :model-value="row.status === 'completed'"
                  @change="handleTodoStatusChange(row, $event)"
                />
              </template>
            </el-table-column>
            <el-table-column prop="title" label="待办内容" min-width="300">
              <template #default="{ row }">
                <span :class="{ 'todo-completed': row.status === 'completed' }">{{ row.title }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="priority" label="优先级" width="100">
              <template #default="{ row }">
                <PriorityTag v-if="row.priority" :priority="row.priority" size="small" />
              </template>
            </el-table-column>
            <el-table-column prop="due_date" label="截止日期" width="120" />
            <el-table-column label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <el-button type="danger" text size="small" @click="handleDeleteTodo(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <el-empty v-if="todos.length === 0" description="暂无待办事项" />
        </el-card>
      </el-tab-pane>
    </el-tabs>

    <!-- 编辑项目对话框 -->
    <el-dialog
      v-model="showEditDialog"
      title="编辑项目"
      width="560px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="dialogEditFormRef"
        :model="dialogEditForm"
        :rules="editRules"
        label-width="90px"
        label-position="right"
      >
        <el-form-item label="项目名称" prop="name">
          <el-input v-model="dialogEditForm.name" placeholder="请输入项目名称" />
        </el-form-item>
        <el-form-item label="项目类型" prop="type">
          <el-select v-model="dialogEditForm.type" placeholder="请选择项目类型" style="width: 100%">
            <el-option label="软件研发" value="software" />
            <el-option label="市场营销" value="marketing" />
            <el-option label="工程建设" value="engineering" />
            <el-option label="研发创新" value="research" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="项目描述" prop="description">
          <el-input v-model="dialogEditForm.description" type="textarea" :rows="3" placeholder="请输入项目描述" />
        </el-form-item>
        <el-form-item label="客户名称" prop="client">
          <el-input v-model="dialogEditForm.client" placeholder="请输入客户名称" />
        </el-form-item>
        <el-form-item label="优先级" prop="priority">
          <el-select v-model="dialogEditForm.priority" placeholder="请选择优先级" style="width: 100%">
            <el-option label="低" value="low" />
            <el-option label="中" value="medium" />
            <el-option label="高" value="high" />
            <el-option label="紧急" value="urgent" />
          </el-select>
        </el-form-item>
        <el-form-item label="开始日期" prop="start_date">
          <el-date-picker v-model="dialogEditForm.start_date" type="date" placeholder="选择开始日期" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="结束日期" prop="end_date">
          <el-date-picker v-model="dialogEditForm.end_date" type="date" placeholder="选择结束日期" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item label="预算" prop="budget">
          <el-input-number v-model="dialogEditForm.budget" :min="0" :precision="2" :step="10000" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showEditDialog = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleDialogSave">保存</el-button>
      </template>
    </el-dialog>

    <!-- 新增/编辑干系人对话框 -->
    <el-dialog
      v-model="showStakeholderDialog"
      :title="editingStakeholderId ? '编辑干系人' : '新增干系人'"
      width="480px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="stakeholderFormRef"
        :model="stakeholderForm"
        :rules="stakeholderRules"
        label-width="80px"
      >
        <el-form-item label="姓名" prop="name">
          <el-input v-model="stakeholderForm.name" placeholder="请输入姓名" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="stakeholderForm.role" placeholder="请选择角色" style="width: 100%">
            <el-option label="赞助方" value="sponsor" />
            <el-option label="客户" value="customer" />
            <el-option label="团队成员" value="team_member" />
            <el-option label="供应商" value="vendor" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="组织" prop="organization">
          <el-input v-model="stakeholderForm.organization" placeholder="请输入组织" />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input v-model="stakeholderForm.email" placeholder="请输入邮箱" />
        </el-form-item>
        <el-form-item label="影响力" prop="influence">
          <el-select v-model="stakeholderForm.influence" placeholder="请选择" style="width: 100%">
            <el-option label="高" value="high" />
            <el-option label="中" value="medium" />
            <el-option label="低" value="low" />
          </el-select>
        </el-form-item>
        <el-form-item label="关注度" prop="interest">
          <el-select v-model="stakeholderForm.interest" placeholder="请选择" style="width: 100%">
            <el-option label="高" value="high" />
            <el-option label="中" value="medium" />
            <el-option label="低" value="low" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showStakeholderDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSaveStakeholder">确定</el-button>
      </template>
    </el-dialog>

    <!-- 新增风险对话框 -->
    <el-dialog
      v-model="showRiskDialog"
      title="新增风险"
      width="520px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="riskFormRef"
        :model="riskForm"
        :rules="riskRules"
        label-width="80px"
      >
        <el-form-item label="风险标题" prop="title">
          <el-input v-model="riskForm.title" placeholder="请输入风险标题" />
        </el-form-item>
        <el-form-item label="类别" prop="category">
          <el-select v-model="riskForm.category" placeholder="请选择类别" style="width: 100%">
            <el-option label="进度风险" value="schedule" />
            <el-option label="成本风险" value="cost" />
            <el-option label="质量风险" value="quality" />
            <el-option label="范围风险" value="scope" />
            <el-option label="资源风险" value="resource" />
            <el-option label="外部风险" value="external" />
            <el-option label="其他" value="other" />
          </el-select>
        </el-form-item>
        <el-form-item label="描述" prop="description">
          <el-input v-model="riskForm.description" type="textarea" :rows="3" placeholder="请输入风险描述" />
        </el-form-item>
        <el-form-item label="概率" prop="probability">
          <el-rate v-model="riskForm.probability" :max="5" show-text :texts="['极低', '低', '中', '高', '极高']" />
        </el-form-item>
        <el-form-item label="影响" prop="impact">
          <el-rate v-model="riskForm.impact" :max="5" show-text :texts="['极低', '低', '中', '高', '极高']" />
        </el-form-item>
        <el-form-item label="负责人" prop="owner_id">
          <el-select v-model="riskForm.owner_id" placeholder="请选择负责人" clearable style="width: 100%">
            <el-option v-for="user in pmUserList" :key="user.id" :label="user.display_name || user.username" :value="user.id" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showRiskDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleCreateRisk">确定</el-button>
      </template>
    </el-dialog>

    <!-- 新增待办对话框 -->
    <el-dialog
      v-model="showTodoDialog"
      title="新增待办"
      width="480px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="todoFormRef"
        :model="todoForm"
        :rules="todoRules"
        label-width="80px"
      >
        <el-form-item label="待办内容" prop="title">
          <el-input v-model="todoForm.title" placeholder="请输入待办内容" />
        </el-form-item>
        <el-form-item label="优先级" prop="priority">
          <el-select v-model="todoForm.priority" placeholder="请选择优先级" style="width: 100%">
            <el-option label="低" value="low" />
            <el-option label="中" value="medium" />
            <el-option label="高" value="high" />
            <el-option label="紧急" value="urgent" />
          </el-select>
        </el-form-item>
        <el-form-item label="截止日期" prop="due_date">
          <el-date-picker v-model="todoForm.due_date" type="date" placeholder="选择截止日期" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showTodoDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleCreateTodo">确定</el-button>
      </template>
    </el-dialog>

    <!-- AI分析详情对话框 -->
    <el-dialog
      v-model="showAiDetailDialog"
      title="AI分析详情"
      width="640px"
      destroy-on-close
    >
      <div v-if="currentAiAnalysis" class="ai-detail-content">
        <el-descriptions :column="2" border>
          <el-descriptions-item label="分析类型">{{ currentAiAnalysis.type }}</el-descriptions-item>
          <el-descriptions-item label="分析时间">{{ currentAiAnalysis.created_at }}</el-descriptions-item>
          <el-descriptions-item label="摘要" :span="2">{{ currentAiAnalysis.summary }}</el-descriptions-item>
        </el-descriptions>
        <el-divider content-position="left">分析结果</el-divider>
        <div class="ai-result-text" v-html="formatAiResult(currentAiAnalysis.result)"></div>
      </div>
      <template #footer>
        <el-button @click="showAiDetailDialog = false">关闭</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  ArrowLeft, Edit, Delete, Plus, Upload, MagicStick, ArrowDown
} from '@element-plus/icons-vue'
import StatusTag from '@/components/StatusTag.vue'
import PriorityTag from '@/components/PriorityTag.vue'
import TaskKanbanView from '@/views/TaskKanbanView.vue'
import GanttView from '@/views/GanttView.vue'

const route = useRoute()
const router = useRouter()

const projectId = computed(() => route.params.id)

// 页面状态
const pageLoading = ref(false)
const project = ref(null)
const activeTab = ref('info')
const saving = ref(false)
const submitting = ref(false)

// 编辑模式（基本信息tab内）
const isEditing = ref(false)
const editFormRef = ref(null)
const editForm = reactive({
  name: '',
  type: '',
  description: '',
  client: '',
  manager_id: '',
  priority: 'medium',
  start_date: '',
  end_date: '',
  budget: 0,
  team_members: []
})

// 编辑对话框
const showEditDialog = ref(false)
const dialogEditFormRef = ref(null)
const dialogEditForm = reactive({
  name: '',
  type: '',
  description: '',
  client: '',
  priority: 'medium',
  start_date: '',
  end_date: '',
  budget: 0
})

const editRules = {
  name: [{ required: true, message: '请输入项目名称', trigger: 'blur' }],
  type: [{ required: true, message: '请选择项目类型', trigger: 'change' }]
}

// 子模块数据
const documents = ref([])
const stakeholders = ref([])
const pmUserList = ref([]) // 项目负责人候选列表（排除管理员）
const risks = ref([])
const todos = ref([])
const aiAnalyses = ref([])

// 对话框状态
const showStakeholderDialog = ref(false)
const editingStakeholderId = ref(null)
const showRiskDialog = ref(false)
const showTodoDialog = ref(false)
const showAiDetailDialog = ref(false)
const currentAiAnalysis = ref(null)

// 表单
const stakeholderFormRef = ref(null)
const stakeholderForm = reactive({
  name: '', role: 'other', organization: '',
  email: '', influence: 'medium', interest: 'medium'
})
const stakeholderRules = {
  name: [{ required: true, message: '请输入姓名', trigger: 'blur' }],
  role: [{ required: true, message: '请输入角色', trigger: 'blur' }]
}

const riskFormRef = ref(null)
const riskForm = reactive({
  title: '',
  category: '',
  description: '',
  probability: 3,
  impact: 3,
  owner_id: ''
})
const riskRules = {
  title: [{ required: true, message: '请输入风险标题', trigger: 'blur' }]
}

const todoFormRef = ref(null)
const todoForm = reactive({
  title: '',
  priority: 'medium',
  due_date: ''
})
const todoRules = {
  title: [{ required: true, message: '请输入待办内容', trigger: 'blur' }]
}

// 状态选项
const statusOptions = [
  { label: '规划中', value: 'planning' },
  { label: '执行中', value: 'executing' },
  { label: '监控中', value: 'monitoring' },
  { label: '已完成', value: 'completed' },
  { label: '已归档', value: 'archived' }
]

// 类型映射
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

function formatAiResult(result) {
  if (!result) return '<p>暂无分析结果</p>'
  return String(result).replace(/\n/g, '<br/>')
}

// 加载项目详情
let loadProjectCalled = false
async function loadProject() {
  // 防护：projectId 为空、undefined 字符串、或已调用过
  if (!projectId.value || projectId.value === 'undefined' || projectId.value === 'null') {
    router.replace('/projects')
    return
  }
  if (loadProjectCalled) return
  loadProjectCalled = true
  pageLoading.value = true
  try {
    const result = await window.api.projects.getById({ id: projectId.value })
    project.value = result

    // 加载项目负责人候选列表（排除管理员）
    try {
      const userResult = await window.api.auth.getUserList({})
      const allUsers = userResult?.list || []
      pmUserList.value = allUsers.filter(u => u.role !== 'admin')
    } catch (e) {
      pmUserList.value = []
    }
  } catch (error) {
    console.error('获取项目详情失败:', error)
    ElMessage.error(error.message || '获取项目详情失败')
    // 项目不存在时自动返回项目列表
    router.replace('/projects')
  } finally {
    pageLoading.value = false
  }
}

// 加载子模块数据
async function loadDocuments() {
  try {
    const result = await window.api.documents.list({ project_id: projectId.value })
    documents.value = result?.list || []
  } catch (error) {
    console.error('获取文档列表失败:', error)
    documents.value = []
  }
}

async function loadStakeholders() {
  try {
    const result = await window.api.stakeholders.list({ project_id: projectId.value })
    stakeholders.value = result?.list || []
  } catch (error) {
    console.error('获取干系人列表失败:', error)
    stakeholders.value = []
  }
}

async function loadRisks() {
  try {
    const result = await window.api.risks.list({ project_id: projectId.value })
    risks.value = result?.list || []
  } catch (error) {
    console.error('获取风险列表失败:', error)
    risks.value = []
  }
}

async function loadTodos() {
  try {
    const result = await window.api.todos.list({ project_id: projectId.value })
    todos.value = result?.list || []
  } catch (error) {
    console.error('获取待办列表失败:', error)
    todos.value = []
  }
}

async function loadAiAnalyses() {
  try {
    const result = await window.api.aiAnalysis.list({ project_id: projectId.value })
    aiAnalyses.value = result?.list || []
  } catch (error) {
    console.error('获取AI分析列表失败:', error)
    aiAnalyses.value = []
  }
}

// 状态切换
async function handleStatusChange(newStatus) {
  try {
    await window.api.projects.update({
      id: projectId.value,
      status: newStatus
    })
    project.value.status = newStatus
    ElMessage.success('状态更新成功')
  } catch (error) {
    console.error('更新状态失败:', error)
    ElMessage.error('更新状态失败')
  }
}

// 删除项目
async function handleDelete() {
  try {
    await window.api.projects.delete({ id: projectId.value })
    ElMessage.success('项目已删除')
    router.push('/projects')
  } catch (error) {
    console.error('删除项目失败:', error)
    ElMessage.error('删除项目失败')
  }
}

// 内联编辑
function startInlineEdit() {
  if (!project.value) return
  Object.assign(editForm, {
    name: project.value.name,
    type: project.value.type,
    description: project.value.description,
    client: project.value.client,
    manager_id: project.value.manager_id || '',
    priority: project.value.priority || 'medium',
    start_date: project.value.start_date,
    end_date: project.value.end_date,
    budget: project.value.budget || 0,
    team_members: Array.isArray(project.value.team_members) ? project.value.team_members : []
  })
  isEditing.value = true
}

function cancelEdit() {
  isEditing.value = false
}

async function saveEdit() {
  const valid = await editFormRef.value.validate().catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    await window.api.projects.update({
      id: projectId.value,
      ...JSON.parse(JSON.stringify(editForm))
    })
    ElMessage.success('保存成功')
    isEditing.value = false
    await loadProject()
  } catch (error) {
    console.error('保存失败:', error)
    ElMessage.error('保存失败')
  } finally {
    saving.value = false
  }
}

// 对话框编辑 - 填充表单数据（由watch触发）
function fillDialogEditForm() {
  if (!project.value) return
  Object.assign(dialogEditForm, {
    name: project.value.name,
    type: project.value.type,
    description: project.value.description,
    client: project.value.client,
    priority: project.value.priority || 'medium',
    start_date: project.value.start_date,
    end_date: project.value.end_date,
    budget: project.value.budget || 0
  })
}

async function handleDialogSave() {
  const valid = await dialogEditFormRef.value.validate().catch(() => false)
  if (!valid) return

  saving.value = true
  try {
    await window.api.projects.update({
      id: projectId.value,
      ...JSON.parse(JSON.stringify(dialogEditForm))
    })
    ElMessage.success('保存成功')
    showEditDialog.value = false
    await loadProject()
  } catch (error) {
    console.error('保存失败:', error)
    ElMessage.error('保存失败')
  } finally {
    saving.value = false
  }
}

// 文档操作
async function handleUploadDocument() {
  try {
    const result = await window.api.dialog.openFile({
      title: '选择文档',
      properties: ['openFile', 'multiSelections']
    })
    if (!result || result.canceled || !result.filePaths || result.filePaths.length === 0) return

    for (const filePath of result.filePaths) {
      await window.api.documents.create({
        project_id: projectId.value,
        file_path: filePath
      })
    }
    ElMessage.success('文档上传成功')
    await loadDocuments()
  } catch (error) {
    console.error('上传文档失败:', error)
    ElMessage.error('上传文档失败')
  }
}

async function handleOpenDocument(row) {
  try {
    if (!row.file_path) {
      ElMessage.warning('文件路径不存在')
      return
    }
    await window.api.dialog.openPath({ filePath: row.file_path })
  } catch (error) {
    console.error('打开文档失败:', error)
    ElMessage.error('打开文档失败，文件可能已被移动或删除')
  }
}

function formatFileSize(size) {
  if (!size || size === 0) return '-'
  if (size < 1024) return size + ' B'
  if (size < 1024 * 1024) return (size / 1024).toFixed(1) + ' KB'
  if (size < 1024 * 1024 * 1024) return (size / (1024 * 1024)).toFixed(1) + ' MB'
  return (size / (1024 * 1024 * 1024)).toFixed(1) + ' GB'
}

function formatFileType(fileType, fileName) {
  if (fileType) return fileType
  if (!fileName) return '未知'
  const ext = fileName.split('.').pop()?.toUpperCase() || '未知'
  return ext
}

async function handleDeleteDocument(row) {
  try {
    await window.api.documents.delete({ id: row.id })
    ElMessage.success('文档已删除')
    await loadDocuments()
  } catch (error) {
    console.error('删除文档失败:', error)
    ElMessage.error('删除文档失败')
  }
}

// 干系人操作
function handleEditStakeholder(row) {
  editingStakeholderId.value = row.id
  stakeholderForm.name = row.name || ''
  stakeholderForm.role = row.role || 'other'
  stakeholderForm.organization = row.organization || ''
  stakeholderForm.email = row.email || ''
  stakeholderForm.influence = row.influence || 'medium'
  stakeholderForm.interest = row.interest || 'medium'
  showStakeholderDialog.value = true
}

async function handleSaveStakeholder() {
  const valid = await stakeholderFormRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    const formData = JSON.parse(JSON.stringify(stakeholderForm))
    if (editingStakeholderId.value) {
      // 编辑模式
      await window.api.stakeholders.update({
        id: editingStakeholderId.value,
        ...formData
      })
      ElMessage.success('干系人更新成功')
    } else {
      // 新增模式
      await window.api.stakeholders.create({
        project_id: projectId.value,
        ...formData
      })
      ElMessage.success('干系人添加成功')
    }
    showStakeholderDialog.value = false
    stakeholderFormRef.value.resetFields()
    editingStakeholderId.value = null
    await loadStakeholders()
  } catch (error) {
    console.error('保存干系人失败:', error)
    ElMessage.error(editingStakeholderId.value ? '更新干系人失败' : '添加干系人失败')
  } finally {
    submitting.value = false
  }
}

async function handleDeleteStakeholder(row) {
  try {
    await window.api.stakeholders.delete({ id: row.id })
    ElMessage.success('干系人已删除')
    await loadStakeholders()
  } catch (error) {
    console.error('删除干系人失败:', error)
    ElMessage.error('删除干系人失败')
  }
}

// 风险操作
async function handleCreateRisk() {
  const valid = await riskFormRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    await window.api.risks.create({
      project_id: projectId.value,
      ...JSON.parse(JSON.stringify(riskForm))
    })
    ElMessage.success('风险添加成功')
    showRiskDialog.value = false
    riskFormRef.value.resetFields()
    await loadRisks()
  } catch (error) {
    console.error('添加风险失败:', error)
    ElMessage.error('添加风险失败')
  } finally {
    submitting.value = false
  }
}

async function handleDeleteRisk(row) {
  try {
    await window.api.risks.delete({ id: row.id })
    ElMessage.success('风险已删除')
    await loadRisks()
  } catch (error) {
    console.error('删除风险失败:', error)
    ElMessage.error('删除风险失败')
  }
}

// 待办操作
async function handleCreateTodo() {
  const valid = await todoFormRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    await window.api.todos.create({
      project_id: projectId.value,
      ...JSON.parse(JSON.stringify(todoForm))
    })
    ElMessage.success('待办添加成功')
    showTodoDialog.value = false
    todoFormRef.value.resetFields()
    await loadTodos()
  } catch (error) {
    console.error('添加待办失败:', error)
    ElMessage.error('添加待办失败')
  } finally {
    submitting.value = false
  }
}

async function handleDeleteTodo(row) {
  try {
    await window.api.todos.delete({ id: row.id })
    ElMessage.success('待办已删除')
    await loadTodos()
  } catch (error) {
    console.error('删除待办失败:', error)
    ElMessage.error('删除待办失败')
  }
}

async function handleTodoStatusChange(row, checked) {
  try {
    await window.api.todos.updateStatus({
      id: row.id,
      status: checked ? 'completed' : 'pending'
    })
    await loadTodos()
  } catch (error) {
    console.error('更新待办状态失败:', error)
    ElMessage.error('更新待办状态失败')
  }
}

// AI分析
async function handleAiAnalyze() {
  try {
    ElMessage.info('正在进行AI分析，请稍候...')
    const result = await window.api.ai.analyzeProject({
      project_id: projectId.value
    })
    ElMessage.success('AI分析完成')
    await loadAiAnalyses()
    if (result) {
      currentAiAnalysis.value = result
      showAiDetailDialog.value = true
    }
  } catch (error) {
    console.error('AI分析失败:', error)
    ElMessage.error('AI分析失败，请检查AI配置')
  }
}

async function handleAiSuggestSubtasks() {
  try {
    ElMessage.info('AI正在建议子任务，请稍候...')
    await window.api.ai.suggestSubtasks({ project_id: projectId.value })
    ElMessage.success('子任务建议完成')
    await loadAiAnalyses()
  } catch (error) {
    console.error('AI建议子任务失败:', error)
    ElMessage.error('AI建议子任务失败')
  }
}

async function handleAiIdentifyRisks() {
  try {
    ElMessage.info('AI正在识别风险，请稍候...')
    await window.api.ai.identifyRisks({ project_id: projectId.value })
    ElMessage.success('风险识别完成')
    await loadAiAnalyses()
    await loadRisks()
  } catch (error) {
    console.error('AI识别风险失败:', error)
    ElMessage.error('AI识别风险失败')
  }
}

async function handleAiEstimateTime() {
  try {
    ElMessage.info('AI正在估算时间，请稍候...')
    await window.api.ai.estimateTime({ project_id: projectId.value })
    ElMessage.success('时间估算完成')
    await loadAiAnalyses()
  } catch (error) {
    console.error('AI估算时间失败:', error)
    ElMessage.error('AI估算时间失败')
  }
}

function viewAiAnalysis(row) {
  currentAiAnalysis.value = row
  showAiDetailDialog.value = true
}

// 监听编辑对话框打开，填充表单
watch(showEditDialog, (val) => {
  if (val) {
    fillDialogEditForm()
  }
})

// 监听tab切换，按需加载数据
watch(activeTab, (tab) => {
  if (tab === 'documents' && documents.value.length === 0) loadDocuments()
  if (tab === 'stakeholders' && stakeholders.value.length === 0) loadStakeholders()
  if (tab === 'risks' && risks.value.length === 0) loadRisks()
  if (tab === 'todos' && todos.value.length === 0) loadTodos()
  if (tab === 'ai' && aiAnalyses.value.length === 0) loadAiAnalyses()
})

// 监听内联编辑
watch(isEditing, (val) => {
  if (val) startInlineEdit()
})

onMounted(async () => {
  await loadProject()
})
</script>

<style scoped>
.project-detail-view {
  padding: 0;
}

/* 项目头部 */
.project-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 24px;
  background: #fff;
  border-radius: 8px;
  margin-bottom: 20px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.header-left {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.header-info {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.project-title {
  font-size: 22px;
  font-weight: 700;
  color: #303133;
  margin: 0;
  line-height: 1.3;
}

.header-tags {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-dropdown-btn {
  padding: 0;
  border: none;
  background: transparent;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 标签页 */
.detail-tabs {
  background: #fff;
  border-radius: 8px;
  padding: 0 20px 20px;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
}

.detail-tabs :deep(.el-tabs__header) {
  margin-bottom: 16px;
}

.tab-card {
  border: 1px solid #ebeef5;
}

.tab-card :deep(.el-card__header) {
  padding: 12px 20px;
}

.tab-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 600;
  color: #303133;
}

.edit-actions {
  display: flex;
  gap: 8px;
}

/* AI分析 */
.ai-section {
  display: flex;
  flex-direction: column;
}

.ai-actions {
  display: flex;
  gap: 12px;
  margin-bottom: 16px;
}

.ai-detail-content {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.ai-result-text {
  font-size: 14px;
  line-height: 1.8;
  color: #303133;
  padding: 16px;
  background: #f5f7fa;
  border-radius: 6px;
  white-space: pre-wrap;
}

/* 待办完成样式 */
.todo-completed {
  text-decoration: line-through;
  color: #C0C4CC;
}
</style>
