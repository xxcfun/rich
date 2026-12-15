import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import dltDemo from '../../docs/examples/dlt-demo.json'
import demoRows from '../../docs/examples/ssq-demo.json'
import { rules, quality, type Dataset, type Draw, type Color } from '../domain'
import * as db from '../data/db'
import { preview } from '../data/codec'
import { compute, type Report } from '../engine/stats'
import { runWorker } from '../workers/job'
export const useData = defineStore('data', () => {
  const sets = shallowRef<Dataset[]>([]),
    current = shallowRef<Dataset>(),
    saved = shallowRef<Draw[]>([])
  const switching = ref(false)
  const ready = ref(false),
    error = ref(''),
    message = ref('')
  const game = computed(() => current.value?.game ?? 'ssq')
  const rule = computed(() => rules[game.value])
  const frequency = computed(() =>
    color.value === 'red'
      ? rule.value.count / rule.value.size
      : rule.value.backCount / rule.value.backSize,
  )
  const sample = computed(() => (game.value === 'dlt' ? dltDemo : demoRows))
  const rows = saved
  const color = ref<Color>('red'),
    number = ref(0)
  const filter = ref({ cutoff: '', from: '', count: 100 })
  const history = computed(() =>
    filter.value.cutoff ? rows.value.filter((d) => d.issue <= filter.value.cutoff) : rows.value,
  )
  const start = computed(() =>
    filter.value.from
      ? Math.max(
          0,
          history.value.findIndex((d) => d.issue >= filter.value.from),
        )
      : Math.max(0, history.value.length - (filter.value.count || history.value.length)),
  )
  const visible = computed(() => history.value.slice(start.value))
  const latest = computed(() => history.value.at(-1))
  const issues = computed(() => quality(visible.value))
  const dateErrors = computed(() => quality(rows.value).dates)
  const report = shallowRef<Report>(),
    busy = ref(false),
    calcError = ref(''),
    retry = ref(0)
  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('rising-datasets') : null
  let request = 0,
    cancel = () => {},
    timer = 0
  function notify(text: string) {
    message.value = text
    clearTimeout(timer)
    timer = window.setTimeout(() => (message.value = ''), 3600)
  }
  function reset() {
    filter.value = { cutoff: '', from: '', count: 100 }
    color.value = 'red'
    number.value = 0
  }
  async function load(id?: string, explicit = false) {
    const seq = ++request
    switching.value = !!current.value && id !== current.value.id
    try {
      const result = await db.read(id)
      if (seq !== request) return
      const changed = current.value?.id !== result.current.id
      sets.value = result.sets
      if (changed || explicit) reset()
      current.value = result.current
      saved.value = result.rows
      ready.value = true
      error.value = ''
      if (explicit) await db.choose(result.current.id)
    } catch (e) {
      error.value = '本地存储读取失败，请检查浏览器权限。' + (e as Error).message
    } finally {
      if (seq === request) switching.value = false
    }
  }
  async function committed(id: string) {
    channel?.postMessage(id)
    await load(id, true)
  }
  async function demo() {
    const { current, rows } = await db.read(rule.value.demo)
    const plan = preview(
      JSON.stringify(sample.value),
      'json',
      rows,
      current.id,
      current.revision,
      current.game,
    )
    if (plan.errors.length) throw Error('内置样例库存在冲突')
    await db.commit(plan, true, 'builtin-v1')
    await committed(current.id)
    notify('已载入 6 期演示数据')
  }
  if (channel)
    channel.onmessage = () => {
      void load(current.value?.id)
      notify('其他页面更新了数据，已刷新')
    }
  window.addEventListener('db-blocked', () => (error.value = '请关闭其他旧页面后刷新以升级数据库'))
  function cancelJob() {
    cancel()
    busy.value = false
    calcError.value = '已取消计算'
  }
  watch(
    [history, start, color, retry],
    () => {
      cancel()
      calcError.value = ''
      busy.value = false
      report.value = undefined
      number.value = 0
      if (!visible.value.length) return
      const data = history.value
      if (data.length < 500) {
        report.value = compute(data, start.value, color.value)
        return
      }
      busy.value = true
      cancel = runWorker<Report>(
        { rows: data, start: start.value, color: color.value },
        (value) => {
          report.value = value
          busy.value = false
        },
        (msg) => {
          calcError.value = msg
          busy.value = false
        },
      )
    },
    { immediate: true },
  )
  return {
    game,
    rule,
    frequency,
    sample,
    ready,
    switching,
    error,
    sets,
    current,
    saved,

    rows,
    filter,
    color,
    number,
    history,
    visible,
    latest,
    issues,
    dateErrors,
    report,
    busy,
    calcError,
    retry,
    message,
    load,
    committed,
    demo,
    notify,
    cancelJob,
  }
})
