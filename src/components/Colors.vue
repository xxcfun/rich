<script setup lang="ts">
import { useData } from '../stores/data'
const s = useData()
</script>
<template>
  <div class="seg">
    <button :aria-pressed="s.color === 'red'" @click="s.color = 'red'">{{ s.rule.front }}</button><button
      :aria-pressed="s.color === 'blue'"
      @click="s.color = 'blue'"
    >
      {{ s.rule.back }}
    </button>
  </div>
</template>
