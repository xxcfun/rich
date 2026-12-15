<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useData } from '../stores/data'
import { backHits } from '../domain'
import { defaults, type Proposal, type Spec } from '../engine/models'
import { forecasts, record, type Forecast } from '../data/strategies'
import Balls from '../components/Balls.vue'

const s = useData()
const count = ref(3)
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
  const list = await forecasts(s.current!, s.saved)
  if (version === revision && !leaving) entries.value = list
}

watch(
  () => s.saved,
  () => {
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

function generate() {
  stop()
  saved.value = false
  draft.value = undefined
  error.value = ''
  const spec: Spec = {
    game: s.game,
    strategy: 'M03',
    window: 30,
    count: count.value,
    seed: s.game + '-2026',
    options: defaults(s.game),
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
  <div class="stack">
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
      <form class="flex" @submit.prevent="generate">
        <label
          >候选注数
          <select v-model.number="count" :disabled="busy">
            <option v-for="n in [1, 3, 5, 10]" :key="n" :value="n">{{ n }} 注</option>
          </select>
        </label>
        <button class="primary" :disabled="busy || s.saved.length < 30">生成候选</button>
      </form>
      <small>默认使用最近 30 期做多周期排名。候选仅供研究，尚无证据表明能稳定提高命中率。</small>
      <p v-if="s.saved.length < 30">当前库不足 30 期，可切换至只读历史库。</p>
      <p v-if="busy" role="status">正在处理…</p>
      <p v-if="error" class="warning" role="alert">{{ error }}</p>
      <template v-if="draft">
        <div v-for="(ticket, i) in draft.top" :key="i"><Balls :draw="ticket" /></div>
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
      <h2>我的开奖记录</h2>
      <p v-if="!entries.length">当前数据集还没有锁定的候选。</p>
      <details v-for="entry in entries" :key="entry.id">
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
