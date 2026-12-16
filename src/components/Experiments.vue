<script setup lang="ts">
import { gameApi } from '../data/api'
import { useRoute } from 'vue-router'
import { computed, onMounted, onBeforeUnmount, ref, nextTick } from 'vue'
import { rules, type Game } from '../domain'
import FeatureLab, { type Study, type FeatureSet } from './FeatureLab.vue'
interface Zone {
  study?: Study
  theoretical: { hits: number; brier: number }
  importance: { feature: string; delta: number }[]
  results: {
    name: string
    choice: string
    hits: number
    brier: number
    weight?: number
    picks: number[]
  }[]
}
interface Metric {
  name: string
  hits: number
  brier: number
}
interface Ranking extends Metric {
  recent: number
  count: number
}
interface Entry {
  run: number
  created: string
  cutoff: string
  locked: boolean
  target: string | null
  outcome: null | { eligible: boolean; front: Metric[]; back: Metric[] }
}
interface Research {
  runs: Entry[]
  total: number
  count: number
  excluded: number
  front: Ranking[]
  back: Ranking[]
}
interface Task {
  id: number
  task: string
  started: string
  finished: string | null
  state: string
  detail: string
}
interface Report {
  featureSet?: FeatureSet
  productionTrain?: string[]
  run: number
  hash: string
  version: string
  train: string[]
  validation: string[]
  test: string[]
  created: string
  front: Zone
  back: Zone
  features: string[]
}
interface State {
  enabled: boolean
  nextCheck: string
  latest: string
  status: { ml: string; sync: string; checked?: string }
  report: Report | null
}
const props = defineProps<{ game: Game; issue: string }>()
const state = ref<State>(),
  error = ref(''),
  side = ref<'front' | 'back'>('front')
function reload() {
  window.location.reload()
}
const url = gameApi(props.game)
const ledger = ref<Research>()
const tasks = ref<Task[]>([])
const latestTasks = computed(() =>
  tasks.value.filter((item, i, arr) => arr.findIndex((x) => x.task === item.task) === i),
)
const failures = computed(() =>
  latestTasks.value.filter((item) => ['失败', '中断'].includes(item.state)),
)
const selected = ref<Report>()
const report = computed(() => selected.value ?? state.value?.report)
const entry = computed(() => ledger.value?.runs.find((r) => r.run === report.value?.run))
const panel = useRoute().query.panel
const tab = ref(panel === 'features' ? '特征工程' : '历史测试')
if (panel === 'features' && useRoute().query.side === 'back') side.value = 'back'
const offset = ref(0)
const features = computed(() =>
  [...(report.value?.[side.value].importance ?? [])].sort((a, b) => b.delta - a.delta),
)
const scale = computed(() => Math.max(1e-12, ...features.value.map((f) => Math.abs(f.delta))))
const status = (r: Entry) =>
  !r.locked ? '仅复验' : !r.outcome ? '已锁定' : r.outcome.eligible ? '已核验' : '已排除'
let timer = 0,
  sequence = 0
async function read(path: string) {
  const response = await fetch(url + path, { cache: 'no-store' })
  if (!response.ok) throw Error('读取实验状态失败')
  return response.json()
}
async function choose(id: number) {
  const seq = ++sequence
  try {
    const data = await read('/research/' + id)
    if (seq === sequence) selected.value = data
  } catch (e) {
    error.value = (e as Error).message
  }
}
async function load(start = offset.value, page = false) {
  const seq = ++sequence
  try {
    const [next, history, events] = await Promise.all([
      read('/experiments'),
      read('/research?limit=10&offset=' + start),
      read('/tasks'),
    ])
    const archived = page && start ? await read('/research/' + history.runs[0].run) : undefined
    if (seq !== sequence) return
    tasks.value = events
    state.value = next
    ledger.value = history
    offset.value = start
    if (page) selected.value = archived
    if (error.value === '读取实验状态失败') error.value = ''
  } catch (e) {
    error.value = (e as Error).message
  }
}
onMounted(() => {
  void load().then(async () => {
    if (panel !== 'features' && panel !== 'tasks' && panel !== 'models') return
    await nextTick()
    const selector = panel === 'features' ? '.study' : panel === 'tasks' ? '.tasks' : '.model-center'
    document.querySelector(selector)?.scrollIntoView({ block: 'start' })
  })
  timer = window.setInterval(load, 15000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>
<template>
  <section class="card ml">
    <div class="row">
      <h2>智能模型研究中心</h2>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="state">
      <p>
        官方同步 · {{ state.status.sync }} {{ state.status.checked?.slice(0, 16).replace('T', ' ') }} ·
        {{
          state.enabled
            ? '下次计划 ' + state.nextCheck.slice(5, 16).replace('T', ' ') + ' 北京时间'
            : '定时任务已关闭'
        }}
        · {{ state.status.ml }}
      </p>
      <p v-if="failures.length" class="warning" role="status">
        需检查 {{ failures.map((t) => t.task + ' ' + t.state).join('、') }}，详情见任务中心。
      </p>
      <details class="tasks" :open="panel === 'tasks'">
        <summary>任务中心 · 最近 {{ tasks.length }} 条记录</summary>
        <p>北京时间 · 每 15 秒刷新。自动备份覆盖两个彩种。</p>
        <p v-if="!tasks.length">暂无任务记录</p>
        <div class="tasklist" tabindex="0" aria-label="任务执行记录">
          <div v-for="t in tasks" :key="t.id" class="taskrow">
            <time :title="t.finished ? '结束 ' + t.finished : '运行中'">{{
              t.started.slice(5, 19).replace('T', ' ')
            }}</time>
            <strong>{{ t.task }}</strong>
            <span :class="t.state === '完成' ? 'base' : 'warning'">{{ t.state }}</span>
            <small>{{ t.detail }}</small>
          </div>
        </div>
      </details>
      <a v-if="state.latest !== issue" class="link" href="" @click.prevent="reload"
        >有新开奖，刷新历史库</a
      >
      <template v-if="report && ledger">
        <p v-if="report.test[1] !== state.latest" class="warning">
          当前查看历史版本，截止期早于本地末期。
        </p>
        <div class="versions">
          <label
            >训练版本 · 共 {{ ledger.total }} 次
            <select
              :value="report.run"
              @change="choose(Number(($event.target as HTMLSelectElement).value))"
            >
              <option v-for="r in ledger.runs" :key="r.run" :value="r.run">
                #{{ r.run }} · {{ r.cutoff }} · {{ status(r) }}
              </option>
            </select>
          </label>
          <button v-if="offset" @click="load(offset - 10, true)">上一页</button>
          <button v-if="offset + 10 < ledger.total" @click="load(offset + 10, true)">下一页</button>
          <button v-if="selected" @click="load(0, true)">回到最新</button>
          <a class="link" :href="url + '/research/' + report.run" download="experiment.json"
            >导出 JSON</a
          >
        </div>
        <small
          >{{ report.created.slice(0, 19).replace('T', ' ') }} · {{ report.version }} · 数据指纹
          {{ report.hash.slice(0, 12) }}</small
        >
        <p>
          研究训练 {{ report.train.join('–') }} · 选参 {{ report.validation.join('–') }} · 测试
          {{ report.test.join('–') }}
        </p>
        <p v-if="report.productionTrain">
          预测重新拟合 {{ report.productionTrain.join('–') }} · 同分按号码升序
        </p>
        <p v-else>V5.0 历史版本 · 预测沿用研究模型</p>
        <p v-if="entry && !entry.locked" class="warning">
          该版本仅供复验，本期前瞻核验保留首次登记的预测。
        </p>
        <div class="seg">
          <button
            v-for="k in ['front', 'back'] as const"
            :key="k"
            :aria-pressed="side === k"
            @click="side = k"
          >
            {{ rules[game][k] }}
          </button>
        </div>
        <div class="tabs">
          <button
            v-for="t in ['历史测试', '特征工程', '特征与权重', '逐期登记', '前瞻排名']"
            :key="t"
            :aria-pressed="tab === t"
            @click="tab = t"
          >
            {{ t }}
          </button>
        </div>
        <template v-if="tab === '历史测试'">
          <div class="line"><small>模型</small><small>命中均值</small><small>Brier ↓</small></div>
          <div class="line base">
            <span>均匀基准</span><span>{{ report[side].theoretical.hits.toFixed(4) }}</span
            ><span>{{ report[side].theoretical.brier.toFixed(6) }}</span>
          </div>
          <div v-for="r in report[side].results" :key="r.name" class="line">
            <span
              >{{ r.name }}<small>{{ r.choice }}</small></span
            ><span>{{ r.hits.toFixed(4) }}</span
            ><span>{{ r.brier.toFixed(6) }}</span>
          </div>
          <p>
            每期仅用此前 30 期计算特征，按分数选取该区规定数量的号码。Brier
            为单号概率均方误差，越低越好。最近 200 期用于历史复验，不能据此确认未来优势。
          </p>
        </template>
        <template v-else-if="tab === '特征工程'">
          <p v-if="report.featureSet?.version === 'features-1'" class="warning">
            该早期实验的遗漏窗口有误，已停止展示。请查看 features-2 或更新版本。前瞻登记未使用此实验。
          </p>
          <FeatureLab
            v-else-if="report.featureSet && report[side].study"
            :key="report.run + side"
            :schema="report.featureSet"
            :study="report[side].study!"
            :cutoff="report.test[1]"
            :baseline="report[side].theoretical.brier"
          />
          <p v-else>该版本未记录扩展特征实验，请选择 V5.2 及以后的训练版本。</p>
        </template>
        <template v-else-if="tab === '特征与权重'">
          <h3>M14 验证集特征重要性</h3>
          <p>
            打乱单个特征后的 Brier 变化。正值越大，说明该特征对这次验证越有帮助。负值表示打乱后误差下降。
          </p>
          <div v-for="f in features" :key="f.feature" class="line">
            <span>{{ f.feature }}</span><i
              :class="{ negative: f.delta < 0 }"
              :style="{ width: (Math.abs(f.delta) / scale) * 100 + '%' }"
            ></i>
            <span>{{ f.delta.toFixed(7) }}</span>
          </div>
          <h3>M15 下期融合权重</h3>
          <p>按各模型此前 60 期的 Brier 分数逐期调整，误差越低，权重越高。</p>
          <div
            v-for="m in report[side].results.filter((m) => m.weight != null)"
            :key="m.name"
            class="line"
          >
            <span>{{ m.name }}</span><i :style="{ width: (m.weight ?? 0) * 100 + '%' }"></i
            ><span>{{ ((m.weight ?? 0) * 100).toFixed(2) }}%</span>
          </div>
        </template>
        <template v-else-if="tab === '逐期登记'">
          <h3>{{ report.test[1] }} 期之后的首期开奖 · {{ entry ? status(entry) : '历史记录' }}</h3>
          <p>每个截止期仅首版参与核验。开奖日期不晚于登记日期的记录排除。预测仅供研究。</p>
          <p v-if="entry?.target">核验期号 {{ entry.target }}</p>
          <div class="line"><small>模型</small><small>登记号码</small><small>命中数</small></div>
          <div v-for="m in report[side].results" :key="m.name" class="line">
            <span>{{ m.name }}</span><span>{{
              m.picks.map((n) => String(n).padStart(2, '0')).join(' ')
            }}</span>
            <span>{{
              entry?.outcome?.eligible
                ? entry.outcome[side].find((item) => item.name === m.name)?.hits
                : '—'
            }}</span>
          </div>
        </template>
        <template v-else>
          <h3>全部登记版本 · 已核验 {{ ledger.count }} 期</h3>
          <p>
            排除 {{ ledger.excluded }} 期。按累计 Brier 升序排列，均匀基准
            {{ report[side].theoretical.brier.toFixed(6) }}。最近窗口最多 30 期。
          </p>
          <p v-if="!ledger.count">等待符合条件的新开奖，历史测试不计入排名。</p>
          <template v-else>
            <div class="line"><small>模型 / 期均命中</small><small>累计</small><small>最近</small></div>
            <div v-for="m in ledger[side]" :key="m.name" class="line">
              <span
                >{{ m.name }}<small>{{ m.count }} 期 · {{ m.hits.toFixed(3) }}</small></span
              >
              <span>{{ m.brier.toFixed(6) }}</span><span>{{ m.recent.toFixed(6) }}</span>
            </div>
          </template>
        </template>
      </template>
    </template>
  </section>
</template>
<style scoped>
.tasks {
  margin: 12px 0;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 12px;
}
.tasks summary {
  cursor: pointer;
  font-weight: 600;
  font-size: 14px;
}
.tasklist {
  max-height: 286px;
  overflow: auto;
}
.taskrow {
  display: grid;
  grid-template-columns: 1.3fr 1fr auto;
  align-items: center;
  gap: 5px;
  font-size: 12px;
  border-bottom: 1px solid var(--line);
  padding: 10px 0;
}
.taskrow small {
  grid-column: 1/-1;
  overflow-wrap: anywhere;
}

.tabs,
.versions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin: 12px 0;
}
.versions select {
  display: block;
  margin-top: 5px;
}
.tabs button {
  font-size: 13px;
  padding: 6px 8px;
}
.tabs [aria-pressed='true'] {
  color: var(--mint);
  border-color: currentColor;
}
.line i {
  height: 7px;
  border-radius: 4px;
  background: var(--mint);
}
.line i.negative {
  background: #e99750;
}
.ml .seg {
  width: fit-content;
}
.line {
  display: grid;
  grid-template-columns: 1.5fr 1fr 1fr;
  align-items: center;
  text-align: right;
  font-size: 14px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.line > :first-child {
  text-align: left;
}
.line small {
  display: block;
}
.base {
  color: var(--mint);
}
</style>
