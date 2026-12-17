<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  SlidersHorizontal,
  LayoutDashboard,
  Ticket,
  Bookmark,
  Menu,
  Gauge,
  ChartNoAxesCombined,
  ChartColumn,
  History,
  FlaskConical,
  Database,
  ChevronDown,
  Upload,
  CalendarDays,
  ShieldCheck,
  Info,
  ArrowRight,
  ChevronsUpDown,
} from '@lucide/vue'
import { hasService } from './data/service'
import { rules } from './domain'
import { kindLabel } from './data/archive'
import { useData } from './stores/data'
import Range from './components/Range.vue'
import Detail from './components/Detail.vue'
import Modal from './components/Modal.vue'
const nav = [
  ...(hasService ? [['/dashboard', '研究驾驶舱', Gauge, '研究'] as const] : []),
  ['/home', '数据概览', LayoutDashboard, '首页'],
  ['/trend', '号码走势', ChartNoAxesCombined, '走势'],
  ['/pick', '快捷选号', Ticket, '选号'],
  ['/predictions', '我的预测', Bookmark, '我的预测'],
  ['/analysis', '统计分析', ChartColumn, '分析'],
  ['/studio', '策略研究', SlidersHorizontal, '策略'],
  ['/history', '历史开奖', History, '历史'],
  ['/lab', '实验室', FlaskConical, '实验室'],
] as const
const more = ref(false)
const secondary = nav.filter(([path]) => !['/home', '/trend', '/pick', '/predictions'].includes(path))
const route = useRoute(),
  router = useRouter(),
  s = useData()
const showRange = ref(false),
  showSets = ref(false),
  loading = ref(false)
const title = computed(() =>
  route.path === '/pick'
    ? route.query.view === 'results'
      ? '窗口回测'
      : '下一期选号'
    : route.path === '/lab/validation'
      ? '统一统计验证'
      : (nav.find((v) => v[0] === route.path)?.[1] ??
        (route.path === '/lab/evaluation'
          ? '自动评估'
          : route.path === '/lab/backtest'
            ? '历史回测'
            : '数据概览')),
)
const analysis = computed(
  () =>
    ![
      '/dashboard',
      '/pick',
      '/predictions',
      '/studio',
      '/history',
      '/lab',
      '/lab/backtest',
      '/lab/evaluation',
      '/lab/validation',
    ].includes(route.path),
)
watch(title, (v) => (document.title = v + ' · 希望你一夜暴富'), { immediate: true })
watch(
  () => route.path,
  () => {
    s.number = 0
    showRange.value = false
    showSets.value = false
  },
)
async function switchSet(id: string) {
  showSets.value = false
  if (route.query.preset || route.query.issue) await router.replace({ path: route.path, query: {} })
  await s.load(id, true)
}
async function demo() {
  loading.value = true
  try {
    await s.demo()
  } catch (e) {
    s.notify((e as Error).message)
  } finally {
    loading.value = false
  }
}
void s.load()
</script>
<template>
  <aside>
    <RouterLink :to="hasService ? '/dashboard' : '/home'" class="brand"
      ><img src="/mark.svg" alt="" />希望你一夜暴富</RouterLink
    >
    <div class="nav-label">工作空间</div>
    <nav>
      <RouterLink
        :class="{
          extra: secondary.some((item) => item[0] === path),
          'router-link-active': path === '/lab' && route.path.startsWith('/lab/'),
        }"
        v-for="[path, name, icon, short] in nav"
        :key="path"
        :to="path"
        ><component :is="icon" /><span class="desktop">{{ name }}</span
        ><span class="mobile">{{ short }}</span></RouterLink
      >
      <button
        class="mobile more-menu"
        :class="{ current: secondary.some((item) => route.path.startsWith(item[0])) }"
        @click="more = true"
      >
        <Menu />更多
      </button>
    </nav>
    <Modal v-if="more" title="更多功能" @close="more = false">
      <div class="stack">
        <RouterLink
          class="btn"
          v-for="[path, name, icon] in secondary"
          :key="path"
          :to="path"
          @click="more = false"
          ><component :is="icon" />{{ name }}</RouterLink
        >
        <RouterLink class="btn" to="/pick?view=results" @click="more = false">训练窗口回测</RouterLink>
      </div></Modal
    >
    <div class="bottom">
      <button class="db" @click="showSets = true">
        <Database /><span
          >{{ s.current?.name
          }}<small
            >{{ s.current ? kindLabel[s.current.kind] : '' }} · {{ s.saved.length }} 期</small
          ></span
        ><ChevronsUpDown />
      </button>
      <small class="privacy"><ShieldCheck />仅存储在本机</small>
    </div>
  </aside>
  <main>
    <header>
      <div class="heading">
        <h1>{{ title }}</h1>
        <button class="game-switch" aria-label="切换彩种" @click="showSets = true">
          {{ s.rule.name }}<ChevronDown />
        </button>
      </div>
      <div class="tools">
        <button
          v-if="analysis && s.rows.length"
          class="range"
          aria-label="统计区间"
          @click="showRange = true"
        >
          <CalendarDays />{{
            s.filter.from ? '自定义' : s.filter.count ? '近 ' + s.filter.count + ' 期' : '全部'
          }}<ChevronDown />
        </button>
        <button
          v-if="route.path !== '/lab'"
          class="primary"
          aria-label="导入文件"
          @click="router.push('/lab')"
        >
          <Upload /><span class="desktop">导入数据</span>
        </button>
      </div>
    </header>
    <div class="content">
      <div v-if="s.error" role="alert">{{ s.error }}</div>
      <template v-if="s.ready">
        <div v-if="s.current?.kind === 'archive' && route.path === '/home'" class="notice preview">
          <Info /><span
            >{{ s.rule.name }}历史库 · {{ s.rows.length }} 期<span class="desktop">
              · 数据截至 {{ s.rows.at(-1)?.date }}</span
            ></span
          ><RouterLink class="link" to="/lab/backtest">历史回测 <ArrowRight /></RouterLink>
        </div>
        <div v-else-if="s.current?.kind === 'demo'" class="notice">
          <Info />演示数据 · {{ s.current.name }}，仅供测试
        </div>
        <template v-if="analysis && s.rows.length">
          <div class="row scope">
            <small
              ><span v-if="s.current?.kind === 'personal'">{{ s.current.name }} · </span
              >{{ s.visible[0]?.issue }} – {{ s.latest?.issue }} ·
              {{ s.filter.count > s.visible.length ? '仅有' : '共' }} {{ s.visible.length }} 期</small
            ><button v-if="s.filter.cutoff" class="link" @click="s.filter = { ...s.filter, cutoff: '' }">
              回到最新
            </button>
          </div>
          <div v-if="s.issues.gaps.length || s.issues.dates.length" class="warning">
            {{ s.issues.gaps[0] || s.issues.dates[0] }} · 统计按实有记录计算，缺口处中断遗漏
          </div>
        </template>
        <section
          v-if="route.path !== '/dashboard' && !route.path.startsWith('/lab') && !s.rows.length"
          class="card empty"
        >
          <Database />
          <h2>还没有开奖记录</h2>
          <p>导入 CSV 或 JSON 文件，或在独立演示库中查看样例。</p>
          <div class="flex">
            <RouterLink class="btn primary" to="/lab">导入文件</RouterLink
            ><button :disabled="loading" @click="demo">载入演示数据</button>
          </div>
        </section>
        <section v-else-if="analysis && (s.busy || s.calcError)" class="card row" role="status">
          {{ s.calcError || '正在计算所选区间…'
          }}<button v-if="s.busy" @click="s.cancelJob">取消计算</button
          ><button v-else @click="s.retry++">重试</button>
        </section>
        <RouterView v-else v-slot="{ Component }"
          ><KeepAlive :key="s.current?.id" include="History"><component :is="Component" /></KeepAlive
        ></RouterView>
      </template>
      <p v-else-if="!s.error">正在读取本地数据…</p>
    </div>
  </main>
  <Range v-if="showRange" @close="showRange = false" />
  <Detail v-if="s.number && s.report" />
  <Modal v-if="showSets" title="切换彩种与数据集" @close="showSets = false"
    ><div class="games">
      <button
        v-for="(r, k) in rules"
        :key="k"
        :aria-pressed="s.game === k"
        @click="switchSet(r.archive)"
      >
        <b>{{ r.name }}</b><small
          >{{ r.size }} 选 {{ r.count }} + {{ r.backSize }} 选 {{ r.backCount }}</small
        >
        <small>只读历史库</small>
      </button>
    </div>
    <h3>本机数据集</h3>
    <button
      v-for="d in s.sets.filter((v) => v.kind !== 'archive')"
      :key="d.id"
      class="set"
      :class="{ active: s.current?.id === d.id }"
      @click="switchSet(d.id)"
    >
      {{ rules[d.game].name }} · {{ d.name }} · {{ kindLabel[d.kind] }}</button
    ><button
      class="link"
      @click="
        () => {
          showSets = false
          router.push('/lab')
        }
      "
    >
      管理数据集 <ArrowRight /></button
  ></Modal>
  <div v-if="s.message" class="toast" role="status">{{ s.message }}</div>
</template>

<style scoped>
.game-switch {
  display: flex;
  gap: 3px;
  align-items: center;
  padding: 0 10px;
  color: var(--mint);
  font-size: 13px;
  white-space: nowrap;
  background: #122c30;
  border-color: #215049;
}
.game-switch svg {
  width: 14px;
}
.games {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 10px;
  margin: 12px 0 22px;
}
.games button {
  display: grid;
  gap: 6px;
  text-align: left;
  padding: 14px;
}
.games button[aria-pressed='true'] {
  border-color: var(--mint);
  color: var(--mint);
  background: #122c30;
}
@media (max-width: 420px) {
  .game-switch {
    font-size: 12px;
    padding: 0 5px;
    gap: 0;
  }
}
</style>
