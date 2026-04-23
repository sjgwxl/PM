<template>
  <el-tag :type="tagType" :effect="effect" :size="size">
    {{ displayText }}
  </el-tag>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  status: {
    type: String,
    required: true
  },
  type: {
    type: String,
    default: 'task',
    validator: (val) => ['project', 'task', 'risk', 'milestone', 'todo'].includes(val)
  },
  effect: {
    type: String,
    default: 'light'
  },
  size: {
    type: String,
    default: 'default'
  }
})

// 状态映射表
const statusMap = {
  project: {
    planning: { text: '规划中', type: 'info' },
    executing: { text: '执行中', type: 'primary' },
    monitoring: { text: '监控中', type: 'warning' },
    completed: { text: '已完成', type: 'success' },
    archived: { text: '已归档', type: 'info' },
    in_progress: { text: '进行中', type: 'primary' },
    on_hold: { text: '已暂停', type: 'warning' },
    cancelled: { text: '已取消', type: 'danger' }
  },
  task: {
    todo: { text: '待办', type: 'info' },
    in_progress: { text: '进行中', type: 'primary' },
    in_review: { text: '审核中', type: 'warning' },
    done: { text: '已完成', type: 'success' },
    cancelled: { text: '已取消', type: 'danger' }
  },
  risk: {
    identified: { text: '已识别', type: 'info' },
    analyzing: { text: '分析中', type: 'warning' },
    mitigating: { text: '处理中', type: 'primary' },
    resolved: { text: '已解决', type: 'success' },
    accepted: { text: '已接受', type: '' },
    closed: { text: '已关闭', type: 'info' }
  },
  milestone: {
    planned: { text: '已计划', type: 'info' },
    in_progress: { text: '进行中', type: 'primary' },
    completed: { text: '已完成', type: 'success' },
    delayed: { text: '已延期', type: 'danger' },
    cancelled: { text: '已取消', type: 'warning' }
  },
  todo: {
    pending: { text: '待处理', type: 'info' },
    in_progress: { text: '处理中', type: 'primary' },
    completed: { text: '已完成', type: 'success' },
    cancelled: { text: '已取消', type: 'danger' }
  }
}

const tagType = computed(() => {
  const map = statusMap[props.type] || statusMap.task
  const config = map[props.status]
  return config ? config.type : 'info'
})

const displayText = computed(() => {
  const map = statusMap[props.type] || statusMap.task
  const config = map[props.status]
  return config ? config.text : props.status
})
</script>
