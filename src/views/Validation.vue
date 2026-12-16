<script setup lang="ts">
import { gameApi } from '../data/api'
import { computed, ref, onMounted, onBeforeUnmount } from 'vue'
import { useData } from '../stores/data'
import { hasService } from '../data/service'
import { rules } from '../domain'

type Bin = { lo: number; probability: number; observed: number; count: number }
type Metric = {
  name: string
  mean: number
  gain: number
  interval: number[]
  p: number
  adjusted: number
  quarters: number[]
  spread: number
  hits: number[]
  calibration?: { brier: number; ece: number; bins: Bin[] }
}
type Zone = {
  expected: number
  simulated: number
  randomRange: number[]
  baselineBrier: number
  models: Metric[]
}
type Score = { name: string; mean: number; recent: number; last100: number }
type Entry = {
  cutoff: string
  created: string
  run: number
  target: string | null
  outcome: null | { eligible: boolean; front: Record<string, number>; back: Record<string, number> }
}
interface Data {
  latest: string
  cutoffs: string[]
  running: boolean
  report: null | {
    front: Zone
    back: Zone
    issues: string[]
    created: string
    hash: string
    protocol: string
    validation: string[]
    train: string[]
  }
  forward: {
    count: number
    pending: number
    excluded: number
    records: Entry[]
    front: Score[]
    back: Score[]
  }
  locked: { name: string; front: number[]; back: number[] }[]
}
const s = useData()
const available = hasService && s.current?.kind === 'archive'
const data = ref<Data>(),
  error = ref(''),
  side = ref<'front' | 'back'>('front')
const tab = ref('统一回测'),
  selection = ref(''),
  which = ref(8),
  issue = ref(199),
  sort = ref('命中均值')
const url = gameApi(s.game) + '/validation'
const report = computed(() => data.value?.report)
const zone = computed(() => report.value?.[side.value])
const forward = computed(() => data.value?.forward)
const model = computed(() => zone.value?.models[which.value])
const cal = computed(() => model.value?.calibration)
const ranked = computed(() =>
  [...(zone.value?.models ?? [])].sort((a, b) =>
    sort.value === '模型编号'
      ? a.name.localeCompare(b.name)
      : sort.value === '分段波动'
        ? a.spread - b.spread
        : b.mean - a.mean,
  ),
)
const significant = computed(() => ranked.value.filter((m) => m.adjusted < 0.05).length)
const bins = computed(() => cal.value?.bins ?? [])
const max = computed(() =>
  Math.max(
    0.1,
    Math.ceil(Math.max(...bins.value.flatMap((b) => [b.probability, b.observed])) * 10) / 10,
  ),
)
const x = (value: number) => 40 + (240 * value) / max.value
const y = (value: number) => 254 - (240 * value) / max.value
const pct = (n: number) => (n * 100).toFixed(2) + '%'
const n3 = (n: number) => n.toFixed(3)
const interval = (a: number[]) => a.map(n3).join('–')
const pval = (n: number) => (n < 0.0001 ? '<0.0001' : n.toFixed(4))
let timer = 0,
  seq = 0
async function load() {
  if (!available) return
  const token = ++seq
  clearTimeout(timer)
  try {
    const response = await fetch(url + (selection.value ? '?cutoff=' + selection.value : ''), {
      cache: 'no-store',
    })
    if (!response.ok) throw Error()
    const result: Data = await response.json()
    if (token !== seq) return
    error.value = ''
    data.value = result
  } catch {
    error.value = '暂时无法读取报告，请检查后端或返回实验室查看任务记录。'
  } finally {
    if (token === seq)
      timer = window.setTimeout(load, data.value?.running || !report.value ? 5000 : 60000)
  }
}
function download(csv: boolean) {
  if (!report.value || !data.value) return
  const r = report.value
  const lines = [['期号', '分区', ...r.front.models.map((m) => m.name)].join(',')]
  if (csv)
    for (const [i, id] of r.issues.entries())
      for (const key of ['front', 'back'] as const)
        lines.push([id, rules[s.game][key], ...r[key].models.map((m) => m.hits[i])].join(','))
  const file = new Blob([csv ? '\ufeff' + lines.join('\n') : JSON.stringify(data.value, null, 2)], {
    type: csv ? 'text/csv;charset=utf-8' : 'application/json',
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = s.game + '-validation-' + r.issues.at(-1) + (csv ? '.csv' : '.json')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
onMounted(load)
onBeforeUnmount(() => {
  seq++
  clearTimeout(timer)
})
</script>
<template>
  <div class="validation">
    <section class="card">
      <div class="row">
        <RouterLink class="link" to="/lab">← 实验室</RouterLink><small>V5.4 · {{ s.rule.name }}</small>
      </div>
      <h2>统一回测与统计验证</h2>
      <p v-if="!available">请在 FastAPI 本机服务使用只读历史库。</p>
      <p v-else-if="error" role="alert">{{ error }}</p>
      <p v-else-if="!report" role="status">
        {{
          data?.running
            ? '正在计算 15 个模型的统计结果…'
            : '等待报告。可返回实验室同步官方开奖，完成后自动生成。'
        }}
      </p>
      <template v-if="report && data">
        <div class="actions">
          <div class="seg">
            <button
              v-for="k in ['front', 'back'] as const"
              :key="k"
              :aria-pressed="side === k"
              @click="side = k"
            >
              {{ rules[s.game][k] }}
            </button>
          </div>
          <select aria-label="历史报告截止期" v-model="selection" @change="load">
            <option value="">最新报告</option>
            <option v-for="id in data.cutoffs" :key="id" :value="id">截至 {{ id }}</option>
          </select>
          <button @click="download(false)">导出 JSON</button
          ><button @click="download(true)">逐期 CSV</button>
        </div>
        <p>历史测试 {{ report.issues[0] }}–{{ report.issues.at(-1) }} · 每模型每期 1 注 · 共 200 期</p>
        <p class="warning" v-if="report.issues.at(-1) !== data.latest">
          当前历史报告未覆盖最新期 {{ data.latest }}。
        </p>
        <div class="actions tabs">
          <button
            v-for="v in ['统一回测', '显著性', '稳定性', '概率校准', '逐期核对', '长期前瞻']"
            :key="v"
            :aria-pressed="tab === v"
            @click="tab = v"
          >
            {{ v }}
          </button>
        </div>
      </template>
    </section>
    <section v-if="zone && report && forward && data" class="card content">
      <template v-if="tab === '长期前瞻'">
        <h2>15 模型共同登记</h2>
        <p>
          全部历史版本 · 已核验 {{ forward.count }} 期 · 等待 {{ forward.pending }} 期 · 排除
          {{ forward.excluded }} 期
        </p>
        <p>
          仅计入共同登记日之后的首期开奖。同日开奖排除，不顺延。最近窗口不足时用已有样本，排名仅作跟踪。
        </p>
        <p v-if="!forward.count" class="empty">尚无合格的新开奖，历史回测不计入前瞻成绩。</p>
        <template v-else>
          <div class="grid">
            <small>模型</small><small>最近 30</small><small>最近 100</small><small>累计均值</small>
          </div>
          <div v-for="m in forward[side]" :key="m.name" class="grid">
            <span>{{ m.name }}</span
            ><span>{{ n3(m.recent) }}</span
            ><span>{{ n3(m.last100) }}</span
            ><span>{{ n3(m.mean) }}</span>
          </div>
        </template>
        <details open>
          <summary>最近登记</summary>
          <div v-for="r in forward.records.slice(-10).reverse()" :key="r.cutoff" class="pair">
            <span
              >截至 {{ r.cutoff
              }}<small>{{ r.created.slice(0, 19).replace('T', ' ') }} 北京时间</small></span
            >
            <span>{{
              r.outcome ? r.target + (r.outcome.eligible ? ' 已核验' : ' 已排除') : '待开奖'
            }}</span>
          </div>
        </details>
        <details>
          <summary>截至 {{ report.issues.at(-1) }} 期的锁定记录</summary>
          <div class="pair" v-for="p in data.locked" :key="p.name">
            <span>{{ p.name }}</span
            ><span>{{ p[side].map((n) => String(n).padStart(2, '0')).join(' ') }}</span>
          </div>
        </details>
      </template>
      <template v-else-if="tab === '概率校准' && cal">
        <div class="row">
          <h2>概率校准曲线</h2>
          <select v-model="which" aria-label="选择概率模型">
            <option v-for="(m, i) in zone.models.slice(8)" :key="m.name" :value="i + 8">
              {{ m.name }}
            </option>
          </select>
        </div>
        <p>
          Brier {{ cal.brier.toFixed(7) }} · 均匀基准 {{ zone.baselineBrier.toFixed(7) }} · 平均校准误差
          {{ pct(cal.ece) }}
        </p>
        <svg
          viewBox="0 0 314 299"
          role="img"
          aria-label="横轴平均预测概率，纵轴实际出现频率，虚线表示理想校准"
        >
          <g v-for="t in [0, 0.25, 0.5, 0.75, 1]" :key="t">
            <path :d="'M40 ' + y(t * max) + 'H280 M' + x(t * max) + ' 14V254'" stroke="var(--line)" />
            <text x="34" :y="y(t * max) + 4" text-anchor="end">{{ +(t * max * 100).toFixed(1) }}%</text>
            <text :x="x(t * max)" y="270" text-anchor="middle">{{ +(t * max * 100).toFixed(1) }}%</text>
          </g>
          <path d="M40 254L280 14" stroke="#94a8bf" stroke-dasharray="5 4" />
          <polyline
            :points="bins.map((b) => x(b.probability) + ',' + y(b.observed)).join(' ')"
            fill="none"
            stroke="var(--mint)"
            stroke-width="1.5"
          />
          <circle
            v-for="b in bins"
            :key="b.lo"
            :cx="x(b.probability)"
            :cy="y(b.observed)"
            :r="2 + Math.sqrt(b.count / 100)"
            fill="var(--mint)"
            opacity=".8"
          >
            <title>{{ pct(b.probability) }} → {{ pct(b.observed) }} · {{ b.count }} 个样本</title>
          </circle>
          <text x="160" y="293" text-anchor="middle">平均预测概率</text>
        </svg>
        <p>
          纵轴为实际出现频率。点越大样本越多，虚线表示理想校准。仅 M09–M15 提供逐号概率。分箱宽度为 1
          个百分点，稀疏分箱波动可能很大。
        </p>
        <div class="grid">
          <small>分箱下界</small><small>样本量</small><small>平均预测</small><small>实际频率</small>
        </div>
        <div v-for="b in bins" :key="b.lo" class="grid">
          <span>{{ b.lo }}%</span><span>{{ b.count }}</span
          ><span>{{ pct(b.probability) }}</span
          ><span>{{ pct(b.observed) }}</span>
        </div>
      </template>
      <template v-else-if="tab === '逐期核对'">
        <div class="actions">
          <button :disabled="issue === 0" @click="issue--">上一期</button>
          <select v-model="issue" aria-label="目标期号">
            <option v-for="(id, i) in report.issues" :key="id" :value="i">{{ id }}</option>
          </select>
          <button :disabled="issue === 199" @click="issue++">下一期</button>
        </div>
        <div class="pair" v-for="m in zone.models" :key="m.name">
          <span>{{ m.name }}</span
          ><strong>命中 {{ m.hits[issue] }} 个</strong>
        </div>
      </template>
      <template v-else>
        <div class="row">
          <h2>{{ tab }}</h2>
          <select v-model="sort" aria-label="模型排序">
            <option>命中均值</option>
            <option>模型编号</option>
            <option>分段波动</option>
          </select>
        </div>
        <div class="summary">
          <div>
            <small>随机期望</small><strong>{{ n3(zone.expected) }}</strong>
          </div>
          <div>
            <small>模拟均值</small><strong>{{ n3(zone.simulated) }}</strong>
          </div>
          <div>
            <small>校正后显著</small><strong>{{ significant }} / 15</strong>
          </div>
        </div>
        <p v-if="!significant">本区未发现优于均匀随机基准的显著证据。</p>
        <template v-if="tab === '统一回测'">
          <p>
            10,000 轮随机模拟的期均命中数中间 95% 范围为 {{ interval(zone.randomRange) }}。各模型的 95%
            区间采用 5,000 次循环分块 Bootstrap，每块 10 期，未做多重校正。
          </p>
          <div class="grid means">
            <small>模型</small><small>均值</small><small>较期望</small><small>95% 区间</small>
          </div>
          <div class="grid means" v-for="m in ranked" :key="m.name">
            <span>{{ m.name }}</span
            ><strong>{{ n3(m.mean) }}</strong
            ><span>{{ m.gain > 0 ? '+' : '' }}{{ n3(m.gain) }}</span
            ><span>{{ interval(m.interval) }}</span>
          </div>
        </template>
        <template v-else-if="tab === '显著性'">
          <p>
            检验命中总数是否高于均匀随机，使用单侧超几何分布卷积。每个彩种合并两区做 30 项 Holm
            校正，再对两个彩种做 Bonferroni 校正。阈值 0.05。
          </p>
          <div class="grid">
            <small>模型</small><small>原始 p</small><small>校正 p</small><small>结论</small>
          </div>
          <div class="grid" v-for="m in ranked" :key="m.name">
            <span>{{ m.name }}</span
            ><span>{{ pval(m.p) }}</span
            ><span>{{ pval(m.adjusted) }}</span
            ><span>{{ m.adjusted < 0.05 ? '显著' : '未显著' }}</span>
          </div>
        </template>
        <template v-else>
          <p>从早到晚分为四段，每段 50 期。比较期均命中数和四段的总体标准差。波动小不代表均值高。</p>
          <details>
            <summary>分段期号</summary>
            <p v-for="i in 4" :key="i">
              第 {{ i }} 段 · {{ report.issues[(i - 1) * 50] }}–{{ report.issues[i * 50 - 1] }}
            </p>
          </details>
          <div class="grid stability">
            <small>模型</small><small v-for="i in 4" :key="i">段 {{ i }}</small
            ><small>标准差</small>
          </div>
          <div v-for="m in ranked" :key="m.name" class="grid stability">
            <span :title="m.name">{{ m.name.slice(0, 3) }}</span
            ><span v-for="(v, i) in m.quarters" :key="i">{{ v.toFixed(2) }}</span
            ><strong>{{ n3(m.spread) }}</strong>
          </div>
        </template>
      </template>
      <details>
        <summary>研究口径与档案指纹</summary>
        <p>
          M01–M08 按此前 30 期滚动生成。M09–M15 使用基础六项，训练 {{ report.train.join('–') }}，选参
          {{ report.validation.join('–') }}，测试时冻结基础模型。M15 每期根据此前 60 期的误差更新权重。
        </p>
        <p>历史窗口已被多次查看，校正范围仅含本轮 60 项检验。历史结果不能证明未来优势。</p>
        <small>{{ report.protocol }} · SHA-256 {{ report.hash }}</small>
      </details>
    </section>
  </div>
</template>
<style scoped>
.validation {
  display: grid;
  gap: 16px;
  grid-template-columns: minmax(0, 1fr);
}
.actions,
.pair,
.summary {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 12px 0;
}
.actions button,
select {
  font-size: 13px;
  padding: 8px 10px;
}
.tabs [aria-pressed='true'] {
  background: var(--mint);
  color: var(--side);
}
.summary > div {
  flex: 1;
  padding: 12px;
  border-radius: 12px;
  background: var(--alt);
}
.summary strong {
  display: block;
  font-size: 21px;
  color: var(--mint);
}
.pair {
  justify-content: space-between;
}
.grid,
.pair {
  padding: 11px 0;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}
.grid {
  display: grid;
  align-items: center;
  grid-template-columns: 1.4fr repeat(3, 1fr);
  gap: 5px;
  text-align: right;
}
.grid > :first-child {
  text-align: left;
  overflow-wrap: anywhere;
}
.means {
  grid-template-columns: 1.5fr 0.8fr 0.9fr 1.6fr;
}
.stability {
  grid-template-columns: repeat(6, 1fr);
}
details {
  padding: 14px 0;
  overflow-wrap: anywhere;
}
summary {
  cursor: pointer;
}
small {
  display: block;
}
.empty {
  background: var(--alt);
  border-radius: 10px;
  padding: 18px;
}
svg {
  display: block;
  width: min(100%, 420px);
  margin: 0 auto;
}
svg text {
  font-size: 10px;
  fill: var(--muted);
}
@media (max-width: 520px) {
  .grid,
  .grid small,
  .summary small {
    font-size: 11px;
  }
  .grid {
    gap: 4px;
  }
  .means {
    grid-template-columns: minmax(0, 1fr) repeat(3, max-content);
  }
  .summary > div {
    padding: 9px;
  }
  .summary strong {
    font-size: 18px;
  }
}
</style>
