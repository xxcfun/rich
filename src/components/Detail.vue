<script setup lang="ts">
import { computed, ref } from 'vue'
import { useData } from '../stores/data'
import { omission } from '../engine/stats'
import { pad, percent } from '../domain'
import Modal from './Modal.vue'
const s = useData(),
  a = computed(() => s.report!.stats[s.number - 1]),
  limit = ref(40)
const fmt = (n: number | null) => (n == null ? '—' : n.toFixed(2))
</script>
<template>
  <Modal
    :title="(s.color === 'red' ? s.rule.front : s.rule.back) + ' ' + pad(s.number) + ' · 统计详情'"
    @close="s.number = 0"
  >
    <p>{{ s.visible[0].issue }} – {{ s.latest?.issue }} · {{ s.visible.length }} 期</p>
    <div class="metrics">
      <div
        v-for="(val, key) in {
          出现次数: a.c,
          出现频率: percent(a.f),
          当前遗漏: omission(a.current) + ' 期',
          平均遗漏: fmt(a.mean),
          最大遗漏: a.max ?? '—',
          遗漏中位数: fmt(a.median),
          标准差: fmt(a.sd),
          遗漏比: fmt(a.ratio),
          遗漏百分位: a.percentile == null ? '—' : percent(a.percentile),
          标准化偏差: fmt(a.z),
          冷热: a.heat,
          完整间隔: a.intervals.length,
        }"
        :key="key"
      >
        <small>{{ key }}</small><strong>{{ val }}</strong>
      </div>
    </div>
    <p>
      频率按实际期数计算。当前遗漏向前查找至上次命中，≥
      表示历史不足或有缺期。平均值只计区间内的完整间隔，— 表示无法计算。
    </p>
    <h3>命中期号 · {{ a.hits.length }}</h3>
    <div class="flex">
      <RouterLink
        v-for="hit in a.hits.slice(-limit).reverse()"
        :key="hit"
        class="link"
        :to="'/history?issue=' + hit"
        @click="s.number = 0"
        >{{ hit }}</RouterLink><button v-if="a.hits.length > limit" @click="limit += 40">更多</button>
    </div></Modal
  >
</template>
