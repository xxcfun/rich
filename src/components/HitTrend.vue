<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { graphic, init, use, type ECharts } from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'

use([LineChart, GridComponent, TooltipComponent, SVGRenderer])
const props = defineProps<{ issues: string[]; hits: number[]; expected: number; name: string }>()
const host = ref<HTMLElement>()
const windowSize = ref(30)
const series = computed(() => {
  const n = windowSize.value
  let sum = props.hits.slice(0, n).reduce((a, b) => a + b, 0)
  return props.issues.slice(n - 1).map((issue, i) => {
    if (i > 0) sum += props.hits[i + n - 1] - props.hits[i - 1]
    return { issue, value: sum / n }
  })
})
let chart: ECharts | undefined, observer: ResizeObserver | undefined
function render() {
  const line = '#50e1ba'
  chart?.setOption(
    {
      animation: false,
      grid: { left: 3, right: 12, top: 12, bottom: 5, containLabel: true },
      tooltip: {
        trigger: 'axis',
        confine: true,
        renderMode: 'richText',
        backgroundColor: '#142537',
        borderColor: '#385066',
        textStyle: { color: '#f1f6ff' },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: series.value.map((r) => r.issue),
        axisLabel: { color: '#9aabbe', hideOverlap: true },
        axisTick: { show: false },
      },
      yAxis: {
        type: 'value',
        scale: true,
        splitNumber: 4,
        axisLabel: { color: '#9aabbe' },
        splitLine: { lineStyle: { type: 'dashed', color: '#293645' } },
      },
      series: [
        {
          type: 'line',
          name: props.name,
          showSymbol: false,
          data: series.value.map((r) => Number(r.value.toFixed(4))),
          lineStyle: { color: line, width: 2 },
          color: line,
          areaStyle: {
            color: new graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#50e1ba50' },
              { offset: 1, color: '#50e1ba00' },
            ]),
          },
        },
        {
          type: 'line',
          name: '随机期望',
          data: series.value.map(() => Number(props.expected.toFixed(4))),
          showSymbol: false,
          color: '#f6bd70',
          lineStyle: { type: 'dashed', width: 1.5 },
        },
      ],
    },
    true,
  )
}
onMounted(() => {
  chart = init(host.value, undefined, { renderer: 'svg' })
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(host.value!)
  render()
})
watch(() => [series.value, props.name, props.expected], render, { flush: 'post' })
onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
})
</script>
<template>
  <div class="row">
    <div class="seg">
      <button
        v-for="n in [10, 30, 50]"
        :key="n"
        :aria-pressed="n === windowSize"
        @click="windowSize = n"
      >
        {{ n }} 期
      </button>
    </div>
    <small
      >最近均值 <b>{{ series.at(-1)?.value.toFixed(3) }}</b> ·
      <span>随机期望 {{ expected.toFixed(3) }}</span></small
    >
  </div>
  <div
    ref="host"
    class="hit-trend"
    role="img"
    :aria-label="name + ' 历史命中数，' + windowSize + ' 期滚动均值'"
  />
</template>
<style scoped>
.hit-trend {
  height: 236px;
  width: 100%;
  margin-top: 8px;
}
small b {
  color: var(--mint);
}
small span {
  color: #f6bd70;
}
</style>
