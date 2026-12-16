<script setup lang="ts">
import { gameApi } from '../data/api'
import { computed, ref, onBeforeUnmount, onMounted, watch } from 'vue'
import {
  Activity,
  ChartSpline,
  Medal,
  Layers,
  RefreshCw,
  FileText,
  Archive,
  ArrowUpRight,
} from '@lucide/vue'
import { useData } from '../stores/data'
import { rules } from '../domain'
import { hasService } from '../data/service'
import { read, downloadBrief, type Overview, type Brief, type Lock } from '../data/dashboard'
import Balls from '../components/Balls.vue'
import { useRoute } from 'vue-router'
import Diagnostics from '../components/Diagnostics.vue'
import HitTrend from '../components/HitTrend.vue'
const s = useData(),
  game = s.game,
  rule = rules[game]
const base = gameApi(game)
const data = ref<Overview>(),
  tab = ref(useRoute().query.panel === 'diagnostics' ? '研究诊断' : '总览'),
  side = ref<'front' | 'back'>('front'),
  index = ref(0),
  live = ref(false)
const busy = ref(false),
  error = ref(''),
  detailError = ref(''),
  period = ref(''),
  cutoff = ref(''),
  brief = ref<Brief>(),
  locked = ref<Lock[]>([])
const archiveMode = computed(() => s.current?.kind === 'archive')
const zone = computed(() => data.value?.history?.[side.value])
const chart = computed(() => zone.value?.models[index.value])
const records = computed(() => data.value?.forward.records.slice().reverse() ?? [])
const entry = computed(() => records.value.find((r) => r.cutoff === cutoff.value))
const alerts = computed(() => data.value?.tasks.filter((t) => ['失败', '中断'].includes(t.state)) ?? [])
const importance = computed(() =>
  [...(data.value?.features[side.value] ?? [])]
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 6),
)
const scale = computed(() => Math.max(1e-12, ...importance.value.map((f) => Math.abs(f.delta))))
const scores = computed(() => {
  const rows = zone.value?.models ?? []
  const forward = data.value?.forward[side.value] ?? []
  return rows
    .map((m) => {
      const f = forward.find((r) => r.name === m.name.slice(0, 3))
      const mean = live.value ? f?.mean : m.mean
      return {
        name: m.name,
        mean,
        delta: mean == null ? null : mean - zone.value!.expected,
        other: live.value ? f?.recent : m.adjusted,
      }
    })
    .filter((r) => r.mean != null)
    .sort((a, b) => b.mean! - a.mean!)
})
let timer = 0,
  disposed = false,
  request = 0
async function load() {
  if (busy.value || !hasService || !archiveMode.value) return
  clearTimeout(timer)
  busy.value = true
  try {
    const result = await read<Overview>(base + '/dashboard')
    if (disposed) return
    data.value = result
    error.value = ''
    if (!period.value || !result.periods.includes(period.value)) period.value = result.periods[0] ?? ''
    if (!entry.value) cutoff.value = records.value[0]?.cutoff ?? ''
    if (tab.value === '研究简报' || (tab.value === '预测归档' && !locked.value.length)) void detail()
  } catch {
    error.value = '暂时无法更新驾驶舱，请检查后端服务。'
  } finally {
    busy.value = false
    if (!disposed) timer = window.setTimeout(load, 30000)
  }
}
async function detail() {
  const id = ++request
  detailError.value = ''
  try {
    if (tab.value === '研究简报' && period.value) {
      if (brief.value?.period !== period.value) brief.value = undefined
      const result = await read<Brief>(base + '/briefings/' + period.value)
      if (id === request) brief.value = result
    } else if (tab.value === '预测归档' && cutoff.value) {
      locked.value = []
      const result = await read<{ locked: Lock[] }>(base + '/validation?cutoff=' + cutoff.value)
      if (id === request) locked.value = result.locked
    }
  } catch {
    if (id === request) detailError.value = '暂时无法读取详情，请重试。'
  }
}
watch([tab, period, cutoff], detail)
onMounted(load)
onBeforeUnmount(() => {
  disposed = true
  request++
  clearTimeout(timer)
})
</script>
<template>
  <div class="cockpit stack">
    <section v-if="!hasService || !archiveMode" class="card">
      <h2>研究驾驶舱</h2>
      <p>驾驶舱只读取 FastAPI 的双彩种历史库，不读取个人或演示数据。</p>
      <button v-if="hasService" @click="s.load(rule.archive, true)">切换到{{ rule.name }}历史库</button>
      <RouterLink v-else class="link" to="/home">返回数据概览</RouterLink>
    </section>
    <template v-else>
      <div class="row control">
        <div class="tabs">
          <button
            v-for="t in ['总览', '研究诊断', '预测归档', '研究简报', '任务监控']"
            :key="t"
            :aria-pressed="tab === t"
            @click="tab = t"
          >
            {{ t }}<span v-if="t === '任务监控' && alerts.length"> · {{ alerts.length }}</span>
          </button>
        </div>
        <button class="link" :disabled="busy" @click="load">
          <RefreshCw />{{ busy ? '正在更新' : (data?.created.slice(11, 19) ?? '') + ' 刷新' }}
        </button>
      </div>
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-if="detailError" role="alert">{{ detailError }}<button @click="detail">重试</button></p>
      <template v-if="data">
        <div class="split equal" v-if="tab === '总览'">
          <button
            v-for="a in data.archives"
            :key="a.game"
            class="card draw"
            :aria-pressed="a.game === game"
            :disabled="!!a.error"
            @click="a.game !== game && s.load(rules[a.game].archive, true)"
          >
            <span class="row"
              ><strong>{{ rules[a.game].name }}</strong
              ><small>{{ a.error || a.total.toLocaleString() + ' 期 · 档案校验通过' }}</small></span
            >
            <template v-if="!a.error"
              ><span class="period"
                >第 {{ a.latest.issue }} 期 <small>{{ a.latest.date }}</small></span
              ><Balls :draw="a.latest"
            /></template>
          </button>
        </div>
        <div v-if="data.warnings.length || alerts.length" class="warning">
          {{ data.warnings.join(' · ') }}
          <button v-if="alerts.length" class="link" @click="tab = '任务监控'">
            {{ alerts.length }} 项任务异常，查看记录
          </button>
        </div>
        <div v-if="data.diagnosis?.alerts && tab !== '研究诊断'" class="warning">
          <button class="link" @click="tab = '研究诊断'">
            {{ data.diagnosis.alerts }} 项模型变化提醒 · 查看诊断
          </button>
        </div>
        <Diagnostics
          v-if="tab === '研究诊断'"
          :game="game"
          :latest="data.archives[0].latest.issue"
          :refresh="data.created"
          v-model="side"
        />
        <template v-else-if="tab === '总览'">
          <div class="row strip">
            <div class="seg">
              <button
                v-for="k in ['front', 'back'] as const"
                :key="k"
                :aria-pressed="side === k"
                @click="side = k"
              >
                {{ rule[k] }}
              </button>
            </div>
            <RouterLink class="link" to="/lab/validation">统一统计验证 <ArrowUpRight /></RouterLink>
          </div>
          <div class="tiles">
            <button @click="tab = '预测归档'">
              <small>有效前瞻</small><strong>{{ data.forward.count }} 期</strong
              ><small>待开奖 {{ data.forward.pending }} 组</small>
            </button>
            <button @click="tab = '任务监控'">
              <small>下次同步</small><strong>{{ data.nextCheck?.slice(11, 16) ?? '已关闭' }}</strong
              ><small>北京时间</small>
            </button>
            <RouterLink to="/lab?panel=models"
              ><small>训练中心版本</small><strong>{{ data.versions }}</strong
              ><small>{{ data.active ? '当前 #' + data.active : '尚未启用' }}</small></RouterLink
            >
            <RouterLink to="/lab/validation"
              ><small>校正后显著</small
              ><strong>{{
                zone
                  ? zone.models.filter((m) => m.adjusted < 0.05).length + ' / ' + zone.models.length
                  : '待验证'
              }}</strong
              ><small>历史命中检验</small></RouterLink
            >
          </div>
          <p v-if="!data.history" class="notice">等待首次统一统计验证，请在任务监控中查看状态。</p>
          <template v-if="zone && chart && data.history">
            <div class="split">
              <section class="card">
                <div class="row">
                  <h2><ChartSpline />历史命中趋势</h2>
                  <select v-model="index" aria-label="趋势模型">
                    <option v-for="(m, i) in zone.models" :key="m.name" :value="i">{{ m.name }}</option>
                  </select>
                </div>
                <p>
                  {{ data.history.issues[0] }}–{{ data.history.issues.at(-1) }} · 每期一注 ·
                  {{ rule[side] }}滚动均值
                </p>
                <HitTrend
                  :issues="data.history.issues"
                  :hits="chart.hits"
                  :expected="zone.expected"
                  :name="chart.name"
                />
              </section>
              <section class="card">
                <div class="row">
                  <h2><Layers />特征贡献</h2>
                  <small>截至 {{ data.featureCutoff }}</small>
                </div>
                <p>M14 扩展模型 · 验证集置换后 Brier 变化，按绝对值排列。</p>
                <div v-for="f in importance" :key="f.feature" class="factor">
                  <span>{{ f.feature }}</span><span class="track"
                    ><i
                      :class="{ negative: f.delta < 0 }"
                      :style="{ width: (100 * Math.abs(f.delta)) / scale + '%' }"
                  /></span>
                  <span>{{ f.delta >= 0 ? '+' : '' }}{{ f.delta.toFixed(7) }}</span>
                </div>
                <p v-if="!importance.length">等待特征实验。</p>
                <small>绿色表示打乱后误差上升，橙色表示下降。</small>
                <RouterLink class="link" :to="{ path: '/lab', query: { panel: 'features', side } }"
                  >特征工程中心 <ArrowUpRight
                /></RouterLink>
              </section>
            </div>
            <section class="card">
              <div class="row">
                <h2><Medal />模型排行榜</h2>
                <div class="seg">
                  <button :aria-pressed="!live" @click="live = false">历史复验</button
                  ><button :aria-pressed="live" @click="live = true">真实前瞻</button>
                </div>
              </div>
              <p>
                {{
                  live ? '仅限共同登记后的 ' + data.forward.count + ' 期合格开奖' : '最近 200 期历史测试'
                }}
                · {{ rule[side] }}期均命中 · 随机期望 {{ zone.expected.toFixed(3) }}
              </p>
              <p v-if="!scores.length" class="notice">等待合格开奖，尚无真实前瞻排名。</p>
              <template v-else>
                <div class="score">
                  <small>模型</small><small>均值</small><small>较期望</small
                  ><small>{{ live ? '近 30 期' : '校正 p' }}</small>
                </div>
                <div class="score" v-for="r in scores" :key="r.name">
                  <span
                    ><b>{{ scores.findIndex((m) => m.mean === r.mean) + 1 }}</b> {{ r.name }}</span
                  ><strong>{{ r.mean?.toFixed(3) }}</strong
                  ><span>{{ (r.delta ?? 0) > 0 ? '+' : '' }}{{ r.delta?.toFixed(3) }}</span
                  ><span>{{ r.other?.toFixed(4) }}</span>
                </div>
              </template>
              <p>同分并列。历史排名仅作比较，不能证明未来预测优势。</p>
            </section>
          </template>
        </template>
        <section v-else-if="tab === '预测归档'" class="card">
          <div class="row">
            <h2><Archive />逐期预测归档</h2>
            <select v-if="records.length" v-model="cutoff" aria-label="登记截止期">
              <option v-for="r in records" :key="r.cutoff" :value="r.cutoff">
                {{ r.cutoff }} · {{ r.outcome ? (r.outcome.eligible ? '已核验' : '排除') : '待开奖' }}
              </option>
            </select>
          </div>
          <p>
            共 {{ records.length }} 组 · 有效 {{ data.forward.count }} 期 · 排除
            {{ data.forward.excluded }} 期 · 待开奖 {{ data.forward.pending }} 组
          </p>
          <template v-if="entry">
            <p>
              登记于 {{ entry.created.slice(0, 19).replace('T', ' ') }} 北京时间 ·
              {{ entry.target ? '目标 ' + entry.target + ' 期' : '等待下一期' }} · 同日开奖不计入成绩
            </p>
            <div v-for="m in locked" :key="m.name" class="row ticket-row">
              <strong>{{ m.name }}</strong>
              <Balls :draw="{ redBalls: m.front, blueBall: m.back[0], blueBall2: m.back[1] }" />
              <small v-if="entry.outcome?.eligible"
                >命中 {{ entry.outcome.front?.[m.name.slice(0, 3)] }} +
                {{ entry.outcome.back?.[m.name.slice(0, 3)] }}</small
              >
            </div>
          </template>
        </section>
        <section v-else-if="tab === '研究简报'" class="card">
          <div class="row">
            <h2><FileText />研究简报</h2>
            <select v-if="data.periods.length" v-model="period" aria-label="选择简报">
              <option v-for="p in data.periods" :key="p" :value="p">
                {{ p }} {{ p.length === 10 ? '日报' : '月报' }}
              </option>
            </select>
          </div>
          <p v-if="!period">暂无简报，等待同步任务完成。</p>
          <template v-if="brief">
            <div class="row">
              <small>截至 {{ brief.created.slice(0, 19).replace('T', ' ') }} 北京时间</small>
              <button @click="downloadBrief(brief, rule.name, rule.front, rule.back)">
                下载 Markdown
              </button>
            </div>
            <p v-if="brief.warnings.length" class="warning">{{ brief.warnings.join(' · ') }}</p>
            <p>
              本期共开奖 {{ brief.draws.length }} 期，登记 {{ brief.locked }} 组，核验
              {{ brief.evaluated }} 期，排除 {{ brief.excluded }} 期。
            </p>
            <p v-if="!brief.evaluated" class="notice">本期没有合格前瞻样本。</p>
            <div class="split equal">
              <div v-for="k in ['front', 'back'] as const" :key="k">
                <h3>{{ rule[k] }}</h3>
                <p v-if="brief.history[k]">
                  历史参考 {{ brief.test.join('–') }} · 最高均值 {{ brief.history[k]?.name }}
                  {{ brief.history[k]?.mean.toFixed(3) }} · 校正后显著
                  {{ brief.history[k]?.significant }} 项
                </p>
                <template v-if="brief.diagnosis">
                  <strong>截至 {{ brief.diagnosis.cutoff }} 期的研究诊断</strong>
                  <p v-for="line in brief.diagnosis[k]" :key="line">{{ line }}</p>
                </template>
                <div v-for="m in brief.scores[k]" :key="m.name" class="row">
                  <span>{{ m.name }}</span><span>前瞻期均命中 {{ m.mean.toFixed(3) }}</span>
                </div>
              </div>
            </div>
            <div v-for="d in brief.draws" :key="d.issue" class="row ticket-row">
              <span>{{ d.issue }} · {{ d.date }}</span
              ><Balls :draw="d" />
            </div>
          </template>
        </section>
        <section v-else class="card">
          <div class="row">
            <h2><Activity />任务监控</h2>
            <RouterLink to="/lab?panel=tasks" class="link">执行与日志 <ArrowUpRight /></RouterLink>
          </div>
          <p>
            每类任务仅展示最近一次执行。下次计划
            {{ data.nextCheck?.slice(0, 16).replace('T', ' ') ?? '已关闭' }} · 北京时间
          </p>
          <p v-if="data.training.status !== '空闲'">
            训练中心 {{ data.training.status }} · {{ data.training.label }}
          </p>
          <div class="task-row" v-for="t in data.tasks" :key="t.id">
            <div class="row">
              <strong>{{ t.task }}</strong><span :class="t.state === '完成' ? 'positive' : 'gold'">{{
                t.state
              }}</span>
            </div>
            <small>{{ t.started.slice(0, 19).replace('T', ' ') }} · {{ t.detail || '处理中' }}</small>
          </div>
          <p v-if="!data.tasks.length">暂无任务记录。</p>
        </section>
      </template>
    </template>
  </div>
</template>
<style scoped>
.tabs,
.strip,
.tiles {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.tabs button,
select {
  font-size: 13px;
  padding: 7px 12px;
}
.tabs [aria-pressed='true'] {
  color: var(--mint);
  border-color: var(--mint);
}
.draw {
  display: block;
  text-align: left;
  background: linear-gradient(120deg, #182b3b, var(--card));
  white-space: normal;
  width: 100%;
}
.draw[aria-pressed='true'] {
  border-color: #3e907f;
  background: linear-gradient(115deg, #15393a, #132432 75%);
}
.draw .row {
  min-height: 28px;
}
.draw strong {
  font-size: 18px;
}
.period {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 16px;
  margin: 12px 0;
}
.draw :deep(.ball) {
  --size: clamp(30px, 3vw, 43px);
}
.strip {
  justify-content: space-between;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--gap);
}
.tiles > * {
  display: grid;
  justify-content: start;
  text-align: left;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: 14px;
  padding: 16px 20px;
  gap: 4px;
}
.tiles strong {
  font-size: 23px;
}
.tiles > *:hover {
  border-color: var(--mint);
}
.factor,
.score {
  display: grid;
  gap: 10px;
  align-items: center;
  font-size: 13px;
  margin: 14px 0;
}
.factor {
  grid-template-columns: minmax(0, 1.35fr) 1fr auto;
}
.factor .track {
  height: 6px;
  border-radius: 6px;
  background: var(--alt);
}
.factor i {
  display: block;
  height: 100%;
  background: var(--mint);
  border-radius: 6px;
}
.factor .negative {
  background: #f6bd70;
}
.score {
  grid-template-columns: 1.8fr repeat(3, 1fr);
  text-align: right;
  margin: 0;
  padding: 10px 0;
}
.score,
.ticket-row,
.task-row {
  border-bottom: 1px solid var(--line);
}
.score > :first-child {
  text-align: left;
}
.score b {
  display: inline-block;
  color: var(--muted);
  width: 22px;
}
.positive,
.score strong {
  color: var(--mint);
}
.ticket-row,
.task-row {
  padding: 12px 0;
  gap: 10px;
  overflow-wrap: anywhere;
}
.task-row .row {
  min-height: 28px;
}
@media (max-width: 767px) {
  .tiles {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .tiles > * {
    padding: 12px;
  }
  .tabs {
    gap: 4px;
  }
  .tabs button {
    padding: 7px;
    font-size: 12px;
  }
  .score,
  .score small {
    font-size: 12px;
  }
  .score {
    gap: 4px;
    grid-template-columns: minmax(0, 1fr) repeat(3, 50px);
  }
  .score b {
    width: 15px;
  }
  .factor {
    font-size: 12px;
  }
  .cockpit :deep(.balls) {
    gap: 4px;
  }
  .cockpit :deep(.ball) {
    --size: clamp(25px, 8vw, 34px);
  }
}
</style>
