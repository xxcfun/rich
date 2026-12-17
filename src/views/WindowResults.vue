<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useData } from '../stores/data'
import { start, windows, type compareWindow } from '../engine/windows'

const s = useData()
const results = ref<ReturnType<typeof compareWindow>[]>([])
const error = ref('')
const total = computed(() => s.saved.length - start)
const periods = computed(() => [total.value, 400, 100])
const done = computed(() => results.value.length === windows.length + 1)
const best = computed(() =>
  periods.value.map((_, i) => Math.max(...results.value.map((r) => r.hits[i] ?? -1))),
)
let worker: Worker | undefined
watch(
  () => s.saved,
  (rows) => {
    worker?.terminate()
    results.value = []
    error.value = ''
    if (rows.length <= start) return
    const job = new Worker(new URL('../workers/windows.ts', import.meta.url), { type: 'module' })
    worker = job
    job.onmessage = ({ data }) => {
      if (job !== worker) return
      if (data.error) error.value = data.error
      else results.value.push(data.result)
      if (done.value || error.value) job.terminate()
    }
    job.onerror = () => {
      if (job === worker) error.value = '回测失败，请刷新重试。'
    }
    job.postMessage({ rows, game: s.game })
  },
  { immediate: true },
)
onBeforeUnmount(() => worker?.terminate())
</script>

<template>
  <section class="card stack">
    <div class="row">
      <h2>{{ s.rule.name }} · 训练窗口回测</h2>
      <RouterLink class="link" to="/pick">返回选号</RouterLink>
    </div>
    <p v-if="total <= 0">
      当前库有 {{ s.saved.length }} 期。比较全部窗口至少需要 {{ start + 1 }} 期，请切换历史库或补充数据。
    </p>
    <template v-else>
      <p>
        第 {{ s.saved[start].issue }} 至 {{ s.saved.at(-1)?.issue }} 期 · 共 {{ total }} 期 · M03
        多周期排名 · 每期 3 注
      </p>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="!done" role="status">
        正在逐期回测，已完成 {{ results.length }} / {{ windows.length + 1 }} 个窗口…
      </p>
      <p v-else>各列最高命中率以 <strong>★</strong> 标出，括号内为命中期数。</p>
      <div class="report">
        <table aria-label="训练窗口命中率">
          <thead>
            <tr>
              <th>训练窗口</th>
              <th>全区间命中率</th>
              <th>近 400 期</th>
              <th>近 100 期</th>
              <th>{{ s.rule.front }}均值</th>
              <th>{{ s.game === 'ssq' ? '蓝球' : '后区' }}均值</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="r in results" :key="r.size">
              <th scope="row">{{ r.size ? r.size + ' 期' : '全部' }}</th>
              <td v-for="(hits, i) in r.hits" :key="i" :class="{ winner: done && hits === best[i] }">
                <template v-if="hits !== null"
                  >{{ done && hits === best[i] ? '★ ' : ''
                  }}{{ ((100 * hits) / periods[i]).toFixed(2) }}% <small>({{ hits }})</small></template
                ><template v-else>—</template>
              </td>
              <td>{{ r.front.toFixed(3) }}</td>
              <td>{{ r.back.toFixed(3) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <small
        >每期 3 注中至少 1 注符合以下条件即计为命中。{{
          s.game === 'ssq' ? '蓝球命中或红球至少命中 4 个。' : '后区全中或前后区合计至少命中 3 个。'
        }}均值为全区间每注平均命中球数。</small
      >
      <small
        >前 {{ start }} 期仅用于训练。「全部」使用每次开奖前的所有记录。样本不足的区间显示为
        —。历史表现不能预测未来中奖概率。</small
      >
    </template>
  </section>
</template>
<style scoped>
.report {
  overflow: auto;
  max-width: 100%;
}
table {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 0 12px;
  cursor: default;
}
th:first-child {
  left: 0;
}
strong,
.winner {
  color: var(--mint);
  font-weight: 700;
}
.winner {
  background: #50e1ba10;
}
</style>
