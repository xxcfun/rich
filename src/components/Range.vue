<script setup lang="ts">
import { ref } from 'vue'
import { useData } from '../stores/data'
import Modal from './Modal.vue'
const emit = defineEmits<{ close: [] }>()
const s = useData(),
  count = ref(s.filter.count),
  from = ref(s.filter.from),
  end = ref(s.filter.cutoff || s.rows.at(-1)?.issue || '')
const mode = ref(from.value ? '期号区间' : '最近期数'),
  error = ref('')
const date1 = ref(s.visible[0]?.date),
  date2 = ref(s.latest?.date ?? '')
function submit() {
  let cutoff = end.value,
    start = ''
  if (mode.value === '日期区间') {
    const matches = s.rows.filter((d) => d.date >= date1.value && d.date <= date2.value)
    if (!matches.length) {
      error.value = '该日期范围内没有记录'
      return
    }
    start = matches[0].issue
    cutoff = matches.at(-1)!.issue
  } else {
    if (mode.value === '期号区间') start = from.value
    if (
      !s.rows.some((d) => d.issue === cutoff) ||
      (mode.value === '期号区间' && (!s.rows.some((d) => d.issue === start) || start > cutoff))
    ) {
      error.value = '请选择存在的期号，起始期不能晚于截止期'
      return
    }
    if (!start && (!Number.isInteger(count.value) || count.value < 0)) {
      error.value = '请输入非负整数'
      return
    }
  }
  s.filter = {
    count: start ? 0 : count.value,
    from: start,
    cutoff: cutoff === s.rows.at(-1)?.issue ? '' : cutoff,
  }
  emit('close')
}
</script>
<template>
  <Modal title="统计区间" @close="emit('close')"
    ><form @submit.prevent="submit">
      <label
        >区间方式<select v-model="mode">
          <option>最近期数</option>
          <option>期号区间</option>
          <option :disabled="!!s.dateErrors.length">日期区间</option>
        </select></label
      >
      <template v-if="mode === '日期区间'"
        ><label>起始日期<input v-model="date1" required type="date" /></label
        ><label>截止日期<input v-model="date2" required type="date" /></label
      ></template>
      <template v-else>
        <label v-if="mode === '期号区间'"
          >起始期号<input
            v-model.trim="from"
            required
            inputmode="numeric"
            :placeholder="s.rows[0]?.issue"
        /></label>
        <template v-else
          ><div class="flex presets">
            <button
              v-for="k in [10, 30, 50, 100, 300, 500, 0]"
              :key="k"
              type="button"
              :class="{ active: k === count }"
              @click="count = k"
            >
              {{ k ? k + '期' : '全部' }}
            </button>
          </div>
          <label
            >自定义期数（0 表示全部）<input
              v-model.number="count"
              type="number"
              min="0"
              required /></label
        ></template>
        <label>截止期号<input v-model.trim="end" required inputmode="numeric" /></label
      ></template>
      <p>可用范围 {{ s.rows[0]?.issue }} – {{ s.rows.at(-1)?.issue }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="row">
        <button
          type="button"
          @click="
            () => {
              s.filter = { count: 100, from: '', cutoff: '' }
              emit('close')
            }
          "
        >
          恢复默认</button
        ><button class="primary">应用区间</button>
      </div>
    </form></Modal
  >
</template>
