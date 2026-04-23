<template>
  <div class="search-bar">
    <el-popover
      v-model:visible="popoverVisible"
      placement="bottom-start"
      :width="400"
      trigger="focus"
      :persistent="false"
    >
      <template #reference>
        <el-input
          v-model="searchQuery"
          placeholder="搜索项目、任务、文档..."
          :prefix-icon="Search"
          clearable
          size="default"
          class="search-input"
          @keyup.enter="handleSearch"
          @focus="handleFocus"
        />
      </template>
      <div class="search-results">
        <div v-if="loading" class="search-loading">
          <el-icon class="is-loading"><Loading /></el-icon>
          <span>搜索中...</span>
        </div>
        <div v-else-if="results.length > 0">
          <div
            v-for="item in results"
            :key="item.id"
            class="search-result-item"
            @click="handleSelect(item)"
          >
            <el-icon :size="16">
              <component :is="item.icon" />
            </el-icon>
            <div class="result-content">
              <div class="result-title">{{ item.title }}</div>
              <div class="result-desc">{{ item.description }}</div>
            </div>
            <el-tag size="small" type="info">{{ item.typeLabel }}</el-tag>
          </div>
        </div>
        <div v-else-if="searchQuery && hasSearched" class="search-empty">
          <span>未找到相关结果</span>
        </div>
        <div v-else class="search-hint">
          <span>输入关键词开始搜索</span>
        </div>
      </div>
    </el-popover>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { Search, Loading } from '@element-plus/icons-vue'

const router = useRouter()

const searchQuery = ref('')
const popoverVisible = ref(false)
const loading = ref(false)
const hasSearched = ref(false)
const results = ref([])

function handleFocus() {
  // 聚焦时显示popover
}

async function handleSearch() {
  if (!searchQuery.value.trim()) return

  loading.value = true
  hasSearched.value = true

  try {
    // TODO: 通过IPC调用后端搜索接口
    // 目前使用模拟数据
    const mockResults = [
      {
        id: '1',
        title: `搜索结果: ${searchQuery.value}`,
        description: '相关项目或任务描述...',
        icon: 'Folder',
        typeLabel: '项目',
        route: '/projects/1'
      }
    ]
    results.value = mockResults
  } catch (error) {
    console.error('搜索失败:', error)
    results.value = []
  } finally {
    loading.value = false
  }
}

function handleSelect(item) {
  popoverVisible.value = false
  searchQuery.value = ''
  results.value = []
  hasSearched.value = false

  if (item.route) {
    router.push(item.route)
  }
}
</script>

<style scoped>
.search-bar {
  width: 320px;
}

.search-input {
  width: 100%;
}

.search-input :deep(.el-input__wrapper) {
  border-radius: 20px;
  background-color: #f5f7fa;
  box-shadow: none;
}

.search-input :deep(.el-input__wrapper:hover) {
  background-color: #eef0f3;
}

.search-input :deep(.el-input__wrapper.is-focus) {
  background-color: #fff;
  box-shadow: 0 0 0 1px #409EFF inset;
}

.search-results {
  max-height: 360px;
  overflow-y: auto;
}

.search-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 20px;
  color: #909399;
}

.search-empty,
.search-hint {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  color: #909399;
  font-size: 14px;
}

.search-result-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  cursor: pointer;
  border-radius: 6px;
  transition: background-color 0.2s;
}

.search-result-item:hover {
  background-color: #f5f7fa;
}

.result-content {
  flex: 1;
  min-width: 0;
}

.result-title {
  font-size: 14px;
  color: #303133;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.result-desc {
  font-size: 12px;
  color: #909399;
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
