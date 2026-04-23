<template>
  <div class="all-documents-view">
    <div class="page-header">
      <h2>全部文档</h2>
      <div class="header-actions">
        <el-input
          v-model="searchQuery"
          placeholder="搜索文档名称..."
          :prefix-icon="Search"
          clearable
          style="width: 240px; margin-right: 12px;"
        />
      </div>
    </div>

    <el-table :data="filteredDocuments" v-loading="loading" stripe style="width: 100%">
      <el-table-column prop="title" label="文档名称" min-width="200" show-overflow-tooltip />
      <el-table-column prop="category" label="类别" width="120">
        <template #default="{ row }">
          <el-tag size="small">{{ categoryMap[row.category] || row.category || '其他' }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="file_name" label="文件名" min-width="180" show-overflow-tooltip />
      <el-table-column prop="file_type" label="文件类型" width="100" />
      <el-table-column prop="file_size" label="文件大小" width="100">
        <template #default="{ row }">
          {{ row.file_size ? formatFileSize(row.file_size) : '-' }}
        </template>
      </el-table-column>
      <el-table-column prop="version" label="版本" width="70" />
      <el-table-column prop="created_at" label="上传时间" width="170">
        <template #default="{ row }">
          {{ row.created_at?.substring(0, 16).replace('T', ' ') || '-' }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120" fixed="right">
        <template #default="{ row }">
          <el-button type="primary" link size="small" @click="handleOpen(row)">打开</el-button>
          <el-button type="danger" link size="small" @click="handleDelete(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div v-if="!loading && filteredDocuments.length === 0" class="empty-state">
      <el-empty description="暂无文档" />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'

const loading = ref(false)
const documents = ref([])
const searchQuery = ref('')

const categoryMap = {
  requirement: '需求文档',
  design: '设计文档',
  meeting: '会议纪要',
  report: '报告',
  contract: '合同',
  other: '其他'
}

const filteredDocuments = computed(() => {
  if (!searchQuery.value) return documents.value
  const q = searchQuery.value.toLowerCase()
  return documents.value.filter(doc =>
    (doc.title || '').toLowerCase().includes(q) ||
    (doc.file_name || '').toLowerCase().includes(q)
  )
})

function formatFileSize(bytes) {
  if (!bytes) return '-'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = Number(bytes)
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex++
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`
}

async function loadDocuments() {
  loading.value = true
  try {
    const result = await window.api.documents.list({})
    documents.value = result?.list || []
  } catch (error) {
    console.error('获取文档列表失败:', error)
    documents.value = []
  } finally {
    loading.value = false
  }
}

async function handleOpen(row) {
  if (!row.file_path) {
    ElMessage.warning('文件路径不存在')
    return
  }
  try {
    await window.api.dialog.openPath({ file_path: row.file_path })
  } catch (e) {
    ElMessage.error('无法打开文件: ' + (e.message || '未知错误'))
  }
}

async function handleDelete(row) {
  try {
    await ElMessageBox.confirm('确定要删除该文档记录吗？', '提示', {
      confirmButtonText: '确定',
      cancelButtonText: '取消',
      type: 'warning'
    })
    await window.api.documents.delete({ id: row.id })
    ElMessage.success('删除成功')
    await loadDocuments()
  } catch (e) {
    if (e !== 'cancel') {
      console.error('删除文档失败:', e)
      ElMessage.error('删除失败')
    }
  }
}

onMounted(() => {
  loadDocuments()
})
</script>

<style scoped>
.all-documents-view {
  padding: 0;
}
.page-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
}
.page-header h2 {
  font-size: 18px;
  font-weight: 600;
  color: #303133;
}
.header-actions {
  display: flex;
  align-items: center;
}
.empty-state {
  margin-top: 60px;
}
</style>
