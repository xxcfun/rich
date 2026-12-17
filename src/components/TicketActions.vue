<script setup lang="ts">
import { ref, computed } from 'vue'
import { backs, pad, type Balls as Ticket } from '../domain'
import Balls from './Balls.vue'
import { loadLocal, saveLocal } from '../data/local'
import { useData } from '../stores/data'
const props = defineProps<{ tickets?: Ticket[] }>()
const key = 'favorites:' + useData().current!.id
const favorites = ref(loadLocal<Ticket[]>(key, []))
const items = computed(() => props.tickets ?? favorites.value)
const format = (t: Ticket) => t.redBalls.map(pad).join(' ') + ' + ' + backs(t).map(pad).join(' ')
const has = (ticket: Ticket) => favorites.value.some((t) => format(t) === format(ticket))
const status = ref('')
function toggle(ticket: Ticket) {
  const next = has(ticket)
    ? favorites.value.filter((t) => format(t) !== format(ticket))
    : [ticket, ...favorites.value]
  if (saveLocal(key, next)) {
    favorites.value = next
    status.value = has(ticket) ? '已收藏在本机' : '已取消收藏'
  } else status.value = '本机存储不可用，收藏未更改'
}
async function copy(list: Ticket[]) {
  const text = list.map(format).join('\n')
  try {
    await navigator.clipboard.writeText(text)
    status.value = '已复制 ' + list.length + ' 注'
  } catch {
    status.value = '请手动复制：\n' + text
  }
}
</script>
<template>
  <div class="stack">
    <div class="row">
      <h3>{{ tickets ? '候选号码' : '本机收藏' }} · {{ items.length }} 注</h3>
      <button v-if="items.length" class="link" @click="copy(items)">复制全部</button>
    </div>
    <small v-if="!items.length">生成候选后点击「收藏」，即可在这里查看。收藏不参与命中统计。</small>
    <div class="ticket" v-for="t in items" :key="format(t)">
      <Balls :draw="t" />
      <div class="flex">
        <button class="link" @click="copy([t])">复制</button
        ><button class="link" :aria-pressed="has(t)" @click="toggle(t)">
          {{ has(t) ? '取消收藏' : '收藏' }}
        </button>
      </div>
    </div>
    <small role="status" style="white-space: pre-wrap">{{ status }}</small>
  </div>
</template>
<style scoped>
.ticket {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  border-top: 1px solid var(--line);
  padding-top: 12px;
}
.ticket .balls {
  gap: 5px;
  flex-wrap: wrap;
}
</style>
