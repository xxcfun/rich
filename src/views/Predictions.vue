<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { forecasts, type Forecast } from '../data/strategies'
import { useData } from '../stores/data'
import { backHits } from '../domain'
import { qualifies } from '../engine/windows'
import Balls from '../components/Balls.vue'
import TicketActions from '../components/TicketActions.vue'
defineProps<{ compact?: boolean }>()
const s = useData()
const list = shallowRef<Forecast[]>([])
const error = ref(false)
watch(
  () => s.saved,
  async (rows, _, cleanup) => {
    let active = true
    cleanup(() => (active = false))
    list.value = []
    error.value = false
    try {
      const items = await forecasts(s.current!, rows)
      if (active) list.value = items
    } catch {
      if (active) error.value = true
    }
  },
  { immediate: true },
)
const filter = ref('全部')
const strategy = ref('')
const size = ref(0)
const scoped = computed(() =>
  list.value.filter(
    (e) =>
      (!strategy.value || strategy.value === e.spec.strategy) &&
      (!size.value || size.value === e.spec.window),
  ),
)
function state(e: Forecast) {
  const d = e.actual
  if (e.verificationWarning) return '待核实'
  if (!d) return '待开奖'
  return e.candidates.some((t) =>
    qualifies(s.game, t.redBalls.filter((n) => d.redBalls.includes(n)).length, backHits(d, t)),
  )
    ? '已命中'
    : '未命中'
}
const verified = computed(() => scoped.value.filter((e) => e.actual && !e.verificationWarning))
const periods = (items: Forecast[]) => new Set(items.map((e) => e.target)).size
const checked = computed(() => periods(verified.value))
const hits = computed(() => periods(verified.value.filter((e) => state(e) === '已命中')))
const shown = computed(() =>
  scoped.value.filter((e) => filter.value === '全部' || filter.value === state(e)),
)
</script>
<template>
  <section class="card stack personal">
    <div class="row">
      <h2>我的预测</h2>
      <RouterLink class="link" :to="compact ? '/predictions' : '/pick'">{{
        compact ? '查看记录与收藏 →' : '去选号 →'
      }}</RouterLink>
    </div>
    <p v-if="error" role="alert">无法读取本机预测记录。</p>
    <template v-else>
      <div v-if="!compact && list.length" class="flex">
        <select aria-label="筛选模型" v-model="strategy">
          <option value="">全部模型</option>
          <option v-for="m in new Set(list.map((e) => e.spec.strategy))" :key="m">{{ m }}</option>
        </select>
        <select aria-label="筛选窗口" v-model="size">
          <option :value="0">全部窗口</option>
          <option v-for="n in new Set(list.map((e) => e.spec.window))" :value="n" :key="n">
            {{ n }} 期
          </option>
        </select>
      </div>
      <div class="metrics">
        <div>
          <small>锁定记录</small><b>{{ scoped.length }}</b>
        </div>
        <div>
          <small>已核对</small><b>{{ checked }} 期</b>
        </div>
        <div>
          <small>已命中</small><b>{{ hits }} 期</b>
        </div>
        <div>
          <small>命中率</small><b>{{ checked ? ((100 * hits) / checked).toFixed(1) + '%' : '—' }}</b>
        </div>
      </div>
      <small v-if="!list.length">在选号页锁定号码，开奖数据入库后自动核对。</small>
      <small v-else
        >最近锁定 · {{ list[0].target }} 期 ·
        {{ state(list[0]) }}　仅统计当前库已核对期，同一期任一注命中计一次。</small
      >
      <template v-if="!compact">
        <small
          >不含模拟回测和收藏。命中条件为{{
            s.game === 'ssq' ? '蓝球命中或至少 4 个红球' : '后区全中或两区合计至少 3 个球'
          }}。绿色描边表示匹配号码。</small
        >
        <div class="flex">
          <button
            v-for="f in ['全部', '待开奖', '已命中', '未命中', '待核实']"
            :key="f"
            :class="{ primary: filter === f }"
            :aria-pressed="filter === f"
            @click="filter = f"
          >
            {{ f }}
          </button>
        </div>
        <p v-if="list.length && !shown.length">没有符合筛选条件的记录。</p>
        <details v-for="e in shown" :key="e.id">
          <summary>
            {{ e.target }} 期 · {{ e.spec.strategy }} · {{ e.spec.window }} 期窗口 · {{ state(e) }}
          </summary>
          <p v-if="e.verificationWarning">{{ e.verificationWarning }}</p>
          <template v-else-if="e.actual">实际开奖<Balls :draw="e.actual" /></template>
          <small>锁定于 {{ new Date(e.created).toLocaleString() }}</small>
          <div v-for="(t, i) in e.candidates" :key="i">
            <Balls :draw="t" :actual="e.verificationWarning ? undefined : e.actual" />
            <small v-if="e.actual && !e.verificationWarning"
              >{{ s.rule.front }} {{ t.redBalls.filter((n) => e.actual!.redBalls.includes(n)).length }} ·
              {{ s.rule.back }} {{ backHits(e.actual, t) }}</small
            >
          </div>
        </details>
      </template>
    </template>
  </section>
  <section v-if="!compact" class="card"><TicketActions /></section>
</template>
<style scoped>
.metrics {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}
.metrics b {
  display: block;
  font-size: clamp(16px, 2vw, 23px);
  font-variant-numeric: tabular-nums;
}
.metrics div:last-child b {
  color: var(--mint);
}
summary {
  cursor: pointer;
  padding: 14px 0;
  border-top: 1px solid var(--line);
}
.personal .balls {
  justify-content: start;
  gap: 7px;
  flex-wrap: wrap;
  margin: 12px 0;
}
@media (max-width: 365px) {
  .metrics {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
