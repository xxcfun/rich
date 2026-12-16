<script lang="ts">
export interface FeatureSet {
  version: string
  window: number
  train: string[]
  fingerprint: string
  groups: Record<string, string[]>
}
interface Score {
  name: string
  brier: number
  hits: number
}
export interface Study {
  control: Score[]
  candidate: Score[]
  latest: number[][]
  importance: { feature: string; delta: number }[]
  pairs: { a: string; b: string; r: number }[]
  ablation: { full: number; core: number; changes: { group: string; brier: number; delta: number }[] }
}
</script>
<script setup lang="ts">
import { computed, ref } from 'vue'
const props = defineProps<{ schema: FeatureSet; study: Study; baseline: number; cutoff: string }>()
const mode = ref('模型对照')
const group = ref('')
const ball = ref(0)
const focus = ref('')
const names = computed(() => Object.values(props.schema.groups).flat())
const ranked = computed(() =>
  [...props.study.importance]
    .sort((a, b) => b.delta - a.delta)
    .filter((f) => !group.value || props.schema.groups[group.value].includes(f.feature)),
)
const pairs = computed(() =>
  props.study.pairs
    .filter((p) => !focus.value || p.a === focus.value || p.b === focus.value)
    .slice(0, 10),
)
const changes = computed(() => [...props.study.ablation.changes].sort((a, b) => b.delta - a.delta))
const scale = computed(() => Math.max(1e-12, ...ranked.value.map((v) => Math.abs(v.delta))))
const metrics = computed(() =>
  props.study.candidate.map((m, i) => ({
    ...m,
    original: props.study.control[i].brier,
    gain: props.study.control[i].brier - m.brier,
  })),
)
const wins = computed(() => metrics.value.filter((m) => m.gain > 0).length)
function signed(n: number) {
  return (n > 0 ? '+' : '') + n.toFixed(7)
}
</script>
<template>
  <section class="study">
    <h3>特征工程中心</h3>
    <p>
      {{ Object.keys(schema.groups).length }} 组 · {{ names.length }} 项 · 回看 {{ schema.window }} 期
    </p>
    <small
      >{{ schema.version }} · 特征指纹 {{ schema.fingerprint.slice(0, 12) }} · 研究训练
      {{ schema.train.join('–') }}</small
    >
    <nav aria-label="特征研究">
      <button
        v-for="m in ['模型对照', '分组消融', '重要性', '相关性', '特征值']"
        :key="m"
        :aria-pressed="mode === m"
        @click="mode = m"
      >
        {{ m }}
      </button>
    </nav>
    <template v-if="mode === '模型对照'">
      <h4>扩展后 {{ wins }} / {{ metrics.length }} 个模型误差下降</h4>
      <p>
        两组均预热 200 期并独立选参。比较相同末 200 期的 Brier，越低越好。均匀基准
        {{ baseline.toFixed(7) }}。
      </p>
      <div class="grid">
        <small>模型</small><small>基础 6 项</small><small>扩展 {{ names.length }} 项</small>
      </div>
      <div class="grid" v-for="m in metrics" :key="m.name">
        <span>{{ m.name }}</span><span>{{ m.original.toFixed(7) }}</span>
        <span
          >{{ m.brier.toFixed(7)
          }}<small :class="{ good: m.gain > 0 }"
            >{{ m.gain > 0 ? '下降' : m.gain < 0 ? '上升' : '持平' }}
            {{ Math.abs(m.gain).toFixed(7) }}</small
          ></span
        >
      </div>
      <p>
        仅供历史研究。扩展特征未用于前瞻登记。早期版本的历史测试采用 30 期预热，不能直接用作此处的对照。
      </p>
    </template>
    <template v-else-if="mode === '分组消融'">
      <h4>移除一组特征后重新训练</h4>
      <p>
        固定逻辑回归 C = 0.2。验证集 Brier 为基础 {{ study.ablation.core.toFixed(7) }}，全量
        {{ study.ablation.full.toFixed(7) }}。差值为移除后减全量，正值表示移除后误差上升。
      </p>
      <div class="grid"><small>移除分组</small><small>移除后</small><small>差值</small></div>
      <div class="grid" v-for="c in changes" :key="c.group">
        <span>{{ c.group }}</span><span>{{ c.brier.toFixed(7) }}</span
        ><span :class="{ good: c.delta > 0 }">{{ signed(c.delta) }}</span>
      </div>
    </template>
    <template v-else-if="mode === '相关性'">
      <h4>训练集 Pearson 相关系数</h4>
      <label
        >筛选特征
        <select v-model="focus">
          <option value="">全部特征</option>
          <option v-for="n in names" :key="n">{{ n }}</option>
        </select></label
      >
      <p>按相关系数绝对值展示前 10 对，忽略常量列。高度相关可能代表信息重叠。</p>
      <p v-if="!pairs.length">没有有效特征对</p>
      <div class="grid" v-for="p in pairs" :key="p.a + p.b">
        <span>{{ p.a }}</span><span>{{ p.b }}</span
        ><span>{{ p.r.toFixed(4) }}</span>
      </div>
    </template>
    <template v-else>
      <label
        >特征组
        <select v-model="group">
          <option value="">全部分组</option>
          <option v-for="(_, key) in schema.groups" :key="key">{{ key }}</option>
        </select></label
      >
      <template v-if="mode === '重要性'">
        <p>M14 扩展模型在验证集的置换重要性。打乱单列后 Brier 增加越多，该列在本次验证中的贡献越大。</p>
        <div class="grid" v-for="f in ranked" :key="f.feature">
          <span>{{ f.feature }}</span>
          <i
            :class="{ negative: f.delta < 0 }"
            :style="{ width: (100 * Math.abs(f.delta)) / scale + '%' }"
          ></i>
          <span>{{ signed(f.delta) }}</span>
        </div>
      </template>
      <template v-else>
        <label
          >号码
          <select v-model="ball">
            <option v-for="(_, i) in study.latest" :key="i" :value="i">
              {{ String(i + 1).padStart(2, '0') }}
            </option>
          </select></label
        >
        <p>截至 {{ cutoff }} 期的下一期输入。显示模型使用的数值，遗漏时长与间隔数量已缩放。</p>
        <template v-for="(list, key) in schema.groups" :key="key">
          <template v-if="!group || group === key">
            <div class="grid" v-for="n in list" :key="n">
              <span>{{ n }}</span><small>{{ key }}</small
              ><span>{{ study.latest[ball][names.indexOf(n)].toFixed(6) }}</span>
            </div>
          </template>
        </template>
      </template>
    </template>
  </section>
</template>
<style scoped>
.study {
  border-top: 1px solid var(--line);
  padding-top: 14px;
  margin-top: 12px;
}
nav {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin: 14px 0;
}
button {
  font-size: 13px;
  padding: 6px 9px;
}
button[aria-pressed='true'] {
  background: var(--mint);
  color: var(--side);
}
.grid {
  display: grid;
  align-items: center;
  gap: 5px;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr) minmax(0, 1.1fr);
  font-size: 13px;
  text-align: right;
  font-variant-numeric: tabular-nums;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
  overflow-wrap: anywhere;
}
.grid > *:first-child {
  text-align: left;
}
.grid small {
  display: block;
  font-size: 12px;
}
.good {
  color: var(--mint);
}
i {
  height: 7px;
  border-radius: 4px;
  background: var(--mint);
}
i.negative {
  background: #e99750;
}
label {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 13px;
  margin: 5px;
}
select {
  font-size: 13px;
  max-width: 100%;
}
@media (max-width: 420px) {
  .grid {
    font-size: 12px;
    grid-template-columns: 1fr 1fr 1.1fr;
  }
  .grid small {
    font-size: 11px;
  }
}
</style>
