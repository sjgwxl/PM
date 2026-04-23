import { defineStore } from 'pinia'
import { ref } from 'vue'

export const useProjectStore = defineStore('project', () => {
  // 状态
  const projects = ref([])
  const currentProject = ref(null)
  const loading = ref(false)

  // 方法：获取项目列表
  async function fetchProjects() {
    loading.value = true
    try {
      const { ipcRenderer } = window.require('electron')
      const result = await ipcRenderer.invoke('db-query', 'SELECT * FROM projects ORDER BY created_at DESC')
      projects.value = result || []
    } catch (error) {
      console.error('获取项目列表失败:', error)
      projects.value = []
    } finally {
      loading.value = false
    }
  }

  // 方法：根据ID获取项目详情
  async function fetchProjectById(id) {
    loading.value = true
    try {
      const { ipcRenderer } = window.require('electron')
      const result = await ipcRenderer.invoke('db-query', 'SELECT * FROM projects WHERE id = ?', [id])
      currentProject.value = result && result.length > 0 ? result[0] : null
      return currentProject.value
    } catch (error) {
      console.error('获取项目详情失败:', error)
      currentProject.value = null
      return null
    } finally {
      loading.value = false
    }
  }

  // 方法：创建项目
  async function createProject(projectData) {
    try {
      const { ipcRenderer } = window.require('electron')
      const result = await ipcRenderer.invoke('db-run', 'INSERT INTO projects (name, description, status, start_date, end_date, created_at) VALUES (?, ?, ?, ?, ?, datetime("now"))', [
        projectData.name,
        projectData.description || '',
        projectData.status || 'planning',
        projectData.start_date || '',
        projectData.end_date || ''
      ])
      await fetchProjects()
      return result
    } catch (error) {
      console.error('创建项目失败:', error)
      throw error
    }
  }

  // 方法：更新项目
  async function updateProject(id, projectData) {
    try {
      const { ipcRenderer } = window.require('electron')
      await ipcRenderer.invoke('db-run',
        'UPDATE projects SET name = ?, description = ?, status = ?, start_date = ?, end_date = ?, updated_at = datetime("now") WHERE id = ?',
        [
          projectData.name,
          projectData.description || '',
          projectData.status,
          projectData.start_date || '',
          projectData.end_date || '',
          id
        ]
      )
      await fetchProjects()
      if (currentProject.value && currentProject.value.id === id) {
        await fetchProjectById(id)
      }
    } catch (error) {
      console.error('更新项目失败:', error)
      throw error
    }
  }

  // 方法：删除项目
  async function deleteProject(id) {
    try {
      const { ipcRenderer } = window.require('electron')
      await ipcRenderer.invoke('db-run', 'DELETE FROM projects WHERE id = ?', [id])
      await fetchProjects()
      if (currentProject.value && currentProject.value.id === id) {
        currentProject.value = null
      }
    } catch (error) {
      console.error('删除项目失败:', error)
      throw error
    }
  }

  return {
    projects,
    currentProject,
    loading,
    fetchProjects,
    fetchProjectById,
    createProject,
    updateProject,
    deleteProject
  }
})
