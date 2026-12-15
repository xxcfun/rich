<script setup lang="ts">
import { type Model, type Options, factors, factorNames } from '../engine/models'
import { useData } from '../stores/data'
const s = useData()
defineProps<{ model: Model }>()
const o = defineModel<Options>({ required: true })
</script>
<template>
  <div class="tuning">
    <div class="two" v-if="['M03', 'M04', 'M07', 'M08'].includes(model)">
      <label>短窗期数<input v-model.number="o.short" required type="number" min="2" /></label>
      <label v-if="['M03', 'M08'].includes(model)"
        >中窗期数<input required v-model.number="o.middle" type="number" min="3"
      /></label>
    </div>
    <label v-if="['M02', 'M08'].includes(model)"
      >遗漏排序<select v-model="o.reverse">
        <option :value="false">高百分位优先</option>
        <option :value="true">低百分位优先</option>
      </select></label
    >
    <details v-if="model === 'M08'">
      <summary>单号权重</summary>
      <div class="two">
        <label v-for="key in factors" :key="key"
          >{{ factorNames[key]
          }}<input type="number" min="0" max="100" step="any" required v-model.number="o.weights[key]"
        /></label>
      </div>
    </details>
    <label v-if="model === 'M05' || model === 'M08'"
      >组合共现权重<input v-model.number="o.pair" type="number" min="0" max="100" step="any" required
    /></label>
    <details>
      <summary>组合筛选</summary>
      <div class="two">
        <label
          >最小和值<input
            required
            v-model.number="o.min"
            type="number"
            :min="s.rule.min"
            :max="s.rule.max" /></label
        ><label
          >最大和值<input
            required
            v-model.number="o.max"
            type="number"
            :min="s.rule.min"
            :max="s.rule.max"
        /></label>
        <label
          >最小跨度<input
            required
            v-model.number="o.spanMin"
            type="number"
            :min="s.rule.count - 1"
            :max="s.rule.size - 1" /></label
        ><label
          >最大跨度<input
            required
            v-model.number="o.spanMax"
            type="number"
            :min="s.rule.count - 1"
            :max="s.rule.size - 1"
        /></label>
        <label
          >奇数个数<select v-model="o.odd">
            <option :value="-1">不限</option>
            <option v-for="v in s.rule.count + 1" :key="v" :value="v - 1">{{ v - 1 }}</option>
          </select></label
        >
        <label
          >三区数量<input :placeholder="s.game === 'ssq' ? '例 2:2:2' : '例 2:2:1'" v-model="o.zones"
        /></label>
      </div>
      <label>必含{{ s.rule.front }}<input placeholder="例 03 08" v-model="o.include" /></label>
      <label>排除{{ s.rule.front }}<input placeholder="空格分隔" v-model="o.exclude" /></label>
      <label>可用{{ s.rule.back }}<input placeholder="留空不限" v-model="o.blues" /></label>
    </details>
  </div>
</template>
<style scoped>
.two {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 10px;
}
label {
  margin: 8px 0;
  font-size: 13px;
  color: var(--muted);
}
input,
select {
  width: 100%;
  color: var(--text);
}
summary {
  cursor: pointer;
  min-height: 44px;
  line-height: 44px;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}
</style>
