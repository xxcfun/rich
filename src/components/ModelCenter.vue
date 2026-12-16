<script setup lang="ts">
import { gameApi } from '../data/api'
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { rules, type Game } from '../domain'
type Version = { id: number; cutoff: string; created: string }
type Pick = { name: string; picks: number[] }
type Output = { cutoff: string; front: Pick[]; back: Pick[] }
type Trial = { name: string; param: string; mean: number; folds: number[] }
type Zone = {
  group: string
  features: string[]
  baseline: number
  screening: { group: string; mean: number }[]
  metrics: (Trial & { brier: number; hits: number })[]
  search: Trial[]
}
interface Model {
  id: number
  strategy: string
  test: string[]
  hash: string
  sha256: string
  size: number
  folds: { train: string[]; validation: string[] }[]
  environment: { python: string; platform: string; packages: Record<string, string>; seed: number }
  front: Zone
  back: Zone
}
interface Center {
  versions: Version[]
  active: number | null
  busy: boolean
  latest: string
  output: Output | null
  task: { status: string; percent: number; label: string }
}
const props = defineProps<{ game: Game }>()
const base = gameApi(props.game) + '/models'
const center = ref<Center>(),
  model = ref<Model>(),
  other = ref<Model>()
const left = ref(0),
  right = ref(0),
  side = ref<'front' | 'back'>('front')
const error = ref(''),
  active = ref(false)
const zone = computed(() => model.value?.[side.value])
const running = computed(() => ['训练中', '取消中', '保存中'].includes(center.value?.task.status ?? ''))
const match = computed(() => !!other.value && model.value?.hash === other.value.hash)
let timer = 0,
  sequence = 0,
  closed = false
async function request(path = '') {
  const response = await fetch(base + path, { cache: 'no-store' })
  if (!response.ok) throw Error((await response.json()).detail || '训练中心请求失败')
  return response.json()
}
async function load(reset = false) {
  const seq = ++sequence
  clearTimeout(timer)
  try {
    const data: Center = await request()
    if (closed || seq !== sequence) return
    if (reset || !left.value || data.versions[0]?.id !== center.value?.versions[0]?.id) {
      left.value = data.versions[0]?.id || 0
      right.value = data.versions[1]?.id || 0
    }
    center.value = data
    if (left.value !== model.value?.id || right.value !== (other.value?.id ?? 0)) {
      const [a, b] = await Promise.all([
        left.value ? request('/' + left.value) : undefined,
        right.value ? request('/' + right.value) : undefined,
      ])
      if (seq !== sequence || closed) return
      model.value = a
      other.value = b
    }
    if (error.value === '无法读取模型库') error.value = ''
  } catch {
    error.value = '无法读取模型库'
  } finally {
    if (!closed && seq === sequence)
      timer = window.setTimeout(() => load(), running.value || center.value?.busy ? 1000 : 12000)
  }
}
function choose() {
  if (left.value === right.value) right.value = 0
  void load()
}
onMounted(() => void load())
onBeforeUnmount(() => {
  closed = true
  clearTimeout(timer)
})
</script>
<template>
  <section class="card model-center">
    <div class="row">
      <h2>模型训练中心</h2>
      <small>V5.3 · {{ center?.versions.length ?? 0 }} 个模型版本</small>
    </div>
    <p>按时间顺序做三轮验证，保留最近 200 期作历史测试。训练和切换仅影响本中心，前瞻登记保持原方案。</p>
    <p v-if="error" role="alert">{{ error }}</p>
    <template v-if="center">
      <p v-if="center.task.status !== '空闲'" role="status">
        {{ center.task.status }} · {{ center.task.label }} {{ running ? center.task.percent + '%' : '' }}
      </p>
      <progress v-if="running" :value="center.task.percent" max="100" aria-label="模型训练进度" />
      <p v-if="!center.versions.length">完成首轮训练后可查看模型参数、比较版本和载入复算。</p>
      <template v-if="model && zone && center.versions.length">
        <div class="actions">
          <label
            >查看版本<select v-model="left" aria-label="查看模型版本" @change="choose">
              <option v-for="v in center.versions" :key="v.id" :value="v.id">
                #{{ v.id }} · {{ v.cutoff }}{{ v.id === center.active ? ' · 当前' : '' }}
              </option>
            </select></label
          >
          <label
            >比较版本<select v-model="right" aria-label="对照模型版本" @change="choose">
              <option :value="0">不比较</option>
              <option
                v-for="v in center.versions.filter((v) => v.id !== left)"
                :key="v.id"
                :value="v.id"
              >
                #{{ v.id }} · {{ v.cutoff }}
              </option>
            </select></label
          >
        </div>
        <div class="actions">
          <div class="seg">
            <button
              v-for="key in ['front', 'back'] as const"
              :key="key"
              :aria-pressed="side === key"
              @click="side = key"
            >
              {{ rules[game][key] }}
            </button>
          </div>
          <button :aria-expanded="active" @click="active = !active">
            当前模型 #{{ center.active }} · {{ active ? '收起' : '查看' }}输出
          </button>
        </div>
        <div v-if="active && center.output" class="output">
          <p>当前模型 #{{ center.active }} · 数据截至 {{ center.output.cutoff }} 期 · 仅供研究</p>
          <p v-if="center.latest !== center.output.cutoff" class="warning">
            已有新开奖，请选择当前模型并重新载入复算。
          </p>
          <div v-for="m in center.output[side]" :key="m.name" class="pair">
            <span>{{ m.name }}</span><span>{{
              m.picks.map((n) => String(n).padStart(2, '0')).join(' ')
            }}</span>
          </div>
        </div>
        <p>
          #{{ model.id }} {{ zone.group }} · {{ zone.features.length }} 项特征 · 测试
          {{ model.test.join('–') }}
        </p>
        <p v-if="other">
          #{{ other.id }} {{ other[side].group }} · {{ other[side].features.length }} 项特征 · 测试
          {{ other.test.join('–') }}
        </p>
        <p v-if="other && !match" class="warning">两版数据指纹不同，分数不宜直接比较。</p>
        <div class="metric">
          <small>模型 / 参数</small><small>验证均值</small><small>#{{ model.id }} 测试</small
          ><small>{{ other ? '#' + other.id + ' 测试' : '期均命中' }}</small>
        </div>
        <div v-for="(m, i) in zone.metrics" :key="m.name" class="metric">
          <span
            >{{ m.name }}<small>{{ m.param }}</small></span
          ><span>{{ m.mean.toFixed(6) }}</span>
          <span :class="{ better: match && other && m.brier < other[side].metrics[i].brier }">{{
            m.brier.toFixed(6)
          }}</span>
          <span>{{ other ? other[side].metrics[i].brier.toFixed(6) : m.hits.toFixed(3) }}</span>
        </div>
        <p>
          Brier 越低越好 · 均匀基准
          {{ zone.baseline.toFixed(6) }}。绿色表示低于同档案对照版，历史差异不能证明未来优势。
        </p>
        <details>
          <summary>滚动验证与参数搜索</summary>
          <p v-for="(fold, i) in model.folds" :key="i">
            第 {{ i + 1 }} 轮 · 训练 {{ fold.train.join('–') }} · 验证 {{ fold.validation.join('–') }}
          </p>
          <div class="metric">
            <small>候选</small><small>第一轮</small><small>第二轮</small><small>第三轮</small>
          </div>
          <div v-for="m in zone.search" :key="m.name + m.param" class="metric">
            <span
              >{{ m.name }}<small>{{ m.param }}</small></span
            ><span v-for="(f, i) in m.folds" :key="i">{{ f.toFixed(6) }}</span>
          </div>
        </details>
        <details>
          <summary>特征筛选与输入</summary>
          <p>固定逻辑回归比较各组合的三轮平均 Brier，再对胜出组合搜索模型参数。</p>
          <div
            v-for="s in zone.screening"
            :key="s.group"
            :class="['pair', { better: s.group === zone.group }]"
          >
            <span>{{ s.group }}</span><span>{{ s.mean.toFixed(8) }}</span>
          </div>
          <p>{{ zone.features.join('、') }}</p>
        </details>
        <details>
          <summary>模型文件与训练环境</summary>
          <p>
            Python {{ model.environment.python }} · {{ model.environment.platform }} · 随机种子
            {{ model.environment.seed }}
          </p>
          <div v-for="(v, k) in model.environment.packages" :key="k" class="pair">
            <span>{{ k }}</span><span>{{ v }}</span>
          </div>
          <p>模型文件 {{ (model.size / 1024).toFixed(1) }} KiB · SHA-256 {{ model.sha256 }}</p>
          <p>数据 SHA-256 {{ model.hash }}</p>
          <a
            class="link"
            :href="base + '/' + model.id"
            :download="'model-' + game + '-' + model.id + '.json'"
            >导出训练报告</a
          >
        </details>
      </template>
    </template>
  </section>
</template>
<style scoped>
.actions,
.pair {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
}
.pair {
  justify-content: space-between;
  font-size: 13px;
}
.actions label {
  font-size: 12px;
}
select {
  display: block;
  max-width: 100%;
  font-size: 13px;
  margin-top: 3px;
}
.metric {
  display: grid;
  align-items: center;
  grid-template-columns: 1.4fr repeat(3, 1fr);
  text-align: right;
  font-variant-numeric: tabular-nums;
  gap: 4px;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  font-size: 13px;
}
.metric > *:first-child {
  text-align: left;
  overflow-wrap: anywhere;
}
.metric small {
  display: block;
  font-size: 12px;
}
.better {
  color: var(--mint);
}
details,
.output {
  padding: 12px 0;
  border-top: 1px solid var(--line);
  font-size: 14px;
  overflow-wrap: anywhere;
}
summary {
  cursor: pointer;
}
progress {
  width: 100%;
  accent-color: var(--mint);
}
@media (max-width: 460px) {
  .metric,
  .metric small {
    font-size: 11px;
  }
  .metric {
    grid-template-columns: minmax(0, 1fr) repeat(3, max-content);
    gap: 6px;
  }
}
</style>
