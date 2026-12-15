<script setup lang="ts">
import { computed, ref } from 'vue'
import { useData } from '../stores/data'
import { pad, percent } from '../domain'
import { frequencyTest } from '../engine/diagnostics'
import { cooccurrence } from '../engine/models'
const s = useData()
const expected = computed(
  () => (((s.visible.length * s.rule.count) / s.rule.size) * (s.rule.count - 1)) / (s.rule.size - 1),
)
const matrix = computed(() => cooccurrence(s.visible))
const stats = computed(() => s.report?.stats ?? [])
const checks = computed(() =>
  frequencyTest(
    stats.value.map((a) => a.c),
    s.visible.length,
    s.frequency,
  ),
)
const focus = ref(1)
const spans = computed(() =>
  Array.from(new Set([10, 30, 100, s.visible.length].filter((n) => n <= s.visible.length))),
)
const histogram = computed(() => {
  const bins = Array<number>(11).fill(0)
  for (const gap of stats.value[focus.value - 1]?.intervals ?? []) bins[Math.min(gap, 10)]++
  return bins
})
const digits = (v: number) => (v < 0.0001 ? '<0.0001' : v.toFixed(4))
</script>
<template>
  <section class="card research">
    <h2>分布检验 · {{ s.color === 'red' ? s.rule.front : s.rule.back }}</h2>
    <p>
      按每期独立且均匀开奖计算单号出现次数的二项分布，双侧检验统计量为次数与理论均值的绝对差。本次对所选区域的
      {{ stats.length }} 个号码做 Holm 校正，阈值 0.05。切换区间属于另一次探索。
    </p>
    <details>
      <summary>
        校正后低于阈值 {{ checks.filter((a) => a.adjusted < 0.05).length }} 个 · 查看全部
      </summary>
      <p>低于阈值时请先核查数据。此检验只比较出现频率，不能验证跨期独立性或预测下期。</p>
      <div class="check"><b>号码</b><b>原始 p</b><b>校正 p</b></div>
      <div class="check" v-for="r in checks" :key="r.id">
        <span>{{ pad(r.id) }}</span><span>{{ digits(r.raw) }}</span
        ><span :class="{ gold: r.adjusted < 0.05 }">{{ digits(r.adjusted) }}</span>
      </div>
    </details>
    <details>
      <summary>多周期频率与完整遗漏间隔</summary>
      <select aria-label="研究号码" v-model="focus">
        <option v-for="a in stats" :value="a.number" :key="a.number">{{ pad(a.number) }}</option>
      </select>
      <p>同一截止期内的重叠窗口 · 虚线为理论出现频率</p>
      <div class="frequency" v-for="w in spans" :key="w">
        <span>{{ w }} 期</span>
        <div class="track">
          <i
            :style="{ width: percent(stats[focus - 1].cells.slice(-w).filter((v) => !v).length / w) }"
          /><em :style="{ left: percent(s.frequency) }" />
        </div>
        <span>{{ percent(stats[focus - 1].cells.slice(-w).filter((v) => !v).length / w) }}</span>
      </div>
      <p>完整间隔次数 · 横轴为遗漏期数，10+ 表示至少 10 期</p>
      <div class="bins">
        <div v-for="(v, i) in histogram" :key="i">
          <span>{{ v }}</span><i
            :style="{ height: (v / Math.max(1, ...histogram)) * 80 + 'px' }"
          /><small>{{ i === 10 ? '10+' : i }}</small>
        </div>
      </div>
    </details>
    <details v-if="s.color === 'red'">
      <summary>{{ s.rule.front }}共现矩阵 · {{ s.rule.size }} × {{ s.rule.size }}</summary>
      <p>
        每格为两个不同{{ s.rule.front }}号码同时出现的期数。颜色越深次数越多，每对理论期望为
        {{ expected.toFixed(2) }} 次。
      </p>
      <div class="matrix" tabindex="0">
        <table>
          <thead>
            <tr>
              <th>号码</th>
              <th v-for="i in s.rule.size" :key="i">{{ pad(i) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="i in s.rule.size" :key="i">
              <th>{{ pad(i) }}</th>
              <td
                v-for="j in s.rule.size"
                :key="j"
                :style="{
                  background: 'rgba(24,140,117,' + Math.min(0.85, (matrix[i][j] / expected) * 0.4) + ')',
                }"
              >
                {{ i === j ? '—' : matrix[i][j] }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </section>
</template>
<style scoped>
summary {
  line-height: 3;
  cursor: pointer;
}
.check,
.frequency {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 8px;
  align-items: center;
  min-height: 36px;
}
.frequency {
  grid-template-columns: 64px 1fr 65px;
  font-size: 13px;
}
.track {
  position: relative;
  height: 14px;
}
.track em {
  position: absolute;
  top: 0;
  height: 100%;
  border-left: 2px dashed gold;
}
.bins {
  display: grid;
  grid-template-columns: repeat(11, 1fr);
  align-items: end;
  gap: 2px;
  text-align: center;
  font-size: 12px;
  overflow: auto;
}
.bins i {
  display: block;
  background: var(--mint);
  margin: 6px auto;
  width: 70%;
}
td {
  color: white;
  cursor: default;
}
</style>
