import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useTaskStore = defineStore('task', () => {
  // 状态
  const tasks = ref([])
  const kanbanData = ref({
    todo: [],
    in_progress: [],
    done: []
  })
  const currentTask = ref(null)
  const loading = ref(false)

  // 方法：获取任务列表
  async function fetchTasks(projectId) {
    loading.value = true
    try {
      const { ipcRenderer } = window.require('electron')
      const result = await ipcRenderer.invoke('db-query',
        'SELECT * FROM tasks WHERE project_id = ? ORDER BY priority DESC, created_at DESC',
        [projectId]
      )
      tasks.value = result || []
      return tasks.value
    } catch (error) {
      console.error('获取任务列表失败:', error)
      tasks.value = []
      return []
    } finally {
      loading.value = false
    }
  }

  // 方法：获取看板数据
  async function fetchKanbanData(projectId) {
    loading.value = true
    try {
      const { ipcRenderer } = window.require('electron')
      const result = await ipcRenderer.invoke('db-query',
        'SELECT * FROM tasks WHERE project_id = ? ORDER BY priority DESC, created_at DESC',
        [projectId]
      )
      const allTasks = result || []
      kanbanData.value = {
        todo: allTasks.filter(t => t.status === 'todo'),
        in_progress: allTasks.filter(t => t.status === 'in_progress'),
        done: allTasks.filter(t => t.status === 'done')
      }
      return kanbanData.value
    } catch (error) {
      console.error('获取看板数据失败:', error)
      kanbanData.value = { todo: [], in_progress: [], done: [] }
      return kanbanData.value
    } finally {
      loading.value = false
    }
  }

  // 方法：创建任务
  async function createTask(taskData) {
    try {
      const { ipcRenderer } = window.require('electron')
      const result = await ipcRenderer.invoke('db-run',
        'INSERT INTO tasks (project_id, title, description, status, priority, assignee, start_date, due_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime("now"))',
        [
          taskData.project_id,
          taskData.title,
          taskData.description || '',
          taskData.status || 'todo',
          taskData.priority || 'medium',
          taskData.assignee || '',
          taskData.start_date || '',
          taskData.due_date || ''
        ]
      )
      if (taskData.project_id) {
        await fetchTasks(taskData.project_id)
      }
      return result
    } catch (error) {
      console.error('创建任务失败:', error)
      throw error
    }
  }

  // 方法：更新任务
  async function updateTask(id, taskData) {
    try {
      const { ipcRenderer } = window.require('electron')
      await ipcRenderer.invoke('db-run',
        'UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, assignee = ?, start_date = ?, due_date = ?, updated_at = datetime("now") WHERE id = ?',
        [
          taskData.title,
          taskData.description || '',
          taskData.status,
          taskData.priority,
          taskData.assignee || '',
          taskData.start_date || '',
          taskData.due_date || '',
          id
        ]
      )
      if (taskData.project_id) {
        await fetchTasks(taskData.project_id)
      }
      if (currentTask.value && currentTask.value.id === id) {
        currentTask.value = { ...currentTask.value, ...taskData }
      }
    } catch (error) {
      console.error('更新任务失败:', error)
      throw error
    }
  }

  // 方法：删除任务
  async function deleteTask(id, projectId) {
    try {
      const { ipcRenderer } = window.require('electron')
      await ipcRenderer.invoke('db-run', 'DELETE FROM tasks WHERE id = ?', [id])
      if (projectId) {
        await fetchTasks(projectId)
      }
      if (currentTask.value && currentTask.value.id === id) {
        currentTask.value = null
      }
    } catch (error) {
      console.error('删除任务失败:', error)
      throw error
    }
  }

  // 方法：更新任务状态（用于看板拖拽）
  async function updateTaskStatus(id, status, projectId) {
    try {
      const { ipcRenderer } = window.require('electron')
      await ipcRenderer.invoke('db-run',
        'UPDATE tasks SET status = ?, updated_at = datetime("now") WHERE id = ?',
        [status, id]
      )
      if (projectId) {
        await fetchKanbanData(projectId)
      }
    } catch (error) {
      console.error('更新任务状态失败:', error)
      throw error
    }
  }

  return {
    tasks,
    kanbanData,
    currentTask,
    loading,
    fetchTasks,
    fetchKanbanData,
    createTask,
    updateTask,
    deleteTask,
    updateTaskStatus
  }
})
