<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useData } from '../stores/data'
import { backHits } from '../domain'
import { listRuns, type Run } from '../data/runs'
import { version as engineVersion } from '../engine/backtest'
import { models, isModel, defaults, type Proposal, type Spec } from '../engine/models'
import { forecasts, record, type Forecast } from '../data/strategies'
import WindowResults from './WindowResults.vue'
import { windows } from '../engine/windows'
import TicketActions from '../components/TicketActions.vue'
import { loadLocal, saveLocal } from '../data/local'
import { useRouter } from 'vue-router'
import Balls from '../components/Balls.vue'

const s = useData()
const router = useRouter()
const key = 'picker:' + s.current!.id
const prefs = loadLocal(key, { count: 3, size: s.game === 'dlt' ? 60 : 100 })
const count = ref([1, 3, 5, 10].includes(prefs.count) ? prefs.count : 3)
const defaultWindow = computed(() => (s.game === 'dlt' ? 60 : 100))
const selection = ref<number | 'all'>(
  prefs.size === 0
    ? 'all'
    : windows.includes(prefs.size) && prefs.size <= s.saved.length
      ? prefs.size
      : defaultWindow.value,
)
function applyWindow(size: number) {
  selection.value = size || 'all'
  router.push('/pick')
}
const runs = shallowRef<Run[]>([])
const choice = ref('M03')
const diversify = ref(true)
const selected = computed(() => runs.value.find((run) => run.id === choice.value)?.config)
const trainingWindow = computed(
  () => selected.value?.window ?? (selection.value === 'all' ? s.saved.length : selection.value),
)
const insufficient = computed(
  () => (!selected.value && trainingWindow.value <= 15) || s.saved.length < trainingWindow.value,
)
watch(defaultWindow, (value) => {
  selection.value = value
})
const target = ref('')
const error = ref('')
const busy = ref(false)
const saved = ref(false)
const entries = shallowRef<Forecast[]>([])
const draft = shallowRef<{ spec: Spec; top: Proposal['top'] }>()
const latest = computed(() => s.saved.at(-1))
const official = computed(() =>
  s.game === 'dlt' ? 'https://m.lottery.gov.cn/zst/dlt/' : 'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/',
)
let worker: Worker | undefined
let revision = 0
let leaving = false

function stop() {
  worker?.terminate()
  worker = undefined
  busy.value = false
}

async function refresh() {
  const version = ++revision
  const history = await listRuns(s.game)
  if (version !== revision || leaving) return
  runs.value = history.filter(
    (run) =>
      run.dataset.id === s.current?.id &&
      run.state === 'completed' &&
      run.engine === engineVersion &&
      run.config.mode === 'rolling' &&
      isModel(run.config.strategy),
  )
  const list = await forecasts(s.current!, s.saved)
  if (version === revision && !leaving) entries.value = list
}

watch(
  () => s.saved,
  () => {
    choice.value = 'M03'
    runs.value = []
    stop()
    draft.value = undefined
    error.value = ''
    saved.value = false
    const last = latest.value?.issue
    target.value = last ? last.slice(0, -3) + String(Number(last.slice(-3)) + 1).padStart(3, '0') : ''
    void refresh().catch((e) => {
      error.value = e.message
    })
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  leaving = true
  stop()
})

watch([selection, count, choice, diversify], () => {
  saveLocal(key, { count: count.value, size: selection.value === 'all' ? 0 : selection.value })
  draft.value = undefined
  saved.value = false
  error.value = ''
})

function generate() {
  if (insufficient.value) return
  stop()
  saved.value = false
  draft.value = undefined
  error.value = ''
  const config = selected.value
  const strategy = config?.strategy ?? choice.value
  if (!isModel(strategy)) return
  const spec: Spec = {
    game: s.game,
    strategy,
    diversify: diversify.value && count.value > 1,
    window: trainingWindow.value,
    count: count.value,
    seed: config?.seed ?? s.game + '-2026',
    options: config?.options ?? defaults(s.game),
  }
  const job = new Worker(new URL('../workers/propose.ts', import.meta.url), { type: 'module' })
  worker = job
  busy.value = true
  job.onmessage = ({ data }) => {
    if (worker !== job) return
    stop()
    if (data.error) error.value = data.error
    else draft.value = { spec, top: data.result.top }
  }
  job.onerror = () => {
    if (worker !== job) return
    stop()
    error.value = '生成失败，请重试。'
  }
  job.postMessage({ history: s.saved.slice(-spec.window), spec })
}

async function save() {
  if (!draft.value || busy.value) return
  const { spec, top } = draft.value
  busy.value = true
  error.value = ''
  try {
    await record(s.current!, s.saved.slice(-spec.window), target.value, spec, top)
    saved.value = true
    await refresh()
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <WindowResults @apply="applyWindow" v-if="$route.query.view === 'results'" />
  <div v-else class="stack">
    <section class="card stack">
      <div class="row">
        <h2>{{ s.rule.name }} · 下一期候选</h2>
        <RouterLink class="link" to="/studio">高级设置</RouterLink>
      </div>
      <p v-if="latest">
        本地数据截至 {{ latest.date }} · 第 {{ latest.issue }} 期。请核对官方最新一期，确认数据已更新。
      </p>
      <div class="flex">
        <a class="link" :href="official" target="_blank" rel="noopener">核对官方开奖 ↗</a>
        <RouterLink class="link" to="/lab">数据更新与导入</RouterLink>
      </div>
      <div class="flex">
        <label
          >选号策略
          <select v-model="choice" :disabled="busy">
            <option v-for="(name, id) in models" :key="id" :value="id">{{ id }} · {{ name }}</option>
            <optgroup v-if="runs.length" label="已完成的滚动回测">
              <option v-for="run in runs" :key="run.id" :value="run.id">
                {{ run.config.strategy }} · {{ run.config.window }}期 · {{ run.config.start }}–{{
                  run.config.end
                }}
                · {{ run.config.count }}注 · {{ run.config.split }} ·
                {{ run.created.slice(0, 16).replace('T', ' ') }}
                {{
                  run.metrics
                    ? ' · 每注平均命中 ' +
                      run.metrics.red.toFixed(2) +
                      ' / ' +
                      run.metrics.blue.toFixed(2)
                    : ''
                }}
              </option>
            </optgroup>
          </select>
        </label>
        <RouterLink class="link" to="/lab/backtest">查看策略回测</RouterLink>
        <label
          ><input v-model="diversify" type="checkbox" :disabled="busy || count === 1" /> 分散选号</label
        >
      </div>
      <small v-if="selected"
        >沿用回测的窗口、参数和种子。注数或分散方式变化后，原回测结果不再直接适用。</small
      >
      <form class="settings" @submit.prevent="generate">
        <div v-if="!selected" class="window-field">
          <div class="row">
            <label for="window-size">训练窗口</label
            ><RouterLink class="link" to="/pick?view=results">回测结果</RouterLink>
          </div>
          <select id="window-size" v-model="selection" :disabled="busy">
            <option v-for="n in windows" :key="n" :value="n" :disabled="n > s.saved.length">
              {{ n }} 期{{ n === defaultWindow ? '（默认）' : '' }}
            </option>
            <option value="all" :disabled="s.saved.length <= 15">全部（{{ s.saved.length }} 期）</option>
          </select>
        </div>
        <label
          >候选注数
          <select v-model.number="count" :disabled="busy">
            <option v-for="n in [1, 3, 5, 10]" :key="n" :value="n">{{ n }} 注</option>
          </select>
        </label>
        <button class="primary" :disabled="busy || insufficient">生成候选</button>
      </form>
      <small
        >{{
          diversify && count > 1 ? '首注按原评分选取，后续优先减少重复号码。' : '按原评分排序。'
        }}候选仅供研究，尚无证据表明能稳定提高命中率。</small
      >
      <p v-if="!selected && s.saved.length <= 15">
        默认选号至少需要 16 期，请补充数据或切换至只读历史库。
      </p>
      <p v-else-if="insufficient">
        当前库有 {{ s.saved.length }} 期，所选窗口需要 {{ trainingWindow }} 期。
        {{ s.saved.length >= 30 ? '请选择较短的训练窗口或补充数据。' : '可选择全部或补充数据。' }}
      </p>
      <p v-if="busy" role="status">正在处理…</p>
      <p v-if="error" class="warning" role="alert">{{ error }}</p>
      <template v-if="draft">
        <TicketActions :tickets="draft.top" />
        <form class="flex" @submit.prevent="save">
          <label
            >确认目标期号
            <input
              v-model.trim="target"
              inputmode="numeric"
              :maxlength="s.game === 'dlt' ? 5 : 7"
              required
            />
          </label>
          <button :disabled="busy || saved">锁定记录</button>
        </form>
        <small>期号按本地末期推算，跨年请核对官方期号。锁定后按原号码核对。</small>
        <p v-if="saved" role="status">已锁定。目标期开奖入库后，本页会显示核对结果。</p>
      </template>
    </section>
    <section class="card">
      <div class="row">
        <h2>最近锁定</h2>
        <RouterLink class="link" to="/predictions">我的预测 →</RouterLink>
      </div>
      <p v-if="!entries.length">当前数据集还没有锁定的候选。</p>
      <details v-for="entry in entries.slice(0, 3)" :key="entry.id">
        <summary>
          {{ entry.target }} 期 ·
          {{ entry.verificationWarning ? '待核实' : entry.actual ? '已核对' : '等待开奖入库' }}
        </summary>
        <p v-if="entry.verificationWarning" class="warning">{{ entry.verificationWarning }}</p>
        <div v-else-if="entry.actual">
          <p>实际开奖</p>
          <Balls :draw="entry.actual" />
        </div>
        <div v-for="(ticket, i) in entry.candidates" :key="i">
          <Balls :draw="ticket" />
          <small v-if="entry.actual && !entry.verificationWarning">
            {{ s.rule.front }}命中
            {{ ticket.redBalls.filter((n) => entry.actual!.redBalls.includes(n)).length }} 个 ·
            {{ s.rule.back }}命中 {{ backHits(entry.actual, ticket) }} 个
          </small>
        </div>
      </details>
    </section>
  </div>
</template>

<style scoped>
.settings {
  display: grid;
  position: relative;
  grid-template-columns: minmax(160px, 2fr) minmax(92px, 1fr) minmax(120px, 1fr);
  gap: 14px;
}
.settings label {
  display: grid;
  gap: 10px;
}
.settings select {
  width: 100%;
}
.window-field .row {
  gap: 4px;
  margin: 0;
}
.window-field .link {
  padding: 0;
}
@media (max-width: 700px) {
  .settings {
    grid-template-columns: minmax(150px, 1.6fr) 1fr;
  }
  .settings button {
    grid-column: 1/-1;
  }
}

form {
  align-items: end;
}
summary {
  cursor: pointer;
  padding: 12px 0;
}
details .balls {
  justify-content: start;
  gap: 5px;
  flex-wrap: wrap;
  margin: 8px 0;
}
</style>
