<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue'
import { init, use, type ECharts, type EChartsCoreOption, graphic } from 'echarts/core'
import { LineChart, BarChart } from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  DataZoomComponent,
} from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { useRouter } from 'vue-router'
import { useData } from '../stores/data'
import { pad } from '../domain'
import { omission } from '../engine/stats'
use([
  LineChart,
  BarChart,
  GridComponent,
  TooltipComponent,
  MarkLineComponent,
  DataZoomComponent,
  SVGRenderer,
])
const props = defineProps<{ kind: 'sum' | 'span' | 'odd' | 'zones' | 'frequency' | 'omission' }>()
const s = useData(),
  router = useRouter(),
  el = ref<HTMLElement>()
let chart: ECharts | undefined, observer: ResizeObserver | undefined
const mint = '#4ce1b7',
  blue = '#68a6ff',
  yellow = '#f6bd70'
const numeric = computed(() => props.kind === 'frequency' || props.kind === 'omission')
const option = computed<EChartsCoreOption>(() => {
  const { structures, stats } = s.report!
  const type = props.kind
  const categories = numeric.value ? stats.map((d) => pad(d.number)) : structures.map((d) => d.issue)
  const zoom = categories.length > 35
  const axisLabel = { color: '#9aabbe', fontSize: 12, margin: 14 }
  const unit = type === 'frequency' ? '%' : ''
  const common = {
    animation: false,
    grid: { left: 8, right: 28, top: 20, bottom: zoom ? 48 : 12, containLabel: true },
    tooltip: {
      trigger: 'axis',
      confine: true,
      backgroundColor: '#182737',
      textStyle: { color: '#f1f6ff' },
      borderColor: '#385066',
      axisPointer: { type: numeric.value ? 'shadow' : 'line', lineStyle: { color: '#547083' } },
    },
    xAxis: {
      type: 'category',
      data: categories,
      boundaryGap: !['sum', 'span'].includes(type) || categories.length === 1,
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { ...axisLabel, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      splitNumber: 4,
      axisLabel: { ...axisLabel, formatter: '{value}' + unit },
      splitLine: { lineStyle: { type: 'dashed', color: '#293645' } },
    },
    dataZoom: zoom
      ? [
          {
            type: 'slider',
            startValue: categories.length - 35,
            endValue: categories.length - 1,
            height: 17,
            bottom: 4,
            showDetail: false,
            borderColor: '#344158',
            fillerColor: '#45dcb82b',
            brushSelect: false,
          },
        ]
      : [],
  }
  if (type === 'frequency' || type === 'omission') {
    const freq = type === 'frequency'
    return {
      ...common,
      series: [
        {
          type: 'bar',
          name: freq ? '出现频率 (%)' : '当前遗漏（期）',
          tooltip: {
            valueFormatter: (value: number, index: number) =>
              freq ? value + '%' : omission(stats[index].current),
          },
          barMaxWidth: 24,
          data: stats.map((a) =>
            freq
              ? +(a.f * 100).toFixed(2)
              : { value: Math.abs(a.current), itemStyle: { color: a.current < 0 ? '#79889c' : blue } },
          ),
          itemStyle: { color: mint, borderRadius: [4, 4, 0, 0] },
          markLine: freq
            ? {
                silent: true,
                symbol: 'none',
                label: { show: false },
                lineStyle: { color: yellow },
                data: [{ yAxis: s.frequency * 100 }],
              }
            : undefined,
        },
      ],
    }
  }
  if (type === 'odd' || type === 'zones') {
    return {
      ...common,
      series: (type === 'odd' ? ['奇数', '偶数'] : ['一区', '二区', '三区']).map((name, i) => ({
        name,
        type: 'bar',
        stack: 'total',
        barMaxWidth: 34,
        itemStyle: { color: [mint, blue, yellow][i] },
        data: structures.map((d) => (type === 'odd' ? (i ? d.even : d.odd) : d.zones[i])),
      })),
    }
  }
  const line = type === 'sum' ? mint : blue
  // A null item on an extra category breaks the path without hiding either endpoint.
  const labels: string[] = [],
    values: (number | null)[] = []
  for (const d of structures) {
    if (d.gap) {
      labels.push('缺期')
      values.push(null)
    }
    labels.push(d.issue)
    values.push(d[type])
  }
  if (zoom)
    Object.assign(common.dataZoom[0], { startValue: labels.length - 35, endValue: labels.length - 1 })
  const low = structures.reduce((v, d) => Math.min(v, d[type]), Infinity)
  return {
    ...common,
    xAxis: { ...common.xAxis, data: labels },
    yAxis: { ...common.yAxis, min: Math.max(0, Math.floor(low / 10) * 10 - 10) },
    series: [
      {
        type: 'line',
        name: type === 'sum' ? '和值' : '跨度',
        smooth: 0.25,
        smoothMonotone: 'x',
        symbol: 'circle',
        symbolSize: 8,
        showAllSymbol: true,
        data: values,
        itemStyle: { color: '#132332', borderColor: line, borderWidth: 2 },
        lineStyle: { color: line, width: 3 },
        areaStyle: {
          color: new graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: line + '68' },
            { offset: 1, color: line + '00' },
          ]),
        },
      },
    ],
  }
})
function render() {
  if (s.report && chart) chart.setOption(option.value, true)
}
onMounted(() => {
  chart = init(el.value, undefined, { renderer: 'svg' })
  chart.on('click', (item) => {
    if (numeric.value) s.number = Number(item.name)
    else if (/^(?:\d{5}|\d{7})$/.test(item.name)) void router.push('/history?issue=' + item.name)
  })
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(el.value!)
  render()
})
watch(() => [s.report, props.kind], render, { flush: 'post' })
onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
  chart = undefined
})
</script>
<template>
  <div
    class="graph"
    ref="el"
    role="img"
    :aria-label="
      {
        sum: '和值走势',
        span: '跨度走势',
        odd: '奇偶分布',
        zones: '三区分布',
        frequency: '号码频率',
        omission: '当前遗漏',
      }[kind] +
      '，共 ' +
      s.visible.length +
      ' 期'
    "
  />
</template>
