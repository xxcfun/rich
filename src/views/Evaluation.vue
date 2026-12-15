<script setup lang="ts">
import { computed, ref, shallowRef, onMounted, onBeforeUnmount, toRaw, watch } from 'vue'
import { ArrowLeft, Play, LockKeyhole, ChartNoAxesCombined, Download, History } from '@lucide/vue'
import { useData } from '../stores/data'
import { percent } from '../domain'
import {
  standard,
  methods,
  inspect,
  shanghaiDay,
  boundaries,
  expectation,
  auditCsv,
  type Selection,
  type Lock,
  type Outcome,
} from '../engine/evaluation'
import { historyList, register, saveOutcome, loadOutcome } from '../data/evaluations'
import { snapshot } from '../engine/backtest'
import { inspectProject } from '../data/projectPlan'
import { describe } from '../engine/models'
import dltRegistration from '../../docs/reports/dlt-forward-lock.json?raw'
import dltUrl from '../../docs/reports/dlt-forward-lock.json?url'
import registration from '../../docs/reports/forward-lock.json?raw'
import registrationUrl from '../../docs/reports/forward-lock.json?url'
const s = useData()
const dlt = s.game === 'dlt'
const fairMean = expectation(s.game)
const project: Lock = JSON.parse(dlt ? dltRegistration : registration)
const files = import.meta.glob<string>('../../docs/reports/*forward-outcome.json', {
  query: '?url',
  import: 'default',
  eager: true,
})
const projectOutput = files['../../docs/reports/' + (dlt ? 'dlt-' : '') + 'forward-outcome.json']
const tracking = computed(() => {
  if (s.current?.kind !== 'archive') return
  try {
    return { ...inspectProject(project, s.saved), error: '' }
  } catch (e) {
    return { error: (e as Error).message, collected: 0, ready: false }
  }
})
const grid = ref(standard(s.game)),
  windows = ref('30, 60, 100'),
  shorts = ref('5')
const plan = shallowRef<Lock>(),
  report = shallowRef<Outcome>(),
  logs = shallowRef<Awaited<ReturnType<typeof historyList>>>([])
const busy = ref(false),
  status = ref(''),
  progress = ref(0),
  error = ref(''),
  limit = ref(10)
const selection = computed(() => plan.value?.selection)
const fmt = (v: number) => v.toFixed(4)
const diff = (v: number) => (v > 0 ? '+' : '') + fmt(v)
const config = computed(() => ({
  ...grid.value,
  methods: [...grid.value.methods],
  windows: windows.value
    .trim()
    .split(/[ ,，]+/)
    .map(Number),
  shorts: shorts.value
    .trim()
    .split(/[ ,，]+/)
    .map(Number),
}))
const estimate = computed(() => {
  try {
    const { cut, first, min, candidates } = boundaries(s.saved.length, config.value)
    return { first, cut, min, count: candidates.length }
  } catch (e) {
    return { error: (e as Error).message }
  }
})
const forward = computed(() => grid.value.mode === 'future')
let cancel: (() => void) | undefined
let left = false
onBeforeUnmount(() => {
  left = true
  cancel?.()
})
function worker<T>(payload: unknown) {
  return new Promise<T>((resolve, reject) => {
    const w = new Worker(new URL('../workers/evaluation.ts', import.meta.url), { type: 'module' })
    function stop() {
      w.terminate()
      cancel = undefined
    }
    cancel = () => {
      stop()
      reject(Error('任务已取消。已锁定的实验可从记录继续。'))
    }
    w.onerror = () => {
      stop()
      reject(Error('评估线程发生错误'))
    }
    w.onmessage = ({ data }) => {
      if (data.done) {
        progress.value = data.done / data.total
        return
      }
      stop()
      if (data.error) reject(Error(data.error))
      else resolve(data.result)
    }
    w.postMessage(payload)
  })
}
async function refresh() {
  logs.value = await historyList(s.current!.id)
}
async function open(p: Lock) {
  plan.value = p
  const rows = s.saved
  const { start, end, collected, ready } = inspect(p, rows)
  const prior = await loadOutcome(p.id)
  if (left) return
  if (prior) {
    if (snapshot(rows.slice(0, end)) !== prior.hash)
      throw Error('历史库发生变化，报告无法与当前数据匹配')
    report.value = prior
    status.value = '已读取冻结报告'
    return
  }
  if (!ready) {
    status.value =
      '已收集 ' + collected + ' / ' + p.selection.grid.horizon + ' 期 · 收齐前不计算测试成绩'
    return
  }
  if (start >= end) throw Error('测试区间无效')
  status.value = '配置已锁定，正在逐期测试'
  progress.value = 0
  const result = await worker<Outcome>({ plan: p, rows: rows.slice(0, end) })
  if (left) return
  await saveOutcome(p, rows, result)
  report.value = result
  status.value = '已完成并保存'
}
async function execute(previous?: Lock) {
  if (busy.value) return
  busy.value = true
  report.value = plan.value = undefined
  error.value = ''
  limit.value = 10
  progress.value = 0
  try {
    if (previous) {
      await open(previous)
      return
    }
    status.value = '正在分段验证与选模'
    const g = structuredClone(toRaw(config.value))
    const rows = s.saved
    const { cut } = boundaries(rows.length, g)
    const frozen = await worker<Selection>({ grid: g, rows: rows.slice(0, cut) })
    if (left) return
    if (rows !== s.saved) throw Error('数据集已更新，请重试')
    const p = await register(frozen, s.current!, rows)
    if (!left) await open(p)
  } catch (e) {
    error.value = (e as Error).message
    status.value = ''
  } finally {
    busy.value = false
    await refresh().catch((e) => (error.value = e.message))
  }
}
async function resume() {
  if (busy.value || left) return
  try {
    await refresh()
    const active = logs.value.find((l) => !l.completed && l.plan.selection.grid.mode === 'future')
    if (active && !left) await execute(active.plan)
  } catch (e) {
    error.value = (e as Error).message
  }
}
onMounted(resume)
watch(
  () => s.saved,
  () => {
    cancel?.()
    report.value = plan.value = undefined
    void resume()
  },
)
function download(csv = false) {
  if (!plan.value) return
  const data = csv
    ? auditCsv(plan.value, report.value!.result)
    : JSON.stringify({ plan: plan.value, outcome: report.value }, null, 2)
  const url = URL.createObjectURL(new Blob([data], { type: csv ? 'text/csv' : 'application/json' }))
  const a = document.createElement('a')
  a.download = s.game + '-evaluation-' + plan.value.id.slice(0, 12) + (csv ? '.csv' : '.json')
  a.href = url
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
</script>
<template>
  <div class="stack evaluation">
    <div class="row">
      <RouterLink class="link" to="/lab"><ArrowLeft />实验室</RouterLink
      ><small>{{ s.current?.name }} · {{ s.saved.length }} 期</small
      ><RouterLink class="link" to="/lab/backtest">单策略回测</RouterLink>
    </div>
    <div class="layout">
      <form class="card settings" @submit.prevent="execute()">
        <h2><ChartNoAxesCombined />批量评估</h2>
        <fieldset :disabled="busy">
          <label
            >验证方式<select v-model="grid.mode">
              <option value="history">历史留出复验</option>
              <option value="future" :disabled="s.current?.kind !== 'archive'">
                前瞻登记 · 等待新开奖
              </option>
            </select></label
          >
          <p v-if="forward">
            仅限只读库。此处登记本机探索方案，与项目主方案分开保存。锁定后不可改参，仅统计上海时间登记日之后的新开奖。
          </p>
          <p v-else>自动留出末段。已查看过的历史只能用于复验，前瞻登记请切换到只读历史库。</p>
          <h3>参评模型</h3>
          <div class="pair">
            <label class="method" v-for="(name, key) in methods" :key="key"
              ><input type="checkbox" v-model="grid.methods" :value="key" />{{ key }}
              {{ describe(name, s.game) }}</label
            >
          </div>
          <label>训练窗口（期）<input required v-model="windows" placeholder="30, 60, 100" /></label>
          <label>短窗参数（期）<input required v-model="shorts" placeholder="5, 10" /></label>
          <small>多个数值用逗号分隔。短窗只展开 M03、M04、M07、M08，中窗固定 15 期。</small>
          <div class="pair">
            <label
              >验证段数<input required min="2" max="12" type="number" v-model.number="grid.folds"
            /></label>
            <label>每段期数<input required min="1" type="number" v-model.number="grid.size" /></label>
            <label
              >测试期数<input required min="1" max="2000" type="number" v-model.number="grid.horizon"
            /></label>
            <label
              >随机对照轮数<input
                required
                min="1"
                max="10000"
                type="number"
                v-model.number="grid.repeats"
            /></label>
          </div>
          <label>随机种子<input required maxlength="80" v-model.trim="grid.seed" /></label>
          <p v-if="estimate.error" role="alert">{{ estimate.error }}</p>
          <button class="primary" :disabled="!!estimate.error">
            <component :is="forward ? LockKeyhole : Play" />{{
              forward ? '选模并锁定前瞻方案' : '运行自动评估'
            }}
          </button>
        </fieldset>
      </form>
      <div class="stack output">
        <section class="card" v-if="estimate.count">
          <div class="row">
            <h2>时间划分</h2>
            <small>当前表单 · {{ estimate.count }} 组配置 · 每期 1 注</small>
          </div>
          <div class="timeline">
            <div>
              <small>初始历史</small><strong>{{ estimate.first }} 期</strong
              ><small>截至 {{ s.saved[estimate.first! - 1]?.issue }}</small>
            </div>
            <div>
              <small>逐期验证</small><strong>{{ grid.folds }} × {{ grid.size }} 期</strong
              ><small
                >{{ s.saved[estimate.first!]?.issue }} – {{ s.saved[estimate.cut! - 1]?.issue }}</small
              >
            </div>
            <div>
              <small>{{ forward ? '待开奖' : '留出测试' }}</small><strong>{{ grid.horizon }} 期</strong
              ><small>{{
                forward ? '登记日后开始' : s.saved[estimate.cut!]?.issue + ' – ' + s.saved.at(-1)?.issue
              }}</small>
            </div>
          </div>
          <p>
            各配置只使用目标期之前的固定长度历史。按验证段合计{{
              s.rule.front
            }}均值选出一组，平分时优先最差段均值更高者。测试中只滚动更新历史，不再选参。
          </p>
        </section>
        <section class="card" v-if="busy">
          <div class="row">
            {{ status }} · {{ Math.round(progress * 100) }}%<button @click="cancel?.()">取消</button>
          </div>
          <progress :value="progress" max="1" />
        </section>
        <div role="alert" v-if="error">{{ error }}</div>
        <template v-if="selection && plan && !busy">
          <section class="card">
            <div class="row">
              <h2>
                <LockKeyhole />{{ selection.grid.mode === 'future' ? '前瞻验证' : '历史复验' }} ·
                {{ selection.winner.strategy }}
                {{ describe(methods[selection.winner.strategy], s.game) }}
              </h2>
              <small>{{ status }}</small>
            </div>
            <p>
              训练窗 {{ selection.winner.window }} 期 · 验证截至 {{ selection.cutoff }} ·
              {{ selection.ranking.length }} 组取一 · 登记
              {{ new Date(plan.registered).toLocaleString() }}
            </p>
            <template v-if="report">
              <div class="metrics">
                <div>
                  <small>验证均值</small><strong>{{ fmt(selection.ranking[0].mean) }}</strong>
                </div>
                <div>
                  <small>测试均值</small><strong>{{ fmt(report.result.strategy.red) }}</strong>
                </div>
                <div>
                  <small>较理论均值</small><strong>{{ diff(report.effect) }}</strong>
                </div>
              </div>
              <p>
                {{ report.config.start }} – {{ report.config.end }} · {{ report.result.total }} 期，{{
                  dlt ? '后区平均命中数' : '蓝球命中率'
                }}
                {{
                  dlt ? fmt(report.result.strategy.blue) : percent(report.result.strategy.blue)
                }}（辅助指标）
              </p>
              <div
                class="bar"
                v-for="(v, k) in {
                  ['测试' + s.rule.front]: report.result.strategy.red,
                  理论基准: fairMean,
                  模拟对照: report.result.control.red,
                }"
                :key="k"
              >
                <span>{{ k }}</span>
                <div class="track"><i :style="{ width: (100 * v) / s.rule.count + '%' }" /></div>
                <b>{{ fmt(v) }}</b>
              </div>
              <p>
                公平独立开奖下的中央 95% 参考范围为 {{ fmt(report.low) }} –
                {{ fmt(report.high) }}。预设单侧上尾 p 值为
                {{ report.p < 0.0001 ? '小于 0.0001' : fmt(report.p) }}。模拟对照重复
                {{ report.config.repeats }} 轮。
              </p>
              <div class="warning" v-if="selection.grid.mode === 'history'">
                历史区间可能已被查看或反复使用。此结果仅供探索，不能证明独立样本外优势。
              </div>
              <p v-else>
                前瞻测试以本机登记为准，跳过登记日及之前补录的
                {{ report.skipped }} 期。结果仅针对这一方案，不保证未来表现。
              </p>
              <details>
                <summary>逐期审计 · {{ report.result.total }} 期</summary>
                <div
                  class="row"
                  v-for="r in report.result.details.slice(0, limit)"
                  :key="r.actual.issue"
                >
                  <span>{{ r.actual.issue }} 期</span><small>训练 {{ r.start }} – {{ r.end }}</small
                  ><span
                    >{{ s.rule.front }} {{ r.tickets[0].red }} {{ s.rule.back }}
                    {{ r.tickets[0].blue }}</span
                  >
                </div>
                <button v-if="limit < report.result.total" @click="limit += 30">更多期次</button>
              </details>
            </template>
            <details>
              <summary>锁定参数与校验摘要</summary>
              <p>
                引擎 {{ selection.engine }} · {{ selection.protocol }} · 每期 1 注 · 种子
                {{ selection.grid.seed }} · 目标 {{ selection.grid.horizon }} 期
              </p>
              <p>方案 {{ plan.id }}</p>
              <p>历史前缀 {{ selection.prefixHash }}</p>
              <code>{{ JSON.stringify(selection.winner.options) }}</code>
            </details>
            <div class="flex">
              <button @click="download()"><Download />导出 JSON</button
              ><button v-if="report" @click="download(true)">逐期 CSV</button>
            </div>
          </section>
          <section class="card">
            <h2>验证段排名</h2>
            <p>
              仅使用验证段，单元格为每注平均{{ s.rule.front }}命中数。标准差衡量分段波动。p
              值按同批全部配置做 Holm 校正。
            </p>
            <div class="scroll" tabindex="0">
              <table>
                <thead>
                  <tr>
                    <th>模型</th>
                    <th>训练窗</th>
                    <th>短窗</th>
                    <th>均值</th>
                    <th>标准差</th>
                    <th>校正 p</th>
                    <th v-for="i in selection.grid.folds" :key="i">段 {{ i }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(item, i) in selection.ranking" :key="i">
                    <th>{{ item.candidate.strategy }}</th>
                    <td>{{ item.candidate.window }}</td>
                    <td>
                      {{
                        ['M03', 'M04', 'M07', 'M08'].includes(item.candidate.strategy)
                          ? item.candidate.options.short
                          : '—'
                      }}
                    </td>
                    <td>{{ fmt(item.mean) }}</td>
                    <td>{{ fmt(item.sd) }}</td>
                    <td>{{ fmt(item.adjusted) }}</td>
                    <td v-for="f in item.folds" :key="f.start">{{ f.mean.toFixed(3) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <details>
              <summary>各段起止期号</summary>
              <p v-for="(f, i) in selection.ranking[0].folds" :key="f.start">
                第 {{ i + 1 }} 段 · {{ f.start }} – {{ f.end }}
              </p>
            </details>
          </section>
        </template>
        <section class="card" v-if="tracking">
          <div class="row">
            <h2><LockKeyhole />项目前瞻验证</h2>
            <strong v-if="!tracking.error"
              >{{ tracking.collected }} / {{ project.selection.grid.horizon }} 期</strong
            >
          </div>
          <p v-if="tracking.error" role="alert">{{ tracking.error }}</p>
          <template v-else>
            <p>
              主方案已锁定 {{ project.selection.winner.strategy }} · 训练窗
              {{ project.selection.winner.window }} 期。 仅统计
              {{ shanghaiDay(project.registered) }} 之后的开奖，随只读库更新进度。
            </p>
            <progress
              aria-label="项目前瞻样本进度"
              :value="tracking.collected"
              :max="project.selection.grid.horizon"
            />
            <p v-if="!tracking.ready">样本尚未收齐，暂无独立样本外结论。</p>
            <a
              v-else-if="projectOutput"
              class="link"
              :href="projectOutput"
              :download="dlt ? 'dlt-forward-outcome.json' : 'forward-outcome.json'"
              >下载项目报告</a
            >
            <p v-else>样本已收齐，等待项目报告随构建发布。</p>
            <details>
              <summary>主方案登记信息</summary>
              <p>历史截至 {{ project.selection.cutoff }} 期 · {{ project.selection.protocol }}</p>
              <p>方案 {{ project.id }}</p>
              <a
                class="link"
                :href="dlt ? dltUrl : registrationUrl"
                :download="dlt ? 'dlt-forward-lock.json' : 'forward-lock.json'"
                >下载登记文件</a
              >
            </details>
          </template>
        </section>
        <section class="card">
          <h2><History />本库实验记录</h2>
          <p>
            相同方案复用原记录。前瞻测试收齐后自动结算，历史库通过重新构建更新。切换数据集或离开页面会取消当前计算。
          </p>
          <article class="row" v-for="log in logs" :key="log.plan.id">
            <div>
              <b
                >{{ log.plan.selection.grid.mode === 'history' ? '历史复验' : '前瞻' }} ·
                {{ log.plan.selection.winner.strategy }} / {{ log.plan.selection.winner.window }} 期</b
              ><br /><small
                >{{ new Date(log.plan.registered).toLocaleString() }} ·
                {{ log.plan.selection.grid.horizon }} 期测试</small
              >
            </div>
            <button :disabled="busy" @click="execute(log.plan)">
              {{ log.completed ? '查看报告' : '检查进度' }}
            </button>
          </article>
        </section>
      </div>
    </div>
  </div>
</template>
<style scoped lang="scss">
.layout {
  display: grid;
  grid-template-columns: 350px minmax(0, 1fr);
  gap: var(--gap);
  align-items: start;
}
.settings {
  display: block;
  margin: 0;
}
fieldset {
  border: 0;
  padding: 0;
  min-width: 0;
  margin: 0;
}
.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 10px;
}
label {
  font-size: 13px;
  color: var(--muted);
  margin: 10px 0;
}
label.method {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  margin: 0;
  min-height: 44px;
  color: var(--text);
}
.method input {
  width: 16px;
  margin: 0;
  flex-shrink: 0;
}
input,
select,
.primary,
progress {
  width: 100%;
}
select,
input {
  color: var(--text);
}
progress {
  accent-color: var(--mint);
}
.output {
  min-width: 0;
  overflow-wrap: anywhere;
}
.timeline {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 15px;
}
.timeline div {
  padding: 13px;
  background: #0c1622;
  border-top: 3px solid #7e94ac;
}
.timeline div:nth-child(2) {
  border-color: #60abff;
}
.timeline div:last-child {
  border-color: var(--mint);
}
.timeline strong {
  display: block;
  margin-block: 6px;
  font-size: 18px;
}
.bar {
  display: grid;
  grid-template-columns: 75px 1fr 65px;
  align-items: center;
  gap: 10px;
  min-height: 35px;
  font-size: 14px;
}
.bar b {
  text-align: right;
}
summary {
  cursor: pointer;
  line-height: 3;
}
.scroll {
  overflow: auto;
  max-height: 410px;
}
td,
th {
  min-width: 68px;
  cursor: default;
}
tr:first-child td {
  color: var(--mint);
}
article {
  padding: 12px 0;
}
@media (max-width: 980px) {
  .layout {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 650px) {
  .timeline {
    grid-template-columns: 1fr;
  }
  .timeline div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    padding: 6px;
  }
  .timeline strong {
    font-size: 15px;
  }
}
</style>
