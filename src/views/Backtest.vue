<script setup lang="ts">
import Replay from '../components/Replay.vue'
import { computed, ref, shallowRef, toRaw, onBeforeUnmount, onMounted } from 'vue'
import { ArrowLeft, Play, RotateCcw, Download, History, SlidersHorizontal } from '@lucide/vue'
import { useData } from '../stores/data'
import { type Draw, backs, percent, pad } from '../domain'
import { type Run, startRun, finish, listRuns, restore } from '../data/runs'
import { strategies, preflight, exportCsv, digest, type Result, type Config } from '../engine/backtest'
import { useRoute } from 'vue-router'
import { presets } from '../data/strategies'
import { isModel, defaults, describe, explanations } from '../engine/models'
import ModelOptions from '../components/ModelOptions.vue'
const route = useRoute()
const s = useData()
const modelOptions = ref(defaults(s.game))
const presetTitle = ref('')

const n = computed(() => s.saved.length)
const windowSize = Math.min(30, Math.max(1, Math.floor(n.value / 2)))
const config = ref<Config>({
  game: s.game,
  strategy: 'M01',
  start: s.saved[Math.max(windowSize, n.value - 100)]?.issue ?? '',
  end: s.saved.at(-1)?.issue ?? '',
  window: windowSize,
  mode: 'rolling',
  count: 1,
  repeats: 1000,
  seed: s.game + '-2026',
  split: '开发',
})
function changeStrategy() {
  if (['F00', 'L01'].includes(config.value.strategy)) config.value.count = 1
  presetTitle.value = ''
}
function setPeriod(last: number) {
  const row = s.saved[Math.max(config.value.window, n.value - last)]
  if (!row) return
  config.value.start = row.issue
  config.value.end = s.saved.at(-1)!.issue
}
const logs = shallowRef<Run[]>([]),
  selected = shallowRef<Run>(),
  report = shallowRef<Result>(),
  stored = shallowRef<Draw[]>([])
const error = ref(''),
  info = ref(''),
  busy = ref(false),
  done = ref(0),
  total = ref(0),
  limit = ref(12)
const labels = { completed: '已完成', running: '未结束', cancelled: '已取消', failed: '失败' }
let abort: (() => void) | undefined,
  leaving = false
const estimate = computed(() => {
  try {
    return preflight(s.saved, { ...config.value, options: modelOptions.value }).total + ' 个目标期'
  } catch (e) {
    return (e as Error).message
  }
})
const backMetric = (v: number) => (s.game === 'ssq' ? percent(v) : fmt(v))
const fmt = (v: number) => v.toFixed(5)
async function refresh() {
  logs.value = await listRuns(s.game)
}
onMounted(async () => {
  try {
    await refresh()
    if (route.query.preset) {
      const preset = (await presets(s.game)).find((p) => p.id === Number(route.query.preset))
      if (!preset) throw Error('未找到指定策略版本')
      const { strategy, window, count, seed } = preset.spec
      Object.assign(config.value, { strategy, window, count, seed })
      modelOptions.value = preset.spec.options
      presetTitle.value = preset.name + ' · v' + preset.revision + ' 的初始参数'
      setPeriod(100)
    }
  } catch (e) {
    error.value = (e as Error).message
  }
})
const comparisons = computed(() => {
  const current = selected.value
  if (!current) return []
  const a = current.config
  return logs.value.filter((log) => {
    const b = log.config
    return (
      log.metrics &&
      log.hash === current.hash &&
      log.state === 'completed' &&
      log.rng === current.rng &&
      b.start === a.start &&
      b.end === a.end &&
      b.window === a.window &&
      b.mode === a.mode &&
      b.count === a.count &&
      b.seed === a.seed &&
      b.repeats === a.repeats &&
      b.split === a.split
    )
  })
})

onBeforeUnmount(() => {
  leaving = true
  abort?.()
})
function execute(run: Run, rows: Draw[]) {
  return new Promise<Result>((resolve, reject) => {
    const worker = new Worker(new URL('../workers/backtest.ts', import.meta.url), { type: 'module' })
    function stop() {
      worker.terminate()
      abort = undefined
    }
    abort = () => {
      stop()
      reject(new DOMException('已取消', 'AbortError'))
    }
    worker.onmessage = ({ data }) => {
      if (data.done) {
        done.value = data.done
        return
      }
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    worker.onerror = () => {
      stop()
      reject(Error('回测线程执行失败'))
    }
    worker.postMessage({ rows, config: run.config, digest: run.hash })
  })
}
function clear() {
  error.value = info.value = ''
  selected.value = report.value = undefined
  done.value = 0
  limit.value = 12
}
async function run(previous?: Run) {
  if (busy.value) return
  clear()
  busy.value = true
  let task: Run | undefined
  try {
    const rows = previous ? (await restore(previous)).rows : s.saved
    const options = previous ? previous.config : structuredClone(toRaw(config.value))
    if (['L01', 'F00'].includes(options.strategy)) options.count = 1
    if (!previous && isModel(options.strategy))
      options.options = structuredClone(toRaw(modelOptions.value))
    total.value = preflight(rows, options).total
    task = await startRun(previous?.dataset ?? s.current!, rows, options)
    if (leaving) throw new DOMException('已离开回测页', 'AbortError')
    const result = await execute(task, rows)
    if (previous?.checksum && digest(result) !== previous.checksum) throw Error('重放结果与原记录不一致')
    selected.value = await finish(task, 'completed', result.total, undefined, result)
    report.value = result
    stored.value = rows
    info.value = previous?.checksum ? '重放成功，逐期结果与原报告一致' : '已保存快照与报告'
  } catch (e) {
    error.value = (e as Error).message
    if (task)
      await finish(
        task,
        (e as Error).name === 'AbortError' ? 'cancelled' : 'failed',
        done.value,
        error.value,
      ).catch(() => (error.value += '，任务状态未能保存'))
  } finally {
    busy.value = false
    await refresh().catch((e) => (error.value = e.message))
  }
}
async function view(run: Run) {
  clear()
  busy.value = true
  try {
    const { rows, result } = await restore(run)
    selected.value = run
    report.value = result
    stored.value = rows
    window.scrollTo(0, 0)
  } catch (e) {
    error.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
function download(format: 'json' | 'csv') {
  const run = selected.value!,
    result = report.value!
  const payload =
    format === 'json'
      ? JSON.stringify({ run, rows: stored.value, result })
      : exportCsv(run.config, result)
  const url = URL.createObjectURL(
    new Blob([payload], { type: format === 'json' ? 'application/json' : 'text/csv' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download =
    s.game + '-' + run.config.strategy + '-' + run.config.start + '-' + run.config.end + '.' + format
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
</script>
<template>
  <div class="stack experiments">
    <div class="row">
      <RouterLink class="link" to="/lab"><ArrowLeft />实验室</RouterLink
      ><small>{{ s.current?.name }} · 全库 {{ n }} 期</small>
    </div>
    <Replay :key="s.game" />
    <div class="workbench">
      <form class="card parameters" @submit.prevent="run()">
        <div class="row">
          <h2><SlidersHorizontal />实验参数</h2>
          <RouterLink class="link" to="/lab/evaluation">自动评估</RouterLink>
          <RouterLink class="link" to="/studio">策略研究</RouterLink>
        </div>
        <small v-if="presetTitle">{{ presetTitle }}</small>
        <p v-if="n < 2">至少需要两期记录，请在实验室切换到{{ s.rule.name }}历史库。</p>
        <fieldset :disabled="busy || n < 2">
          <label
            >参考策略<select v-model="config.strategy" @change="changeStrategy">
              <option v-for="(label, id) in strategies" :key="id" :value="id">
                {{ describe(label, s.game) }}
              </option>
            </select></label
          >
          <small v-if="config.strategy === 'M01'"
            >两区号码按出现次数降序，同次数小号优先。多注按排名循环分组。</small
          >
          <template v-else-if="isModel(config.strategy)"
            ><small>{{ describe(explanations[config.strategy], s.game) }}</small
            ><ModelOptions :model="config.strategy" v-model="modelOptions"
          /></template>
          <small v-else-if="config.strategy === 'F00'"
            >每期固定为 {{ s.game === 'dlt' ? '01–05 + 03 04' : '01–06 + 03' }}，专用于检验计算。</small
          >
          <small v-else>每期沿用紧邻上期的完整号码。</small>
          <label
            >窗口方式<select v-model="config.mode">
              <option value="rolling">固定窗 · 逐期滚动</option>
              <option value="expanding">扩展窗 · 固定起点</option>
            </select></label
          >
          <div class="pair">
            <label
              >初始训练期数<input required type="number" min="1" v-model.number="config.window" /></label
            ><label
              >每期注数<input
                type="number"
                min="1"
                max="16"
                required
                :disabled="['F00', 'L01'].includes(config.strategy)"
                v-model.number="config.count"
            /></label>
          </div>
          <div class="row">
            <button
              type="button"
              class="link"
              :disabled="!s.saved[config.window]"
              @click="setPeriod(100)"
            >
              最近 100 期</button
            ><button
              class="link"
              type="button"
              :disabled="!s.saved[config.window]"
              @click="setPeriod(n)"
            >
              全部可回测期
            </button>
          </div>
          <div class="pair">
            <label>目标起始期<input inputmode="numeric" required v-model.trim="config.start" /></label
            ><label>目标截止期<input inputmode="numeric" required v-model.trim="config.end" /></label>
          </div>
          <div class="pair">
            <label
              >随机对照轮数<input
                type="number"
                min="1"
                max="10000"
                required
                v-model.number="config.repeats" /></label
            ><label
              >区间用途<select v-model="config.split">
                <option>开发</option>
                <option>验证</option>
                <option value="最终测试">最终测试（仅标签）</option>
              </select></label
            >
          </div>
          <label>随机种子<input v-model.trim="config.seed" maxlength="80" required /></label>
          <p>{{ estimate }} · 仅用目标期之前的记录</p>
          <button class="primary wide"><Play />开始回测</button>
        </fieldset>
      </form>
      <div class="results">
        <section v-if="busy" class="card">
          <h2>正在处理实验</h2>
          <progress :value="done" :max="total || 1" />
          <div class="row">
            {{ done }} / {{ total }} 期<button type="button" @click="abort?.()">取消任务</button>
          </div>
        </section>
        <div v-if="error" role="alert">{{ error }}</div>
        <template v-if="report && selected">
          <section class="card">
            <div class="row">
              <h2>
                {{ describe(strategies[selected.config.strategy], s.game) }} · {{ report.total }} 期
              </h2>
              <button class="link" @click="run(selected)"><RotateCcw />重放验证</button>
            </div>
            <p>
              {{ selected.dataset.name }} · {{ selected.config.start }} – {{ selected.config.end }} ·
              {{ selected.config.split }} · {{ selected.config.mode === 'rolling' ? '固定' : '扩展' }}窗
              {{ selected.config.window }} 期 · 每期 {{ selected.config.count }} 注 · 对照
              {{ selected.config.repeats }} 轮
            </p>
            <p v-if="info" role="status">{{ info }}</p>
            <div v-if="selected.dataset.kind === 'demo'" class="warning">虚构样例，仅验证计算流程。</div>
            <div v-if="report.uncertain.length" class="warning">
              历史档案日期存在分歧，按期号顺序回测。涉及 {{ report.uncertain.join('、') }}
            </div>
            <h3>每注平均命中{{ s.rule.front }}数</h3>
            <div class="metrics">
              <div>
                <small>策略</small><strong>{{ fmt(report.strategy.red) }}</strong>
              </div>
              <div>
                <small>随机均值</small><strong>{{ fmt(report.control.red) }}</strong>
              </div>
              <div>
                <small>差值</small
                ><strong>{{ report.delta > 0 ? '+' : '' }}{{ fmt(report.delta) }}</strong>
              </div>
            </div>
            <div class="compare" v-for="(r, i) in [report.strategy, report.control]" :key="i">
              <small>{{ i ? '随机' : '策略' }}</small>
              <div class="track"><i :style="{ width: (100 * r.red) / s.rule.count + '%' }" /></div>
              <small>{{ fmt(r.red) }} / {{ s.rule.count }}</small>
            </div>
            <p>
              随机对照模拟范围（2.5%–97.5%）为 {{ fmt(report.low) }} –
              {{ fmt(report.high) }}，模拟均值标准误
              {{ report.se === null ? '不可估计' : fmt(report.se) }}。
            </p>
            <p v-if="selected.config.repeats < 100" class="gold">
              对照轮数较少，分位数不稳定，建议使用 1,000 轮或更多。
            </p>
            <p>
              该范围描述固定历史上的随机波动。单次回测不足以认定策略有稳定优势，也不能推断未来中奖概率。
            </p>
            <div class="compare"><b>指标</b><b>策略</b><b>随机</b></div>
            <div class="compare">
              <span>{{ s.game === 'ssq' ? '蓝球命中率' : '后区均值' }}</span><span>{{
                backMetric(report.strategy.blue)
              }}</span
              ><span>{{ backMetric(report.control.blue) }}</span>
            </div>
            <div class="compare">
              <span>每期最佳{{ s.rule.front }}均值</span><span>{{ fmt(report.strategy.best) }}</span
              ><span>{{ fmt(report.control.best) }}</span>
            </div>
            <details>
              <summary>{{ s.game === 'ssq' ? '红蓝' : '前后区' }}联合分布与实验版本</summary>
              <div class="compare" v-for="(pair, i) in report.strategy.joint" :key="i">
                <span>{{ s.rule.front }} {{ i }} 个</span><span>{{ pair.join(' / ') }} 注</span
                ><span>{{ percent(pair.reduce((a, b) => a + b, 0) / report.strategy.tickets) }}</span>
              </div>
              <p>
                中列为策略{{ s.rule.back }}命中
                {{ s.game === 'dlt' ? '0 / 1 / 2' : '0 / 1' }} 个的注数，右列为该{{
                  s.rule.front
                }}命中数占比。引擎 {{ selected.engine }} · {{ selected.rng }} · 种子
                {{ selected.config.seed }} · 快照 {{ selected.hash }}
              </p>
            </details>
            <details v-if="selected.config.options">
              <summary>模型与筛选参数</summary>
              <code>{{ JSON.stringify(selected.config.options) }}</code>
            </details>
            <details v-if="comparisons.length > 1">
              <summary>同条件对比 · {{ comparisons.length }} 次实验</summary>
              <p>数据快照、区间、训练窗、注数、随机种子、对照轮数与用途相同。点击查看各次报告。</p>
              <div class="compare">
                <span>策略</span><span>{{ s.rule.front }}均值</span
                ><span>{{ s.game === 'ssq' ? '蓝球命中率' : '后区均值' }}</span>
              </div>
              <div class="compare" v-for="log in comparisons" :key="log.id">
                <button class="link" @click="view(log)">
                  {{ describe(strategies[log.config.strategy], s.game) }}</button><span>{{
                  fmt(log.metrics!.red)
                }}</span
                ><span>{{ backMetric(log.metrics!.blue) }}</span>
              </div>
            </details>
            <div class="flex">
              <button @click="download('json')"><Download />JSON 报告</button
              ><button @click="download('csv')"><Download />CSV 明细</button>
            </div>
          </section>
          <section class="card">
            <h2>逐期核对</h2>
            <details v-for="d in report.details.slice(0, limit)" :key="d.actual.issue">
              <summary>
                {{ d.actual.issue }} 期 · 最佳{{ s.rule.front }}
                {{ Math.max(...d.tickets.map((t) => t.red)) }} 个
              </summary>
              <p>
                训练 {{ d.start }} – {{ d.end }}<br />开奖 {{ d.actual.redBalls.map(pad).join(' ') }} +
                {{ backs(d.actual).map(pad).join(' ') }}<br />随机{{ s.rule.front }}均值
                {{ fmt(d.randomRed) }} · {{ s.rule.back }}均值
                {{ backMetric(d.randomBlue) }}
              </p>
              <div v-for="(t, i) in d.tickets" :key="i">
                {{ t.redBalls.map(pad).join(' ') }} + {{ backs(t).map(pad).join(' ') }} ·
                {{ s.rule.front }} {{ t.red }} {{ s.rule.back }}
                {{ t.blue }}
              </div>
            </details>
            <button v-if="report.total > limit" @click="limit += 25">更多期次</button>
          </section>
        </template>
        <section v-else-if="!busy" class="card">
          <h2>与随机选号对照</h2>
          <p>
            每期先从训练区间生成候选，再核对当期结果。随机基准在相同目标期内生成同样注数，重复整个区间。
          </p>
          <p>区间用途仅作标记。需要锁定参数和隔离测试数据时，请进入自动评估。</p>
          <p>当前参数使用完整数据集，不受首页筛选影响。离开页面或切换数据集将终止正在执行的任务。</p>
        </section>
        <section class="card">
          <h2><History />本机实验记录</h2>
          <p>快照与报告保存在当前浏览器，重放使用原始数据和参数。</p>
          <p v-if="!logs.length">还没有保存的实验。</p>
          <article v-for="log in logs" :key="log.id" class="row">
            <div>
              <b>{{ describe(strategies[log.config.strategy], s.game) }} · {{ log.dataset.name }}</b
              ><small
                >{{ log.config.start }} – {{ log.config.end }} ·
                {{ new Date(log.created).toLocaleString() }}</small
              ><small>{{ labels[log.state] }} · {{ log.completed }} 期 {{ log.reason }}</small>
            </div>
            <button v-if="log.state === 'completed'" :disabled="busy" @click="view(log)">查看报告</button
            ><button v-else :disabled="busy" @click="run(log)">重新运行</button>
          </article>
        </section>
      </div>
    </div>
  </div>
</template>
<style scoped lang="scss">
.workbench {
  display: grid;
  grid-template-columns: minmax(290px, 340px) minmax(0, 1fr);
  gap: var(--gap);
  align-items: start;
}
.parameters {
  margin: 0;
}
fieldset {
  padding: 0;
  margin: 0;
  border: none;
  min-width: 0;
}
.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
label {
  font-size: 13px;
  color: var(--muted);
  margin: 10px 0;
}
select,
input {
  width: 100%;
  color: var(--text);
}
.wide,
progress {
  width: 100%;
  accent-color: var(--mint);
}
.results {
  min-width: 0;
  display: grid;
  gap: var(--gap);
  overflow-wrap: anywhere;
}
.compare {
  display: grid;
  align-items: center;
  grid-template-columns: 1.45fr 1fr 1fr;
  min-height: 38px;
  font-size: 14px;
  gap: 8px;
}
.compare:has(.track) {
  grid-template-columns: auto 1fr auto;
}
.compare:nth-child(even) .track i {
  background: #68a6ff;
}
details,
article {
  padding: 10px 0;
  border-top: 1px solid var(--line);
  font-size: 14px;
}
summary {
  cursor: pointer;
  line-height: 2.8;
}
article small {
  display: block;
}
[role='status'] {
  color: var(--mint);
}
@media (max-width: 950px) {
  .workbench {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
