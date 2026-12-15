<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useData } from '../stores/data'
import { pad } from '../domain'
import { omission } from '../engine/stats'
import Colors from '../components/Colors.vue'
const s = useData(),
  selected = ref(1),
  page = ref(0),
  area = ref<HTMLElement>()
const pages = computed(() => Math.ceil(s.visible.length / 50))
const offset = computed(() => page.value * 50)
const records = computed(() => s.visible.slice(offset.value, offset.value + 50))
const active = computed(() => s.report?.stats[selected.value - 1])
function scroll() {
  if (area.value) {
    area.value.scrollTop = page.value === pages.value - 1 ? area.value.scrollHeight : 0
    area.value.scrollLeft = Math.max(0, (selected.value - 1) * 44 - (area.value.clientWidth - 140) / 2)
  }
}
watch(
  () => s.report,
  () => {
    page.value = pages.value - 1
    selected.value = 1
    void nextTick(scroll)
  },
  { immediate: true },
)
watch(page, () => nextTick(scroll))
watch(selected, () => {
  if (area.value)
    area.value.scrollLeft = Math.max(0, (selected.value - 1) * 44 - (area.value.clientWidth - 140) / 2)
})
</script>
<template>
  <section v-if="s.report && active" class="card">
    <div class="row">
      <h2>开奖走势</h2>
      <Colors />
    </div>
    <div class="row">
      <div class="flex">
        <select v-model="selected" aria-label="定位号码">
          <option v-for="a in s.report.stats" :key="a.number" :value="a.number">
            定位 {{ pad(a.number) }}
          </option></select
        ><button class="link" @click="s.number = selected">命中 {{ active.c }} 次 · 查看详情</button>
      </div>
    </div>
    <p>圆球为当期命中，其余为连续遗漏期数。≥ 表示前史不足或存在缺期，橙线标记缺口。可横向滚动。</p>
    <div ref="area" class="matrix" tabindex="0" aria-label="按期号查看号码和遗漏">
      <table>
        <thead>
          <tr>
            <th>期号</th>
            <th v-for="a in s.report.stats" :key="a.number" :class="{ chosen: a.number === selected }">
              <button @click="selected = a.number">{{ pad(a.number) }}</button>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(d, i) in records"
            :key="d.issue"
            :class="{ gap: s.report.structures[offset + i].gap }"
          >
            <th>
              <RouterLink :to="'/history?issue=' + d.issue">{{ d.issue }}</RouterLink>
            </th>
            <td
              v-for="a in s.report.stats"
              :key="a.number"
              :class="{ chosen: a.number === selected }"
              @click="selected = a.number"
            >
              <span
                v-if="a.cells[offset + i] === 0"
                class="ball"
                :class="{ blue: s.color === 'blue' }"
                :aria-label="d.issue + ' 命中 ' + pad(a.number)"
                >{{ pad(a.number) }}</span><template v-else>{{
                omission(a.cells[offset + i])
              }}</template>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="row pager">
      <button :disabled="!page" @click="page--">上一页</button>{{ page + 1 }} / {{ pages
      }}<button :disabled="page >= pages - 1" @click="page++">下一页</button>
    </div>
  </section>
</template>
