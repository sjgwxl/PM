import { createRouter, createWebHashHistory } from 'vue-router'
import Layout from '@/components/Layout.vue'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/LoginView.vue'),
    meta: { public: true }
  },
  {
    path: '/',
    component: Layout,
    redirect: '/dashboard',
    children: [
      {
        path: 'dashboard',
        name: 'Dashboard',
        component: () => import('@/views/DashboardView.vue'),
        meta: { requiresAuth: true, title: '仪表盘' }
      },
      {
        path: 'projects',
        name: 'ProjectList',
        component: () => import('@/views/ProjectListView.vue'),
        meta: { requiresAuth: true, title: '项目列表' }
      },
      {
        path: 'projects/:id',
        name: 'ProjectDetail',
        component: () => import('@/views/ProjectDetailView.vue'),
        meta: { requiresAuth: true, title: '项目详情' }
      },
      {
        path: 'projects/:id/tasks',
        name: 'TaskKanban',
        component: () => import('@/views/TaskKanbanView.vue'),
        meta: { requiresAuth: true, title: '任务看板' }
      },
      {
        path: 'projects/:id/gantt',
        name: 'Gantt',
        component: () => import('@/views/GanttView.vue'),
        meta: { requiresAuth: true, title: '甘特图' }
      },
      {
        path: 'projects/:id/risks',
        name: 'RiskMatrix',
        component: () => import('@/views/RiskMatrixView.vue'),
        meta: { requiresAuth: true, title: '风险矩阵' }
      },
      {
        path: 'tasks',
        name: 'AllTasks',
        component: () => import('@/views/TaskKanbanView.vue'),
        meta: { requiresAuth: true, title: '全部任务' }
      },
      {
        path: 'documents',
        name: 'AllDocuments',
        component: () => import('@/views/AllDocumentsView.vue'),
        meta: { requiresAuth: true, title: '全部文档' }
      },
      {
        path: 'risks',
        name: 'AllRisks',
        component: () => import('@/views/RiskMatrixView.vue'),
        meta: { requiresAuth: true, title: '全部风险' }
      },
      {
        path: 'settings',
        name: 'Settings',
        component: () => import('@/views/SettingsView.vue'),
        meta: { requiresAuth: true, title: '设置' }
      },
      {
        path: 'users',
        name: 'UserManage',
        component: () => import('@/views/UserManageView.vue'),
        meta: { requiresAuth: true, title: '用户管理' }
      }
    ]
  }
]

const router = createRouter({
  history: createWebHashHistory(),
  routes
})

// 路由守卫
router.beforeEach((to, from, next) => {
  const token = localStorage.getItem('auth_token')

  if (to.meta.requiresAuth && !token) {
    next({ name: 'Login' })
  } else if (to.meta.public && token) {
    next({ name: 'Dashboard' })
  } else {
    // 设置页面标题
    if (to.meta.title) {
      document.title = `${to.meta.title} - PM助手`
    }
    next()
  }
})

export default router
