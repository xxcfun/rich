<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ChevronDown } from '@lucide/vue'
import { useData } from '../stores/data'
import { structure } from '../engine/stats'
import Balls from '../components/Balls.vue'
import { disputedDates, type Draw } from '../domain'
const s = useData(),
  route = useRoute(),
  router = useRouter()
const mode = ref('期号'),
  q = ref(''),
  end = ref(''),
  limit = ref(25),
  open = ref('')
watch(
  () => route.query.issue,
  (v) => {
    if (route.path !== '/history') return
    q.value = String(v ?? '')
    end.value = ''
    mode.value = '期号'
    open.value = q.value
  },
  { immediate: true },
)
const bad = computed(() => mode.value === '日期' && !!s.dateErrors.length)
const results = computed(() =>
  s.rows
    .map((d, i) => ({ d, i }))
    .filter(({ d }) => {
      const val = mode.value === '日期' ? d.date : d.issue
      return (
        !bad.value &&
        (!end.value && mode.value === '期号'
          ? val.includes(q.value)
          : val >= q.value && (!end.value || val <= end.value))
      )
    })
    .reverse(),
)
watch([q, end], () => (limit.value = 25))
function metrics(d: Draw, i: number) {
  const m = structure(d, s.rows[i - 1])
  return {
    和值: m.sum,
    跨度: m.span,
    奇偶比: m.odd + ':' + m.even,
    大小比: m.big + ':' + m.small,
    三区比: m.zones.join(':'),
    'AC 值': m.ac,
    重号: m.repeat ?? '—',
    邻号: m.neighbor ?? '—',
    连号段: m.runs,
    同尾组: m.tails,
    '012 路': m.mod.join(':'),
    '质 / 合 / 1': [m.prime, m.composite, m.one].join(':'),
  }
}
function reset() {
  q.value = end.value = open.value = ''
  if (route.query.issue) void router.replace('/history')
}
</script>
<template>
  <section class="card">
    <div class="row">
      <h2>开奖记录 · {{ results.length }} 期</h2>
      <div class="seg">
        <button
          v-for="v in ['期号', '日期']"
          :key="v"
          :aria-pressed="mode === v"
          @click="
            () => {
              reset()
              mode = v
            }
          "
        >
          {{ v }}
        </button>
      </div>
    </div>
    <div class="filters">
      <input
        :type="mode === '日期' ? 'date' : 'search'"
        v-model.trim="q"
        aria-label="查询起始"
        placeholder="搜索期号 / 起始期号"
      /><span>至</span
      ><input
        :type="mode === '日期' ? 'date' : 'search'"
        aria-label="查询截止"
        v-model.trim="end"
        placeholder="截止期号（选填）"
      /><button @click="reset">重置</button>
    </div>
    <p v-if="bad">{{ s.dateErrors[0] }}，请按期号查询。</p>
    <p v-else-if="!results.length">没有符合条件的记录，请调整查询范围。</p>
    <article v-for="{ d, i } in results.slice(0, limit)" :key="d.issue">
      <button
        class="record"
        :aria-expanded="open === d.issue"
        @click="open = open === d.issue ? '' : d.issue"
      >
        <strong>第 {{ d.issue }} 期</strong
        ><small
          >{{ d.date
          }}{{ s.current?.kind === 'archive' && disputedDates.includes(d.issue) ? ' *' : '' }}</small
        ><Balls :draw="d" /><ChevronDown />
      </button>
      <div v-if="open === d.issue" class="expanded">
        <p class="warning" v-if="s.current?.kind === 'archive' && disputedDates.includes(d.issue)">
          两个公开档案的开奖日期不一致，球号相同。请按期号核对。
        </p>
        <div class="metrics">
          <div v-for="(val, k) in metrics(d, i)" :key="k">
            <small>{{ k }}</small><strong>{{ val }}</strong>
          </div>
        </div>
        <button
          class="link"
          @click="
            () => {
              s.filter = { cutoff: d.issue, from: '', count: s.filter.count || 100 }
              router.push('/home')
            }
          "
        >
          设为截止期并查看概览 →
        </button>
      </div>
    </article>
    <button v-if="limit < results.length" @click="limit += 25">加载更多</button>
  </section>
</template>
