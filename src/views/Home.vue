<script setup lang="ts">
import Predictions from './Predictions.vue'
import { computed, defineAsyncComponent, ref } from 'vue'
import { ArrowUpRight, History, ChartSpline, Medal, ChevronRight } from '@lucide/vue'
import { useData } from '../stores/data'
import { pad, percent, numbers } from '../domain'
import Balls from '../components/Balls.vue'
import Colors from '../components/Colors.vue'
const Graph = defineAsyncComponent(() => import('../components/Graph.vue'))
const s = useData(),
  kind = ref<'sum' | 'span'>('sum')
const current = computed(() => s.report?.structures.at(-1))
const top = computed(
  () =>
    s.report?.stats
      .filter((a) => a.c)
      .sort((a, b) => b.c - a.c || a.number - b.number)
      .slice(0, 5) ?? [],
)
const recent = computed(() =>
  s.visible
    .slice(-5)
    .reverse()
    .map((draw, i) => ({ draw, stat: s.report!.structures.at(-i - 1)! })),
)
</script>
<template>
  <div v-if="s.latest && current" class="home stack">
    <section class="hero card">
      <svg class="waves" viewBox="0 0 800 240" preserveAspectRatio="none" aria-hidden="true">
        <path
          v-for="i in numbers(36)"
          :key="i"
          :d="
            'M0 ' +
            (240 - i * 2) +
            ' Q225 ' +
            (90 + i * 6) +
            ' 408 ' +
            (168 - i * 1.7) +
            ' T820 ' +
            (25 + i * 3.5)
          "
          fill="none"
          stroke="currentColor"
          stroke-width="0.8"
        />
      </svg>
      <div class="prize">
        <div class="flex">
          <span class="live">{{ s.filter.cutoff ? '所选截止期' : '本地最近一期' }}</span><span>{{
            s.latest.date
          }}</span>
        </div>
        <h2>
          第 <b>{{ s.latest.issue }}</b> 期
        </h2>
        <Balls :draw="s.latest" />
        <RouterLink class="btn primary more" to="/pick">下一期选号 →</RouterLink>
      </div>
      <div class="hero-stats">
        <div
          v-for="(value, k) in {
            [s.rule.front + '和值']: current.sum,
            [s.rule.front + '跨度']: current.span,
            奇偶比: current.odd + ' : ' + current.even,
            大小比: current.big + ' : ' + current.small,
          }"
          :key="k"
        >
          <small>{{ k }}</small><strong>{{ value }}</strong>
        </div>
      </div>
    </section>
    <Predictions compact />
    <div class="split">
      <section class="card">
        <div class="row">
          <h2><ChartSpline />走势概览</h2>
          <div class="seg">
            <button :aria-pressed="kind === 'sum'" @click="kind = 'sum'">和值</button
            ><button :aria-pressed="kind === 'span'" @click="kind = 'span'">跨度</button>
          </div>
        </div>
        <div class="legend">
          <i :class="{ sky: kind === 'span' }" />{{ s.rule.front }}{{ kind === 'sum' ? '和值' : '跨度' }}
          <span>·</span> {{ s.visible.length }} 期
        </div>
        <Graph :kind="kind" />
      </section>
      <section class="card">
        <div class="row">
          <h2><Medal />频率排行</h2>
          <Colors />
        </div>
        <div class="rank-title"><span>号码</span><span>出现次数</span><span>频率</span></div>
        <button v-for="a in top" class="rank" :key="a.number" @click="s.number = a.number">
          <span class="ball" :class="{ blue: s.color === 'blue' }">{{ pad(a.number) }}</span>
          <span class="track"><i :style="{ width: (100 * a.c) / top[0].c + '%' }" /></span
          ><b>{{ a.c }} 次</b><span>{{ percent(a.f) }}</span>
        </button>
        <RouterLink to="/analysis" class="link more">全部号码分析 <ArrowUpRight /></RouterLink>
      </section>
    </div>
    <section class="card">
      <div class="row">
        <h2><History />近期开奖</h2>
        <RouterLink to="/history" class="link">全部历史 <ChevronRight /></RouterLink>
      </div>
      <div class="recent heads">
        <span>期号</span><span>开奖日期</span><span>开奖号码</span><span>和值</span><span>跨度</span
        ><span>奇偶比</span>
      </div>
      <RouterLink
        v-for="r in recent"
        :key="r.draw.issue"
        class="recent"
        :to="'/history?issue=' + r.draw.issue"
        ><b>{{ r.draw.issue }}</b
        ><span>{{ r.draw.date }}</span
        ><Balls :draw="r.draw" /><span>{{ r.stat.sum }}</span
        ><span>{{ r.stat.span }}</span
        ><span>{{ r.stat.odd }} : {{ r.stat.even }}</span></RouterLink
      >
    </section>
  </div>
</template>
