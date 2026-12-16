<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Database, Download, FileUp, Plus, ShieldCheck } from '@lucide/vue'
import { Loading } from 'vant'
import 'vant/es/loading/style'
import { useData } from '../stores/data'
import { create, commit } from '../data/db'
import { preview, encode, type Plan, type Format } from '../data/codec'
import { runWorker } from '../workers/job'
import { hasService, fallback } from '../data/service'
import { kindLabel } from '../data/archive'
import ModelCenter from '../components/ModelCenter.vue'
import Experiments from '../components/Experiments.vue'
import Modal from '../components/Modal.vue'
import { backs, rules } from '../domain'
const s = useData(),
  router = useRouter(),
  creating = ref(false),
  name = ref(''),
  kind = ref<'personal' | 'demo'>('personal')
const plan = shallowRef<Plan>(),
  error = ref(''),
  parsing = ref(false),
  saving = ref(false),
  confirmed = ref(false),
  filename = ref(''),
  digest = ref('')
const busy = computed(() => saving.value || parsing.value || s.switching)

let cancel = () => {}
function clear() {
  cancel()
  plan.value = undefined
  parsing.value = confirmed.value = false
  error.value = filename.value = digest.value = ''
}
onBeforeUnmount(clear)
watch(() => s.current?.id, clear)
const stale = computed(() => plan.value && s.current?.revision !== plan.value.revision)
async function run(action: () => Promise<void>) {
  if (busy.value) return
  saving.value = true
  error.value = ''
  try {
    await action()
  } catch (e) {
    error.value =
      (e as Error).name === 'QuotaExceededError'
        ? '空间不足，数据未写入。请备份后重试。'
        : (e as Error).message
  } finally {
    saving.value = false
  }
}
function add() {
  void run(async () => {
    if (!name.value.trim() || s.sets.some((d) => d.name === name.value.trim()))
      throw Error('请填写未使用的名称')
    const id = await create(name.value.trim(), kind.value, s.game)
    await s.committed(id)
    creating.value = false
    name.value = ''
  })
}
function upload(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  clear()
  const format = file.name.split('.').pop()?.toLowerCase()
  if (!['csv', 'json'].includes(format ?? '')) {
    error.value = '请选择 CSV 或 JSON 文件'
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    error.value = '文件超过 5 MiB，请拆分'
    return
  }
  filename.value = file.name
  parsing.value = true
  cancel = runWorker<Plan>(
    { file, format, game: s.game, rows: s.saved, id: s.current!.id, revision: s.current!.revision },
    (value, hash) => {
      digest.value = hash
      plan.value = value
      parsing.value = false
    },
    (msg) => {
      error.value = msg
      parsing.value = false
    },
  )
}
function save() {
  void run(async () => {
    const p = plan.value!
    await commit(p, confirmed.value, digest.value)
    await s.committed(p.id)
    clear()
    s.notify('已新增 ' + p.added.length + ' 期，跳过 ' + p.skipped + ' 期')
    if (p.added.length) await router.push('/home')
  })
}
function download(format: Format, sample = false) {
  const blob = new Blob(
    [
      sample
        ? format === 'json'
          ? JSON.stringify(s.sample, null, 2)
          : encode(preview(JSON.stringify(s.sample), 'json', [], '', 0, s.game).added, format)
        : encode(s.saved, format),
    ],
    {
      type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
    },
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = sample
    ? s.game + '-demo.' + format
    : s.game + '-' + s.current?.kind + '-v' + s.current?.revision + '.' + format
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}
</script>
<template>
  <div v-if="s.current" class="stack">
    <section class="card">
      <div class="row">
        <h2><Database />数据集</h2>
        <button
          :disabled="busy"
          @click="
            () => {
              creating = true
              error = ''
            }
          "
        >
          <Plus />新建数据集
        </button>
      </div>
      <label
        >当前数据集<select
          :value="s.current.id"
          :disabled="busy"
          @change="
            (evt) => {
              clear()
              s.load((evt.target as HTMLSelectElement).value, true)
            }
          "
        >
          <option v-for="d in s.sets" :value="d.id" :key="d.id">
            {{ d.kind === 'archive' ? '' : rules[d.game].name + ' · ' }}{{ d.name }} ·
            {{ kindLabel[d.kind] }}
          </option>
        </select></label
      >
      <div class="row">
        <small>已存 {{ s.saved.length }} 期 · 版本 {{ s.current.revision }}</small
        ><button
          class="link"
          :disabled="busy"
          @click="
            run(async () => {
              await s.demo()
              await router.push('/home')
            })
          "
        >
          载入演示数据 →
        </button>
      </div>
    </section>
    <section class="card">
      <div class="row">
        <h2>历史回测</h2>
        <RouterLink
          v-if="hasService && s.current.kind === 'archive'"
          class="btn primary"
          to="/lab/validation"
          >统一统计验证</RouterLink
        >
        <RouterLink class="link" to="/lab/evaluation">自动评估与样本外验证</RouterLink>
        <RouterLink class="link" to="/studio">策略研究</RouterLink>
        <RouterLink class="btn primary" to="/lab/backtest">进入回测</RouterLink>
      </div>
      <p>使用当前数据集，比较历史策略与均匀随机选号。已保存的报告可重复验证。</p>
    </section>
    <ModelCenter
      v-if="hasService && s.current.kind === 'archive'"
      :key="'center' + s.game"
      :game="s.game"
    />
    <Experiments
      v-if="hasService && s.current.kind === 'archive'"
      :key="s.game"
      :game="s.game"
      :issue="s.saved.at(-1)!.issue"
    />
    <section class="card" v-if="s.current.kind === 'archive'">
      <h2>{{ s.rule.name }}历史库 · 只读</h2>
      <p>
        {{ s.saved[0].date }} 至 {{ s.saved.at(-1)?.date }}，共 {{ s.saved.length }} 期。<span
          v-if="s.game === 'ssq'"
          >2013 年起取自中国福彩网，早期记录来自公开历史档案。</span
        ><span v-else>取自中国体彩网，前区 35 选 5，后区 12 选 2。</span
        ><span v-if="!hasService">随应用构建更新，不实时同步。</span>
      </p>
      <template v-if="hasService">
        <p v-if="fallback.has(s.game)" role="alert">服务数据加载失败，当前显示内置快照。</p>
        <p v-if="error && !creating" role="alert">{{ error }}</p>
      </template>
      <p v-if="s.game === 'ssq'">
        早期有 7 期日期在公开档案中存在分歧，历史页以 * 标注。对应红蓝球号码一致。
      </p>
      <div class="flex">
        <button @click="s.load(s.rule.personal, true)">切换到个人库导入</button
        ><a
          v-if="s.game === 'dlt'"
          class="link"
          href="https://m.lottery.gov.cn/zst/dlt/"
          target="_blank"
          rel="noopener"
          >中国体彩网 ↗</a
        ><a
          v-else
          class="link"
          :href="'https://www.cwl.gov.cn/ygkj/wqkjgg/ssq/'"
          target="_blank"
          rel="noopener"
          >中国福彩网 ↗</a
        >
      </div>
    </section>
    <section v-else-if="!s.switching" class="card">
      <h2><FileUp />导入开奖文件</h2>
      <p>
        目标为{{ s.rule.name }}「{{
          s.current.name
        }}」。文件仅在本机解析，预览并确认后写入。样例请使用演示库。
      </p>
      <label class="drop"
        ><FileUp /><strong>选择 CSV 或 JSON 文件</strong><small>UTF-8 · 最多 5 MiB / 50,000 条</small
        ><input type="file" accept=".csv,.json" :disabled="busy" @change="upload"
      /></label>
      <div class="flex">
        <span>下载虚构样例</span><button class="link" @click="download('csv', true)">CSV ↓</button
        ><button class="link" @click="download('json', true)">JSON ↓</button>
      </div>
      <div v-if="parsing" class="row">
        <Loading color="#4ce1b7" />正在解析…<button @click="clear">取消</button>
      </div>
      <div v-if="plan" class="expanded">
        <h3>导入预览 · {{ filename }}</h3>
        <p>
          共 {{ plan.total }} 条 · 新增 {{ plan.added.length }} · 跳过 {{ plan.skipped }} · 错误
          {{ plan.errors.length }} · 警告 {{ plan.warnings.length }}
        </p>
        <div v-if="plan.added.length" class="log">
          <p v-for="d in plan.added.slice(0, 10)" :key="d.issue">
            {{ d.issue }} · {{ d.date }} · {{ d.redBalls.join(' ') }} + {{ backs(d).join(' ') }}
          </p>
        </div>
        <div v-if="plan.errors.length" class="log" role="alert">
          <div v-for="e in plan.errors.slice(0, 100)" :key="e">{{ e }}</div>
        </div>
        <template v-if="plan.warnings.length"
          ><div class="warning log">
            <div v-for="e in plan.warnings.slice(0, 100)" :key="e">{{ e }}</div>
          </div>
          <label class="flex"
            ><input type="checkbox" v-model="confirmed" />我已核对并接受警告</label
          ></template
        >
        <div v-if="stale" role="alert">目标库已更新，请重新选择文件预览</div>
        <div class="row">
          <button :disabled="saving" @click="clear">取消</button
          ><button
            class="primary"
            :disabled="
              saving || !!stale || !!plan.errors.length || (!!plan.warnings.length && !confirmed)
            "
            @click="save"
          >
            确认导入
          </button>
        </div>
      </div>
      <p v-if="error && !creating" role="alert">{{ error }}</p>
    </section>
    <section class="card">
      <h2><ShieldCheck />数据备份</h2>
      <p>清除站点数据或更换浏览器可能导致记录丢失。建议定期导出当前库的全部开奖记录。</p>
      <div class="flex">
        <button
          v-for="f in ['csv', 'json'] as const"
          :key="f"
          :disabled="!s.saved.length"
          @click="download(f)"
        >
          <Download />导出 {{ f.toUpperCase() }}
        </button>
      </div>
    </section>
    <Modal
      v-if="creating"
      title="新建数据集"
      @close="
        () => {
          creating = false
          error = ''
        }
      "
      ><form @submit.prevent="add">
        <p>彩种 · {{ s.rule.name }}</p>
        <label>名称<input required v-model="name" maxlength="24" /></label
        ><label
          >类型<select v-model="kind">
            <option value="personal">个人库</option>
            <option value="demo">演示库</option>
          </select></label
        >
        <p v-if="error" role="alert">{{ error }}</p>
        <button class="primary" :disabled="saving">创建</button>
      </form></Modal
    >
  </div>
</template>
