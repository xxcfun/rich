<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, toRaw, watch } from 'vue'
import { windows } from '../engine/windows'
import { useRouter } from 'vue-router'
import { SlidersHorizontal, ArrowUpRight, ChartColumn, Save, History } from '@lucide/vue'
import { useData } from '../stores/data'
import {
  defaults,
  describe,
  explanations,
  models,
  factors,
  factorNames,
  type Spec,
  type Proposal,
} from '../engine/models'
import { presets, savePreset, record, forecasts, type Preset, type Forecast } from '../data/strategies'
import { pad, backs, backHits } from '../domain'
import ModelOptions from '../components/ModelOptions.vue'
import Balls from '../components/Balls.vue'
const s = useData(),
  router = useRouter()
const advanced = ref(false)
const spec = ref<Spec>({
  strategy: 'M08',
  options: defaults(s.game),
  game: s.game,
  count: 3,
  window: Math.min(30, s.saved.length),
  seed: s.game + '-2026',
})
const report = shallowRef<Proposal>(),
  saved = shallowRef<Preset[]>([]),
  records = shallowRef<Forecast[]>([])
const name = ref('融合实验'),
  target = ref(''),
  busy = ref(false),
  error = ref(''),
  message = ref(''),
  color = ref<'red' | 'blue'>('red'),
  number = ref(0)
const history = computed(() => s.saved.slice(-spec.value.window))
const sorted = computed(
  () => report.value?.[color.value].slice().sort((a, b) => b.score - a.score || a.id - b.id) ?? [],
)
const active = computed(() => sorted.value.find((a) => a.id === number.value) ?? sorted.value[0])
let worker: Worker | undefined
function stop() {
  worker?.terminate()
  worker = undefined
  busy.value = false
}
function reset() {
  stop()
  report.value = undefined
  error.value = message.value = ''
  number.value = 0
}
function generate() {
  reset()
  const job = new Worker(new URL('../workers/propose.ts', import.meta.url), { type: 'module' })
  worker = job
  busy.value = true
  job.onmessage = ({ data }) => {
    if (worker !== job) return
    stop()
    if (data.error) error.value = data.error
    else report.value = data.result
  }
  job.onerror = () => {
    if (worker === job) {
      stop()
      error.value = '计算失败，请重试'
    }
  }
  job.postMessage({ history: history.value, spec: toRaw(spec.value) })
}
async function guard(fn: () => Promise<void>) {
  error.value = message.value = ''
  try {
    await fn()
  } catch (e) {
    error.value = (e as Error).message
  }
}
async function refresh() {
  records.value = await forecasts(s.current!, s.saved)
  saved.value = await presets(s.game)
}
function save(backtest = false) {
  void guard(async () => {
    const id = await savePreset(name.value, structuredClone(toRaw(spec.value)))
    if (backtest) {
      await router.push('/lab/backtest?preset=' + id)
      return
    }
    await refresh()
    message.value = '已保存新版本'
  })
}
function freeze() {
  if (!report.value) return
  const result = report.value
  void guard(async () => {
    await record(s.current!, history.value, target.value, structuredClone(toRaw(spec.value)), result.top)
    await refresh()
    message.value = '已锁定候选，开奖入库后可核对'
  })
}
function apply(p: Preset) {
  advanced.value = true
  name.value = p.name
  spec.value = structuredClone(p.spec)
}
watch(spec, reset, { deep: true })
watch(
  () => s.saved,
  () => {
    reset()
    void guard(refresh)
  },
)
onMounted(() => {
  void guard(refresh)
  if (s.saved.length >= 16) generate()
})
onBeforeUnmount(stop)
</script>
<template>
  <div class="stack studio">
    <div class="row">
      <small>{{ s.current?.name }} · 截至 {{ s.saved.at(-1)?.issue }} · 使用库内最新记录</small
      ><RouterLink class="link" to="/lab/backtest">历史回测 <ArrowUpRight /></RouterLink>
    </div>
    <div class="board">
      <form class="card" @submit.prevent="generate">
        <h2><SlidersHorizontal />策略参数</h2>
        <label
          >评分模型<select v-model="spec.strategy">
            <option v-for="(label, id) in models" :value="id" :key="id">
              {{ id }} · {{ describe(label, s.game) }}
            </option>
          </select></label
        >
        <p>{{ describe(explanations[spec.strategy], s.game) }}</p>
        <label class="numeric"
          >训练期数<input
            type="number"
            required
            min="2"
            :max="s.saved.length"
            v-model.number="spec.window"
        /></label>
        <div class="shortcuts" role="group" aria-label="快速选择训练期数">
          <button
            type="button"
            v-for="n in windows"
            :key="n"
            :disabled="n > s.saved.length"
            :aria-pressed="spec.window === n"
            @click="spec.window = n"
          >
            {{ n }}期
          </button>
          <button
            type="button"
            :disabled="s.saved.length < 2"
            :aria-pressed="spec.window === s.saved.length"
            @click="spec.window = s.saved.length"
          >
            全部
          </button>
        </div>
        <label class="numeric"
          >候选注数<input required type="number" min="1" max="16" v-model.number="spec.count"
        /></label>
        <div class="shortcuts counts" role="group" aria-label="快速选择候选注数">
          <button
            type="button"
            v-for="n in [1, 3, 5, 10, 16]"
            :key="n"
            :aria-pressed="spec.count === n"
            @click="spec.count = n"
          >
            {{ n }}注
          </button>
        </div>
        <button type="button" class="link" :aria-expanded="advanced" @click="advanced = !advanced">
          {{ advanced ? '收起专业参数' : '展开专业参数' }} · 权重与筛选
        </button>
        <small
          v-if="
            !advanced &&
            (JSON.stringify(spec.options) !== JSON.stringify(defaults(s.game)) ||
              spec.seed !== s.game + '-2026')
          "
          >自定义参数仍在生效</small
        >
        <template v-if="advanced">
          <ModelOptions v-model="spec.options" :model="spec.strategy" />
          <label>同分排序种子<input required v-model.trim="spec.seed" maxlength="80" /></label>
        </template>
        <button class="primary wide" :disabled="busy">生成候选</button>
        <label>策略名称<input v-model.trim="name" maxlength="32" /></label>
        <div class="row">
          <button type="button" @click="save()"><Save />保存版本</button
          ><button type="button" class="link" @click="save(true)">保存并回测 <ArrowUpRight /></button>
        </div>
      </form>
      <div class="stack results">
        <div role="alert" v-if="error">{{ error }}</div>
        <div class="notice" v-if="message">{{ message }}</div>
        <section class="card row" v-if="busy">
          正在评估{{ s.rule.front }}组合…<button @click="stop">取消</button>
        </section>
        <template v-else-if="report && active">
          <section class="card">
            <div class="row">
              <h2>候选组合</h2>
              <small>{{ history[0].issue }} – {{ history.at(-1)?.issue }}</small>
            </div>
            <p>按综合分排序 · 分数仅用于比较，不能解释为中奖概率。当前输出尚未验证。</p>
            <div v-for="(item, i) in report.top" class="row ticket" :key="i">
              <Balls :draw="item" /><strong>{{ item.score.toFixed(2) }} 分</strong>
            </div>
            <details v-if="report.counts">
              <summary>筛选明细 · 剩余 {{ report.available?.toLocaleString() }} 注</summary>
              <div class="row" v-for="(v, k) in report.counts" :key="k">
                <span>{{
                  { available: '必含与排除', sum: '和值', span: '跨度', odd: '奇偶', zones: '三区' }[k]
                }}</span>{{ v.toLocaleString() }} 组{{ s.rule.front }}
              </div>
              <p>
                综合分为 {{ s.rule.count }} 个{{ s.rule.front }}单号分、{{ s.rule.backCount }} 个{{
                  s.rule.back
                }}单号分和加权共现分的加权平均。仅 M05 与 M08 使用共现项，{{ s.rule.front }}与{{
                  s.rule.back
                }}合计权重为 7。{{ s.rule.back }}组合不同计不同注。
              </p>
              <p v-for="(item, i) in report.top" :key="i">
                第 {{ i + 1 }} 注 · {{ s.rule.pairs }} 对{{ s.rule.front }}平均共现分
                {{ item.pairScore.toFixed(3) }}
              </p>
            </details>
            <div class="row">
              <label
                >待开奖期号<input
                  v-model.trim="target"
                  inputmode="numeric"
                  placeholder="请确认下一期号"
                  :maxlength="s.game === 'ssq' ? 7 : 5" /></label
              ><button @click="freeze">锁定记录</button>
            </div>
          </section>
          <section class="card">
            <div class="row">
              <h2><ChartColumn />单号得分</h2>
              <div class="seg">
                <button :aria-pressed="color === 'red'" @click="color = 'red'">
                  {{ s.rule.front }}</button><button
                  :aria-pressed="color === 'blue'"
                  @click="color = 'blue'"
                >
                  {{ s.rule.back }}
                </button>
              </div>
            </div>
            <p>按分数从高到低排列，选择号码查看各项排名分。</p>
            <div class="scores">
              <button
                v-for="a in sorted"
                :key="a.id"
                :aria-pressed="active.id === a.id"
                @click="number = a.id"
              >
                <b>{{ pad(a.id) }}</b><small>{{ a.score.toFixed(1) }}</small>
              </button>
            </div>
            <h3>
              {{ color === 'red' ? s.rule.front : s.rule.back }} {{ pad(active.id) }} ·
              {{ active.c }} 次命中
            </h3>
            <div class="factor" v-for="key in factors" :key="key">
              <small>{{ factorNames[key] }}</small>
              <div class="track"><i :style="{ width: active.parts[key] + '%' }" /></div>
              <span>{{ active.parts[key].toFixed(2) }}</span>
            </div>
            <p v-if="active.M02 === null">无完整遗漏间隔，遗漏分取 50。</p>
            <details v-if="color === 'red'">
              <summary>与{{ s.rule.front }} {{ pad(active.id) }} 的共现次数</summary>
              <div class="scores">
                <span v-for="id in s.rule.size" :key="id"
                  >{{ pad(id) }} · {{ id === active.id ? '—' : report.matrix[active.id][id] }}</span
                >
              </div>
            </details>
          </section>
        </template>
        <section v-else class="card">
          <h2>检查策略</h2>
          <p>调整模型或筛选条件后重新生成。保存版本可用于对比同一区间内不同策略的历史表现。</p>
        </section>
        <section class="card">
          <h2><History />策略版本</h2>
          <p v-if="!saved.length">同名保存会新增版本，保留旧参数。</p>
          <article class="row" v-for="v in saved" :key="v.id">
            <span>{{ v.name }} · v{{ v.revision }} · {{ v.spec.strategy }}</span>
            <div class="flex">
              <button class="link" @click="apply(v)">载入</button
              ><RouterLink class="link" :to="'/lab/backtest?preset=' + v.id">回测</RouterLink>
            </div>
          </article>
        </section>
        <section class="card">
          <h2>开奖核对</h2>
          <p>锁定后不可改写。当前数据集补入目标期后，打开本页核对。</p>
          <details v-for="v in records" :key="v.id">
            <summary>
              {{ v.target }} · {{ describe(models[v.spec.strategy], s.game) }} ·
              {{ v.verificationWarning ? '待核实' : v.actual ? '已核对' : '待开奖' }}
            </summary>
            <p>截止 {{ v.cutoff }} · {{ new Date(v.created).toLocaleString() }} · 引擎 {{ v.engine }}</p>
            <p v-if="v.verificationWarning" class="warning">{{ v.verificationWarning }}</p>
            <p v-else-if="v.actual">
              开奖 {{ v.actual.redBalls.map(pad).join(' ') }} +
              {{ backs(v.actual).map(pad).join(' ') }} · 版本
              {{ v.verifiedRevision }}
            </p>
            <div class="row ticket" v-for="(t, i) in v.candidates" :key="i">
              <Balls :draw="t" /><small v-if="v.actual && !v.verificationWarning"
                >{{ s.rule.front }} {{ t.redBalls.filter((n) => v.actual!.redBalls.includes(n)).length }}
                {{ s.rule.back }} {{ backHits(v.actual, t) }}</small
              >
            </div>
          </details>
        </section>
      </div>
    </div>
  </div>
</template>
<style scoped lang="scss">
.board {
  display: grid;
  grid-template-columns: minmax(300px, 335px) minmax(0, 1fr);
  gap: var(--gap);
  align-items: start;
}
.results {
  min-width: 0;
  overflow-wrap: anywhere;
}
form {
  margin: 0;
  display: block;
}
label {
  font-size: 13px;
  color: var(--muted);
}
input,
select,
.wide {
  width: 100%;
  color: var(--text);
}
.wide {
  color: #052a23;
}
.numeric {
  display: grid;
  grid-template-columns: 1fr 45%;
  align-items: center;
  margin: 12px 0 6px;
}
.shortcuts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 10px;
}
.shortcuts.counts {
  grid-template-columns: repeat(5, minmax(0, 1fr));
}
.shortcuts button {
  min-width: 0;
  padding: 0;
  min-height: 36px;
  font-size: 12px;
}
.shortcuts button[aria-pressed='true'] {
  background: var(--mint);
  border-color: var(--mint);
  color: #052a23;
  font-weight: 700;
}
.ticket {
  padding: 12px 0;
  border-top: 1px solid var(--line);
}
.ticket strong {
  color: var(--mint);
}
summary {
  cursor: pointer;
  line-height: 3;
}
.scores {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(56px, 1fr));
  gap: 6px;
  margin: 14px 0;
}
.scores button {
  display: grid;
  gap: 0;
  padding: 6px 0;
}
.scores button[aria-pressed='true'] {
  background: #184137;
  border-color: var(--mint);
  color: var(--mint);
}
.factor {
  display: grid;
  grid-template-columns: 100px 1fr 52px;
  align-items: center;
  text-align: right;
  gap: 10px;
  min-height: 32px;
  font-size: 13px;
}
.factor small {
  text-align: left;
}
@media (max-width: 950px) {
  .board {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 767px) {
  .ticket .balls {
    width: 100%;
  }
}
</style>
