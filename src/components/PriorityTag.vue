<template>
  <el-tag :type="tagType" :effect="effect" :size="size">
    {{ displayText }}
  </el-tag>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  priority: {
    type: String,
    required: true,
    validator: (val) => ['low', 'medium', 'high', 'urgent'].includes(val)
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

const priorityMap = {
  low: { text: '低', type: 'success' },
  medium: { text: '中', type: 'warning' },
  high: { text: '高', type: 'danger' },
  urgent: { text: '紧急', type: 'danger' }
}

const tagType = computed(() => {
  const config = priorityMap[props.priority]
  return config ? config.type : 'info'
})

const displayText = computed(() => {
  const config = priorityMap[props.priority]
  return config ? config.text : props.priority
})
</script>
