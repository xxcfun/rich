<script setup lang="ts">
import { gameApi } from '../data/api'
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { Activity, Download } from '@lucide/vue'
import { rules, type Game } from '../domain'
import { read } from '../data/dashboard'
interface Drift {
  before: number
  after: number
  change: number
  p: number
  adjusted: number
  alert: boolean
}
interface Model {
  name: string
  mean: number
  adjusted: number
  spread: number
  historical: Drift
  live: Drift | null
}
interface Zone {
  expected: number
  models: Model[]
  conclusions: string[]
  agreement: { k: number; matrix: number[][]; mean: number; identical: number; disjoint: number }
  tracking: {
    cutoffs: string[]
    values: { feature: string; delta: number; positive: number; series: number[] }[]
    groups: { group: string; delta: number }[]
  }
  similar: Record<
    number,
    { reference: string[]; matches: { first: string; last: string; similarity: number }[] }
  >
}
interface Report {
  created: string
  cutoff: string
  history: string[]
  liveRange: string[]
  count: number
  front: Zone
  back: Zone
  run: number
  hash: string
  protocol: string
}
interface State {
  latest: string
  report: Report | null
  cutoffs: string[]
}
const props = defineProps<{ game: Game; latest: string; refresh: string }>()
const side = defineModel<'front' | 'back'>({ required: true })
const tab = ref('表现诊断'),
  cutoff = ref(''),
  size = ref(30),
  source = ref<'historical' | 'live'>('historical'),
  focus = ref(0),
  feature = ref('')
const data = ref<State>(),
  error = ref(false)
const report = computed(() => data.value?.report)
const zone = computed(() => report.value?.[side.value])
const drift = computed(
  () =>
    zone.value?.models
      .map((m) => ({ name: m.name, values: m[source.value] }))
      .filter((m) => m.values)
      .sort((a, b) => a.values!.adjusted - b.values!.adjusted || a.values!.change - b.values!.change) ??
    [],
)
const range = computed(() =>
  source.value === 'historical' ? report.value?.history : report.value?.liveRange,
)
const ranked = computed(() => [...(zone.value?.models ?? [])].sort((a, b) => b.mean - a.mean))
const features = computed(() =>
  [...(zone.value?.tracking.values ?? [])].sort((a, b) => b.delta - a.delta),
)
const chosen = computed(
  () => features.value.find((v) => v.feature === feature.value) ?? features.value[0],
)
const pair = computed(
  () =>
    zone.value?.models
      .map((m, i) => ({ name: m.name, i, common: zone.value!.agreement.matrix[focus.value][i] }))
      .filter((m) => m.i !== focus.value)
      .sort((a, b) => b.common - a.common) ?? [],
)
const limit = computed(() =>
  Math.max(0.001, ...ranked.value.map((m) => Math.abs(m.mean - zone.value!.expected))),
)
const base = gameApi(props.game) + '/diagnostics'
let seq = 0
async function load() {
  const token = ++seq
  try {
    const response = await read<State>(base + (cutoff.value ? '?cutoff=' + cutoff.value : ''))
    if (token === seq) {
      data.value = response
      error.value = false
    }
  } catch {
    if (token === seq) error.value = true
  }
}
watch([cutoff, () => props.refresh], load, { immediate: true })
onBeforeUnmount(() => seq++)
function diff(v: number, prec = 3) {
  return (v > 0 ? '+' : '') + v.toFixed(prec)
}
const pct = (x: number) => (x * 100).toFixed(1) + '%'
</script>
<template>
  <section class="card diagnostics">
    <div class="row">
      <h2><Activity />研究与诊断中心</h2>
      <div class="actions">
        <select aria-label="诊断截止期" v-model="cutoff">
          <option value="">最新诊断</option>
          <option v-for="c in data?.cutoffs" :key="c" :value="c">{{ c }}</option>
        </select>
        <a
          v-if="report"
          class="link"
          :download="game + '-diagnostics-' + report.cutoff + '.json'"
          :href="base + '?cutoff=' + report.cutoff"
          ><Download />导出 JSON</a
        >
      </div>
    </div>
    <p v-if="error" role="alert">诊断读取失败，请检查后端。<button @click="load">重试</button></p>
    <p v-else-if="!report || !zone">
      {{ data ? '等待统一回测、特征实验及首次诊断完成。' : '读取诊断报告…' }}
    </p>
    <template v-else>
      <div class="row">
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
        <small
          >{{ report.cutoff }} 期 · {{ report.created.slice(0, 16).replace('T', ' ') }} 北京时间</small
        >
      </div>
      <p v-if="report.cutoff !== latest" class="warning">当前诊断截止期早于本地末期 {{ latest }}。</p>
      <div class="summary-box">
        <h3>统计结论</h3>
        <p v-for="line in zone.conclusions" :key="line">{{ line }}</p>
      </div>
      <div class="actions modes">
        <button
          v-for="name in ['表现诊断', '漂移监控', '特征追踪', '相似区间', '模型分歧']"
          :key="name"
          :aria-pressed="tab === name"
          @click="tab = name"
        >
          {{ name }}
        </button>
      </div>
      <template v-if="tab === '表现诊断'">
        <p>
          最近 200 期，每区每期一注。条形以随机期望
          {{ zone.expected.toFixed(4) }} 为中心，绿色为正差，橙色为负差。波动为四个 50
          期分段均值的标准差。
        </p>
        <div class="line">
          <small>模型 / 期均命中</small><small>较随机期望</small><small>波动</small><small>校正 p</small>
        </div>
        <div v-for="m in ranked" :key="m.name" class="line">
          <span
            >{{ m.name }}<small>{{ m.mean.toFixed(3) }}</small></span
          >
          <div>
            <div class="balance">
              <i
                :class="{ neg: m.mean < zone.expected }"
                :style="{ width: (50 * Math.abs(m.mean - zone.expected)) / limit + '%' }"
              />
            </div>
            {{ diff(m.mean - zone.expected) }}
          </div>
          <span>{{ m.spread.toFixed(3) }}</span><span>{{ m.adjusted.toFixed(4) }}</span>
        </div>
        <RouterLink to="/lab/validation" class="link">查看统一统计验证</RouterLink>
      </template>
      <template v-else-if="tab === '漂移监控'">
        <div class="seg">
          <button :aria-pressed="source === 'historical'" @click="source = 'historical'">历史复验</button
          ><button :aria-pressed="source === 'live'" @click="source = 'live'">真实前瞻</button>
        </div>
        <p v-if="!drift.length" class="notice">
          有效前瞻 {{ report.count }} / 60 期，样本不足，暂不判断变化。
        </p>
        <template v-else>
          <p v-if="range">前段 {{ range[0] }}–{{ range[1] }} · 后段 {{ range[2] }}–{{ range[3] }}</p>
          <div class="line">
            <small>模型</small><small>前段 / 后段</small><small>变化</small><small>校正 p</small>
          </div>
          <div v-for="m in drift" :key="m.name" class="line">
            <span>{{ m.name }}<small v-if="m.values!.alert" class="gold">变化提醒</small></span>
            <span
              >{{ m.values!.before.toFixed(3) }}<small>{{ m.values!.after.toFixed(3) }}</small></span
            >
            <span>{{ diff(m.values!.change) }}</span><span>{{ m.values!.adjusted.toFixed(4) }}</span>
          </div>
        </template>
        <p>
          双侧检验两段命中总数之差。每彩种、每来源合并两区做 Holm 校正，再对两个彩种和两种来源做
          Bonferroni 校正。校正 p 小于 0.05 时提醒。反复查看不同截止期仍可能产生偶然提醒。
        </p>
      </template>
      <template v-else-if="tab === '特征追踪'">
        <p>
          最近 {{ zone.tracking.cutoffs.length }} 个同版本截止期 · M14 验证集单列置换。正值表示打乱后
          Brier 上升。相邻窗口重叠，正值次数只作描述。
        </p>
        <select aria-label="追踪特征" v-model="feature">
          <option value="">本期最大增量</option>
          <option v-for="f in features" :key="f.feature">{{ f.feature }}</option>
        </select>
        <div v-if="chosen" class="summary-box">
          <strong>{{ chosen.feature }}</strong>
          <p v-if="chosen.series.length === 1">仅有一个截止期，暂无法判断趋势。</p>
          <div v-for="(v, i) in chosen.series" :key="i" class="row">
            <span>{{ zone.tracking.cutoffs[i] }}</span
            ><strong>{{ diff(v, 8) }}</strong>
          </div>
        </div>
        <details>
          <summary>分组消融 · 固定逻辑回归</summary>
          <p>移除该组后重新训练，差值为移除后的验证误差减全量误差。</p>
          <div class="row" v-for="g in zone.tracking.groups" :key="g.group">
            <span>{{ g.group }}</span
            ><span>{{ diff(g.delta, 8) }}</span>
          </div>
        </details>
        <div class="line trio"><small>特征</small><small>本期增量</small><small>正值次数</small></div>
        <button
          v-for="f in features"
          :key="f.feature"
          class="line trio"
          :aria-pressed="chosen?.feature === f.feature"
          @click="feature = f.feature"
        >
          <span>{{ f.feature }}</span><span>{{ diff(f.delta, 8) }}</span
          ><span>{{ f.positive }} / {{ f.series.length }}</span>
        </button>
      </template>
      <template v-else-if="tab === '相似区间'">
        <div class="seg">
          <button v-for="n in [10, 30, 50]" :key="n" :aria-pressed="size === n" @click="size = n">
            {{ n }} 期
          </button>
        </div>
        <p>
          参考段 {{ zone.similar[size].reference.join('–') }}。按各号码出现次数占比计算相似度，取 1
          减总变差距离。区间互不重叠，同分优先较早区间。
        </p>
        <div class="row" v-for="m in zone.similar[size].matches" :key="m.first">
          <span>{{ m.first }}–{{ m.last }}</span
          ><span class="bar"><i :style="{ width: pct(m.similarity) }" /></span
          ><strong>{{ pct(m.similarity) }}</strong>
        </div>
        <p>仅比较分布，不比较开奖顺序。全库中筛出的相似区间不能用来推断下一期结果。</p>
      </template>
      <template v-else>
        <p>
          使用截至 {{ report.cutoff }} 期登记的下一期预测。105 对模型的平均重合率为
          {{ pct(zone.agreement.mean) }}。重合率为共有号码数除以该区选号数。
        </p>
        <div class="heat" aria-label="15 个模型的号码重合矩阵">
          <div v-for="(row, i) in zone.agreement.matrix" :key="i" class="heat-row">
            <button
              :aria-label="'选择 ' + zone.models[i].name"
              :aria-pressed="i === focus"
              @click="focus = i"
            >
              {{ zone.models[i].name.slice(0, 3) }}
            </button>
            <span
              v-for="(v, j) in row"
              :key="j"
              :title="zone.models[i].name + ' / ' + zone.models[j].name + ' · ' + v + ' 个'"
              :style="{
                background:
                  i === j ? '#314154' : 'rgba(80,225,186,' + (0.05 + (0.9 * v) / zone.agreement.k) + ')',
              }"
            ></span>
          </div>
        </div>
        <p>横纵均按 M01 至 M15 排列。绿色越亮，重合越多。灰色为模型自身。</p>
        <select aria-label="对比模型" v-model="focus">
          <option v-for="(m, i) in zone.models" :key="m.name" :value="i">{{ m.name }}</option>
        </select>
        <div class="row partner" v-for="m in pair" :key="m.name">
          <span>{{ m.name }}</span
          ><span
            >{{ m.common }} / {{ zone.agreement.k }} 个 · {{ pct(m.common / zone.agreement.k) }}</span
          >
        </div>
      </template>
      <small class="foot"
        >{{ report.protocol }} · 训练记录 #{{ report.run }} · 数据摘要 {{ report.hash.slice(0, 12) }} ·
        历史诊断不代表未来效果</small
      >
    </template>
  </section>
</template>
<style scoped>
.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.modes {
  margin: 16px 0;
}
.actions button,
select {
  font-size: 13px;
  padding: 7px 10px;
}
.modes [aria-pressed='true'] {
  border-color: var(--mint);
  color: var(--mint);
}
.seg {
  width: fit-content;
}
.summary-box {
  padding: 16px;
  border-radius: 12px;
  background: linear-gradient(115deg, #15393a, #132432);
  margin: 14px 0;
}
.summary-box h3 {
  color: var(--mint);
}
.summary-box p {
  margin: 5px 0;
  color: #d2dfea;
}
.line {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) 1fr 0.75fr 0.8fr;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  text-align: right;
  border-bottom: 1px solid var(--line);
  padding: 10px 0;
}
.line > :first-child {
  text-align: left;
  overflow-wrap: anywhere;
}
.line small {
  display: block;
  font-size: 12px;
}
.trio {
  grid-template-columns: minmax(0, 1.6fr) 1fr 0.8fr;
}
button.trio {
  background: transparent;
  width: 100%;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
}
button.trio[aria-pressed='true'] {
  color: var(--mint);
  background: var(--alt);
}
.balance {
  height: 8px;
  position: relative;
  background: var(--alt);
  margin-bottom: 4px;
}
.balance:after {
  content: '';
  position: absolute;
  left: 50%;
  height: 100%;
  border-left: 1px solid var(--muted);
}
.balance i,
.bar i {
  display: block;
  background: var(--mint);
  height: 100%;
  border-radius: 3px;
}
.balance i {
  position: absolute;
  left: 50%;
}
.balance .neg {
  left: auto;
  right: 50%;
  background: #f6bd70;
}
.bar {
  flex: 1;
  min-width: 20px;
  background: var(--alt);
  height: 8px;
}
.heat {
  max-width: 560px;
  margin: 14px auto;
}
.heat-row {
  display: grid;
  gap: 2px;
  grid-template-columns: 40px repeat(15, 1fr);
  margin-bottom: 2px;
}
.heat-row button {
  padding: 0;
  font-size: 12px;
  min-height: 24px;
  border: 0;
  border-radius: 4px;
}
.heat-row button[aria-pressed='true'] {
  color: var(--mint);
}
.heat-row span {
  border-radius: 2px;
}
.partner,
summary,
.row {
  font-size: 13px;
}
summary {
  padding: 10px 0;
  cursor: pointer;
}
.foot {
  display: block;
  margin-top: 16px;
}
@media (max-width: 480px) {
  .line,
  .line small {
    font-size: 11px;
    gap: 4px;
  }
  .line {
    grid-template-columns: minmax(0, 1fr) 58px 48px 49px;
  }
  .trio {
    grid-template-columns: minmax(0, 1fr) 82px 52px;
  }
  .modes button {
    font-size: 12px;
    padding: 6px;
  }
}
</style>
