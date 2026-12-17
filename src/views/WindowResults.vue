<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useData } from '../stores/data'
import { snapshot, version } from '../engine/backtest'
import { loadLocal, saveLocal } from '../data/local'
import { randomRate, start, windows, type compareWindow } from '../engine/windows'

defineEmits<{ apply: [number] }>()
const s = useData()
const refresh = ref(0)
const cached = ref(false)
const metric = ref(0)
const averages = ref(false)
const labels = ['全区间', '近 400 期', '近 100 期']
const rate = computed(() => randomRate(s.game) * 100)
const ranking = computed(() =>
  results.value
    .filter((r) => r.hits[metric.value] !== null)
    .slice()
    .sort((a, b) => b.hits[metric.value]! - a.hits[metric.value]!),
)
const percent = (n: number, i: number) => ((100 * n) / periods.value[i]).toFixed(2) + '%'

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
  [() => s.saved, refresh],
  ([rows], old) => {
    worker?.terminate()
    results.value = []
    error.value = ''
    if (rows.length <= start) return
    const key = 'report:' + s.current!.id
    const hash = version + ':v1:' + snapshot(rows)
    const previous = loadLocal<{ hash: string; items: typeof results.value } | null>(key, null)
    cached.value = false
    const forced = old?.[1] !== undefined && old[1] !== refresh.value
    if (!forced && previous?.hash === hash && previous.items?.length === windows.length + 1) {
      results.value = previous.items
      cached.value = true
      return
    }
    const job = new Worker(new URL('../workers/windows.ts', import.meta.url), { type: 'module' })
    worker = job
    job.onmessage = ({ data }) => {
      if (job !== worker) return
      if (data.error) error.value = data.error
      else results.value.push(data.result)
      if (done.value) saveLocal(key, { hash, items: results.value })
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
      <progress v-if="!done && !error" :value="results.length" :max="windows.length + 1" />
      <div v-if="done || error" class="row">
        <small
          >{{ cached ? '已读取本机缓存' : '按当前数据计算' }} · 随机 3 注理论值
          {{ rate.toFixed(2) }}%</small
        >
        <button class="link" @click="refresh++">重新计算</button>
      </div>
      <div v-if="done" class="stack">
        <div class="leaders">
          <button
            v-for="(label, i) in labels"
            :key="label"
            :aria-pressed="metric === i"
            :disabled="best[i] < 0"
            @click="metric = i"
          >
            <small>{{ label }}最高</small><b>{{ best[i] < 0 ? '—' : percent(best[i], i) }}</b>
            <span>{{
              results
                .filter((r) => r.hits[i] === best[i])
                .map((r) => (r.size ? r.size + '期' : '全部'))
                .join('、')
            }}</span>
          </button>
        </div>
        <small>{{ labels[metric] }}命中率排行 · 点击窗口可带回选号页</small>
        <div class="bars">
          <button v-for="r in ranking" :key="r.size" @click="$emit('apply', r.size)">
            {{ r.size ? r.size + '期' : '全部'
            }}<span
              ><i
                :style="{
                  width:
                    (100 * r.hits[metric]!) / Math.max(1, best[metric], (rate * periods[metric]) / 100) +
                    '%',
                }" /><em
                :style="{
                  left:
                    (rate * periods[metric]) /
                      Math.max(1, best[metric], (rate * periods[metric]) / 100) +
                    '%',
                }" /></span
            >{{ percent(r.hits[metric]!, metric) }}
          </button>
        </div>
        <small
          >竖线表示独立均匀随机选 3
          注的理论命中率。模型的多注号码可能高度重合，差异不能单独说明预测能力。</small
        >
      </div>
      <div class="row">
        <small>★ 列最高 · 括号内为命中期数</small
        ><button class="link" @click="averages = !averages">
          {{ averages ? '隐藏均值' : '查看均值' }}
        </button>
      </div>
      <div class="report">
        <table aria-label="训练窗口命中率">
          <thead>
            <tr>
              <th>训练窗口</th>
              <th>全区间</th>
              <th>近 400 期</th>
              <th>近 100 期</th>
              <th v-if="averages">{{ s.rule.front }}均值</th>
              <th v-if="averages">{{ s.game === 'ssq' ? '蓝球' : '后区' }}均值</th>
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
              <td v-if="averages">{{ r.front.toFixed(3) }}</td>
              <td v-if="averages">{{ r.back.toFixed(3) }}</td>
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
progress {
  width: 100%;
  accent-color: var(--mint);
}
.leaders {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.leaders button {
  display: flex;
  flex-direction: column;
  height: auto;
  white-space: normal;
  padding: 12px 2px;
  font-size: 12px;
}
.leaders b {
  font-size: clamp(17px, 3vw, 24px);
}
.leaders [aria-pressed='true'] {
  border-color: var(--mint);
  color: var(--mint);
}
.bars button {
  display: grid;
  grid-template-columns: 56px 1fr 66px;
  gap: 10px;
  width: 100%;
  padding: 0;
  background: none;
  border: 0;
  font-variant-numeric: tabular-nums;
}
.bars span {
  position: relative;
  background: var(--alt);
  height: 10px;
  border-radius: 6px;
}
.bars i {
  display: block;
  height: 100%;
  border-radius: 6px;
  background: var(--mint);
}
.bars em {
  position: absolute;
  top: -4px;
  width: 2px;
  height: 18px;
  background: #ffcc80;
}
@media (max-width: 650px) {
  .report td,
  .report th {
    padding: 2px;
    font-size: 11px;
  }
  .report small {
    display: block;
    font-size: 11px;
  }
}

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
