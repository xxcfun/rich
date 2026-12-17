<script setup lang="ts">
import { computed, ref } from 'vue'
import { pad, percent } from '../domain'
import { omission } from '../engine/stats'
import { useData } from '../stores/data'
import Research from '../components/Research.vue'
import Colors from '../components/Colors.vue'
import Graph from '../components/Graph.vue'
const group = ref('号码分布')
const limit = ref(100),
  s = useData(),
  kind = ref<'frequency' | 'omission'>('frequency'),
  sort = ref('号码')
const sorted = computed(() =>
  [...(s.report?.stats ?? [])].sort((a, b) =>
    sort.value === '号码'
      ? a.number - b.number
      : sort.value === '频率'
        ? b.c - a.c
        : Math.max(-1, b.current) - Math.max(-1, a.current),
  ),
)
</script>
<template>
  <div v-if="s.report" class="stack">
    <div class="flex">
      <button
        v-for="tab in ['号码分布', '冷热明细', '结构分析', '全部']"
        :key="tab"
        :aria-pressed="group === tab"
        :class="{ primary: group === tab }"
        @click="group = tab"
      >
        {{ tab }}
      </button>
    </div>
    <template v-if="group === '号码分布' || group === '全部'">
      <section class="card">
        <div class="row">
          <h2>号码分布</h2>
          <Colors />
        </div>
        <div class="row">
          <div class="seg">
            <button :aria-pressed="kind === 'frequency'" @click="kind = 'frequency'">出现频率</button
            ><button :aria-pressed="kind === 'omission'" @click="kind = 'omission'">当前遗漏</button>
          </div>
          <small v-if="kind === 'frequency'" class="gold"
            >虚线 · 理论频率 {{ percent(s.frequency) }}</small
          ><small v-else>灰柱为下界，蓝柱为精确期数</small>
        </div>
        <Graph :kind="kind" />
      </section>
      <Research :key="s.color" />
    </template>
    <template v-if="group === '冷热明细' || group === '全部'">
      <div v-if="group !== '全部'" class="flex"><Colors /></div>
      <section class="card">
        <h2>冷热分布</h2>
        <p>
          按标准化偏差 Z 分级，热 ≥ 1.5，冷 ≤ −1.5，其余为温。理论命中或未命中不足 5
          次时显示“待”，仅描述历史。
        </p>
        <div class="heat">
          <button
            v-for="a in s.report.stats"
            :key="a.number"
            :class="a.heat"
            @click="s.number = a.number"
          >
            {{ pad(a.number) }} <small>{{ a.heat === '样本不足' ? '待' : a.heat }}</small>
          </button>
        </div>
      </section>
      <section class="card">
        <div class="row">
          <h2>号码明细</h2>
          <select aria-label="排序方式" v-model="sort">
            <option value="号码">号码升序</option>
            <option value="频率">频率降序</option>
            <option value="遗漏">遗漏降序</option>
          </select>
        </div>
        <p>选择号码查看完整间隔与命中期号。遗漏下界不参与精确排名。</p>
        <div class="stats heads">
          <span>号码</span><span>次数</span><span>频率</span><span>当前遗漏</span><span>平均遗漏</span
          ><span>最大遗漏</span><span>Z 值</span>
        </div>
        <button v-for="a in sorted" :key="a.number" class="stats" @click="s.number = a.number">
          <span class="ball" :class="{ blue: s.color === 'blue' }">{{ pad(a.number) }}</span><span>{{
            a.c
          }}</span
          ><span>{{ percent(a.f) }}</span
          ><span>{{ omission(a.current) }}</span
          ><span>{{ a.mean?.toFixed(2) ?? '—' }}</span
          ><span>{{ a.max ?? '—' }}</span
          ><span>{{ a.z.toFixed(2) }}</span>
        </button>
      </section>
    </template>
    <template v-if="group === '结构分析' || group === '全部'">
      <div class="split equal">
        <section class="card">
          <h2>{{ s.rule.front }}奇偶分布</h2>
          <div class="legend"><i />奇数<i class="sky" />偶数</div>
          <Graph kind="odd" />
        </section>
        <section class="card">
          <h2>{{ s.rule.front }}三区分布</h2>
          <div class="legend">
            <i />01–{{ s.rule.zone }}<i class="sky" />{{ s.rule.zone + 1 }}–{{ s.rule.zone * 2
            }}<i class="sun" />{{ s.rule.zone * 2 + 1 }}–{{ s.rule.size }}
          </div>
          <Graph kind="zones" />
        </section>
      </div>
      <section class="card">
        <h2>结构统计 · {{ s.visible.length }} 期</h2>
        <div class="matrix structure" tabindex="0">
          <table>
            <thead>
              <tr>
                <th
                  v-for="v in ['期号', '和值', '跨度', '奇偶', '大小', '三区', '重号', '邻号', 'AC']"
                  :key="v"
                >
                  {{ v }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="v in s.report.structures.slice(-limit).reverse()" :key="v.issue">
                <th>
                  <RouterLink :to="'/history?issue=' + v.issue">{{ v.issue }}</RouterLink>
                </th>
                <td>{{ v.sum }}</td>
                <td>{{ v.span }}</td>
                <td>{{ v.odd }}:{{ v.even }}</td>
                <td>{{ v.big }}:{{ v.small }}</td>
                <td>{{ v.zones.join(':') }}</td>
                <td>{{ v.repeat ?? '—' }}</td>
                <td>{{ v.neighbor ?? '—' }}</td>
                <td>{{ v.ac }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <button v-if="limit < s.visible.length" @click="limit += 100">显示更早 100 期</button>
        <p>
          表格按期号倒序排列，{{ s.rule.front }}大小以
          {{ s.rule.big }} 为大号起点。点击期号查看全部结构指标。
        </p>
      </section>
    </template>
  </div>
</template>
