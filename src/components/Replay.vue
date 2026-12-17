<script setup lang="ts">
import { computed, ref, shallowRef, onBeforeUnmount } from 'vue'
import { archives } from '../data/archive'
import { gameApi, hasService } from '../data/api'
import { useData } from '../stores/data'
import { pad, backs, type Draw } from '../domain'
import { predictPrior, scorePick, type Prediction } from '../engine/replay'
const s = useData()
const game = s.game,
  rule = s.rule,
  rows = archives[game]
const issue = ref(rows.some((r) => r.issue === '2016144') ? '2016144' : rows.at(-1)!.issue)
const count = ref(1),
  ml = ref(false),
  busy = ref(false),
  error = ref(''),
  selected = ref(0)
type Round = { actual: Draw; cutoff: string; scores: ReturnType<typeof scorePick>[] }
const rounds = shallowRef<Round[]>([])
const current = computed(() => rounds.value[selected.value])
const fmt = (a: number[]) => a.map(pad).join(' ') || '—'
const averages = computed(() => {
  const totals = new Map<string, number[]>()
  for (const r of rounds.value)
    for (const p of r.scores) {
      const v = totals.get(p.name) ?? [0, 0]
      v[0] += p.frontHits.length
      v[1] += p.backHits.length
      totals.set(p.name, v)
    }
  return Array.from(totals, ([name, v]) => ({
    name,
    mean: v.map((n) => (n / rounds.value.length).toFixed(3)).join(' + '),
  }))
})
let stop = false
onBeforeUnmount(() => {
  stop = true
})
async function run() {
  error.value = ''
  const start = rows.findIndex((d) => d.issue === issue.value)
  if (start < 0) {
    error.value = '历史库中找不到该期号'
    return
  }
  if (start < (ml.value ? 431 : 30)) {
    error.value = '可选最早期号为 ' + rows[ml.value ? 431 : 30]?.issue
    return
  }
  if (start + count.value > rows.length) {
    error.value = '超出最新开奖期 ' + rows.at(-1)!.issue
    return
  }
  rounds.value = []
  selected.value = 0
  busy.value = true
  stop = false
  try {
    for (let i = start; i < start + count.value && !stop; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      if (stop) break
      const predictions = predictPrior(game, rows, i)
      const cutoff = rows[i - 1].issue
      if (ml.value) {
        const res = await fetch(gameApi(game) + '/replay/' + rows[i].issue, {
          method: 'POST',
          headers: { 'x-rising-action': 'models' },
        })
        if (!res.ok) throw Error((await res.json()).detail || '本机训练失败')
        const data: { cutoff: string; predictions: Prediction[] } = await res.json()
        if (data.cutoff !== cutoff) throw Error('前后端历史库截止期不一致')
        predictions.push(...data.predictions)
      }
      const actual = rows[i]
      rounds.value = [
        ...rounds.value,
        { actual, cutoff, scores: predictions.map((p) => scorePick(p, actual)) },
      ]
    }
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <section class="card stack replay">
    <h2>开奖前模拟 · 多模型对比</h2>
    <small
      >{{ rule.name }}只读历史库 · 从
      {{ rows[0].issue }} 期开始，逐期加入上期开奖号码。每个模型每期预测一注。</small
    >
    <form class="row" @submit.prevent="run">
      <label
        >首个目标期 <input required v-model.trim="issue" inputmode="numeric" :disabled="busy"
      /></label>
      <label
        >连续期数
        <input required type="number" min="1" :max="rows.length" v-model.number="count" :disabled="busy"
      /></label>
      <label v-if="hasService"
        ><input type="checkbox" v-model="ml" :disabled="busy" /> 包含
        M09–M15（逐期重训，耗时较长）</label
      >
      <button class="primary" :disabled="busy">
        {{ busy ? '已完成 ' + rounds.length + ' / ' + count : '开始对比' }}
      </button>
      <button v-if="busy" type="button" @click="stop = true">本期后停止</button>
    </form>
    <small v-if="!hasService">当前使用 M01–M08。通过本机 FastAPI 服务可加测 M09–M15。</small>
    <p role="alert" v-if="error">{{ error }}</p>
    <template v-if="current">
      <h3>每注平均命中 · 已测 {{ rounds.length }} 期</h3>
      <p>
        {{ rule.front }} + {{ rule.back }} · 随机选号理论均值
        {{ (rule.count ** 2 / rule.size).toFixed(3) }} +
        {{
          (rule.backCount ** 2 / rule.backSize).toFixed(3)
        }}。短期领先可能来自偶然，历史命中不代表下期概率。
      </p>
      <div class="means">
        <small v-for="a in averages" :key="a.name"
          >{{ a.name }} <b>{{ a.mean }}</b></small
        >
      </div>
      <div class="row">
        <label
          >逐期核对
          <select v-model="selected">
            <option v-for="(r, i) in rounds" :key="r.actual.issue" :value="i">
              {{ r.actual.issue }}
            </option>
          </select></label
        >
        <span>训练截至 {{ current.cutoff }} 期</span>
        <strong>实际开奖 {{ fmt(current.actual.redBalls) }} + {{ fmt(backs(current.actual)) }}</strong>
      </div>
      <div class="scroll">
        <table>
          <thead>
            <tr>
              <th>模型</th>
              <th>预测号码</th>
              <th>命中数</th>
              <th>命中号码</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in current.scores" :key="p.name">
              <td>{{ p.name }}</td>
              <td>{{ fmt(p.front) }} + {{ fmt(p.back) }}</td>
              <td>
                <b>{{ p.frontHits.length }} + {{ p.backHits.length }}</b>
              </td>
              <td>{{ fmt(p.frontHits) }} + {{ fmt(p.backHits) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
<style scoped>
.replay .row {
  flex-wrap: wrap;
  gap: 12px;
  justify-content: flex-start;
}
input:not([type='checkbox']) {
  width: 8em;
}
.means {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(235px, 1fr));
  gap: 8px 24px;
}
.means small {
  display: flex;
  justify-content: space-between;
}
.scroll {
  overflow: auto;
}
table {
  width: 100%;
  white-space: nowrap;
  text-align: left;
  font-variant-numeric: tabular-nums;
}
td,
th {
  padding: 8px;
  border-bottom: 1px solid #8883;
}
</style>
