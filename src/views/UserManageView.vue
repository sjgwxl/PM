<template>
  <div class="user-manage-view">
    <!-- 顶部工具栏 -->
    <div class="toolbar">
      <div class="toolbar-left">
        <el-input
          v-model="searchKeyword"
          placeholder="搜索用户名或显示名称..."
          clearable
          style="width: 260px"
          :prefix-icon="Search"
          @input="handleSearch"
          @clear="handleSearch"
        />
        <el-select
          v-model="filterRole"
          placeholder="角色筛选"
          clearable
          style="width: 140px"
          @change="handleSearch"
        >
          <el-option label="全部角色" value="" />
          <el-option label="管理员" value="admin" />
          <el-option label="项目经理" value="pm" />
          <el-option label="团队成员" value="member" />
          <el-option label="观察者" value="viewer" />
        </el-select>
      </div>
      <div class="toolbar-right">
        <el-button type="primary" :icon="Plus" @click="openCreateDialog">
          新建用户
        </el-button>
      </div>
    </div>

    <!-- 用户列表 -->
    <el-table
      :data="filteredUsers"
      v-loading="loading"
      stripe
      style="width: 100%"
      class="user-table"
    >
      <el-table-column prop="username" label="用户名" width="130" />
      <el-table-column prop="display_name" label="显示名称" width="130">
        <template #default="{ row }">
          {{ row.display_name || row.username }}
        </template>
      </el-table-column>
      <el-table-column prop="role" label="角色" width="120">
        <template #default="{ row }">
          <el-tag :type="getRoleTagType(row.role)" effect="light">
            {{ getRoleLabel(row.role) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="department" label="部门" width="130">
        <template #default="{ row }">
          {{ row.department || '-' }}
        </template>
      </el-table-column>
      <el-table-column prop="email" label="邮箱" min-width="180" show-overflow-tooltip>
        <template #default="{ row }">
          {{ row.email || '-' }}
        </template>
      </el-table-column>
      <el-table-column prop="status" label="状态" width="100">
        <template #default="{ row }">
          <el-switch
            :model-value="row.status !== 'disabled'"
            @change="(val) => handleToggleStatus(row, val)"
            :disabled="isCurrentUser(row)"
          />
        </template>
      </el-table-column>
      <el-table-column prop="last_login" label="最后登录时间" width="180">
        <template #default="{ row }">
          {{ formatDateTime(row.last_login) }}
        </template>
      </el-table-column>
      <el-table-column label="操作" width="200" fixed="right">
        <template #default="{ row }">
          <el-button type="primary" link size="small" @click="openEditDialog(row)">
            编辑
          </el-button>
          <el-popconfirm
            title="确定要删除此用户吗？此操作不可恢复。"
            confirm-button-text="确定"
            cancel-button-text="取消"
            @confirm="handleDeleteUser(row)"
          >
            <template #reference>
              <el-button
                type="danger"
                link
                size="small"
                :disabled="isCurrentUser(row)"
              >
                删除
              </el-button>
            </template>
          </el-popconfirm>
        </template>
      </el-table-column>
    </el-table>

    <!-- 新建/编辑用户对话框 -->
    <el-dialog
      v-model="showDialog"
      :title="isEditing ? '编辑用户' : '新建用户'"
      width="520px"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form
        ref="userFormRef"
        :model="userForm"
        :rules="userFormRules"
        label-width="90px"
        label-position="right"
      >
        <el-form-item label="用户名" prop="username">
          <el-input
            v-model="userForm.username"
            placeholder="请输入用户名"
            :disabled="isEditing"
          />
        </el-form-item>
        <el-form-item label="显示名称" prop="display_name">
          <el-input
            v-model="userForm.display_name"
            placeholder="请输入显示名称"
          />
        </el-form-item>
        <el-form-item label="密码" :prop="isEditing ? '' : 'password'">
          <el-input
            v-model="userForm.password"
            type="password"
            :placeholder="isEditing ? '留空则不修改密码' : '请输入密码'"
            show-password
          />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="userForm.role" placeholder="请选择角色" style="width: 100%">
            <el-option label="管理员" value="admin" />
            <el-option label="项目经理" value="pm" />
            <el-option label="团队成员" value="member" />
            <el-option label="观察者" value="viewer" />
          </el-select>
        </el-form-item>
        <el-form-item label="部门" prop="department">
          <el-input
            v-model="userForm.department"
            placeholder="请输入部门"
          />
        </el-form-item>
        <el-form-item label="邮箱" prop="email">
          <el-input
            v-model="userForm.email"
            placeholder="请输入邮箱"
          />
        </el-form-item>
        <el-form-item label="电话" prop="phone">
          <el-input
            v-model="userForm.phone"
            placeholder="请输入电话"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="showDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">
          {{ isEditing ? '保存修改' : '创建用户' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useAuthStore } from '@/stores/auth'
import { ElMessage } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'

const authStore = useAuthStore()

// 列表数据
const users = ref([])
const loading = ref(false)

// 搜索和筛选
const searchKeyword = ref('')
const filterRole = ref('')

// 对话框
const showDialog = ref(false)
const isEditing = ref(false)
const editingUserId = ref(null)
const submitting = ref(false)
const userFormRef = ref(null)

const userForm = reactive({
  username: '',
  display_name: '',
  password: '',
  role: '',
  department: '',
  email: '',
  phone: ''
})

// 角色配置映射
const roleConfig = {
  admin: { label: '管理员', tagType: 'danger' },
  pm: { label: '项目经理', tagType: 'primary' },
  member: { label: '团队成员', tagType: 'success' },
  viewer: { label: '观察者', tagType: 'info' }
}

function getRoleLabel(role) {
  return roleConfig[role]?.label || role || '未知'
}

function getRoleTagType(role) {
  return roleConfig[role]?.tagType || 'info'
}

// 表单验证规则
const userFormRules = computed(() => {
  const rules = {
    username: [
      { required: true, message: '请输入用户名', trigger: 'blur' }
    ],
    display_name: [
      { required: true, message: '请输入显示名称', trigger: 'blur' }
    ],
    role: [
      { required: true, message: '请选择角色', trigger: 'change' }
    ],
    email: [
      { type: 'email', message: '请输入正确的邮箱地址', trigger: 'blur' }
    ]
  }

  if (!isEditing.value) {
    rules.password = [
      { required: true, message: '请输入密码', trigger: 'blur' },
      { min: 6, message: '密码长度不能少于6位', trigger: 'blur' }
    ]
  }

  return rules
})

// 判断是否为当前登录用户
function isCurrentUser(user) {
  const currentUser = authStore.user
  return currentUser && currentUser.id === user.id
}

// 筛选后的用户列表
const filteredUsers = computed(() => {
  let list = [...users.value]

  if (filterRole.value) {
    list = list.filter(u => u.role === filterRole.value)
  }

  if (searchKeyword.value.trim()) {
    const keyword = searchKeyword.value.trim().toLowerCase()
    list = list.filter(u => {
      const username = (u.username || '').toLowerCase()
      const displayName = (u.display_name || '').toLowerCase()
      return username.includes(keyword) || displayName.includes(keyword)
    })
  }

  return list
})

function handleSearch() {
  // computed 会自动响应
}

// 打开新建对话框
function openCreateDialog() {
  isEditing.value = false
  editingUserId.value = null
  Object.assign(userForm, {
    username: '',
    display_name: '',
    password: '',
    role: '',
    department: '',
    email: '',
    phone: ''
  })
  showDialog.value = true
}

// 打开编辑对话框
function openEditDialog(row) {
  isEditing.value = true
  editingUserId.value = row.id
  Object.assign(userForm, {
    username: row.username || '',
    display_name: row.display_name || '',
    password: '',
    role: row.role || '',
    department: row.department || '',
    email: row.email || '',
    phone: row.phone || ''
  })
  showDialog.value = true
}

// 提交表单
async function handleSubmit() {
  const valid = await userFormRef.value.validate().catch(() => false)
  if (!valid) return

  submitting.value = true
  try {
    if (isEditing.value) {
      // 编辑用户
      const updateData = {
        id: editingUserId.value,
        display_name: userForm.display_name,
        role: userForm.role,
        department: userForm.department,
        email: userForm.email,
        phone: userForm.phone
      }
      // 仅在密码非空时才传递
      if (userForm.password) {
        updateData.password = userForm.password
      }
      await window.api.auth.updateUser(updateData)
      ElMessage.success('用户信息更新成功')
    } else {
      // 新建用户
      await window.api.auth.register({
        username: userForm.username,
        password: userForm.password,
        display_name: userForm.display_name,
        role: userForm.role,
        department: userForm.department,
        email: userForm.email,
        phone: userForm.phone
      })
      ElMessage.success('用户创建成功')
    }
    showDialog.value = false
    await loadUsers()
  } catch (error) {
    console.error(isEditing.value ? '更新用户失败:' : '创建用户失败:', error)
    ElMessage.error(error.message || (isEditing.value ? '更新用户失败' : '创建用户失败'))
  } finally {
    submitting.value = false
  }
}

// 切换用户状态
async function handleToggleStatus(row, enabled) {
  try {
    await window.api.auth.updateUser({
      id: row.id,
      status: enabled ? 'active' : 'disabled'
    })
    ElMessage.success(enabled ? '用户已启用' : '用户已禁用')
    await loadUsers()
  } catch (error) {
    console.error('切换用户状态失败:', error)
    ElMessage.error(error.message || '切换用户状态失败')
  }
}

// 删除用户
async function handleDeleteUser(row) {
  try {
    await window.api.auth.deleteUser({ id: row.id })
    ElMessage.success('用户删除成功')
    await loadUsers()
  } catch (error) {
    console.error('删除用户失败:', error)
    ElMessage.error(error.message || '删除用户失败')
  }
}

// 加载用户列表
async function loadUsers() {
  loading.value = true
  try {
    const result = await window.api.auth.getUserList({})
    users.value = result?.list || []
  } catch (error) {
    console.error('获取用户列表失败:', error)
    ElMessage.error('获取用户列表失败')
    users.value = []
  } finally {
    loading.value = false
  }
}

// 格式化时间
function formatDateTime(dateStr) {
  if (!dateStr) return '-'
  const date = new Date(dateStr)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}-${month}-${day} ${hours}:${minutes}`
}

onMounted(() => {
  loadUsers()
})
</script>

<style scoped>
.user-manage-view {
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

.user-table {
  border-radius: 8px;
}
</style>
