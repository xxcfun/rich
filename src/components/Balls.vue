<script setup lang="ts">
import { pad, backs, gameOf, rules, type Balls } from '../domain'
defineProps<{ draw: Balls }>()
</script>
<template>
  <div class="balls">
    <span
      v-for="n in draw.redBalls"
      :key="n"
      class="ball"
      :aria-label="rules[gameOf(draw)].front + ' ' + pad(n)"
      >{{ pad(n) }}</span><span class="plus">+</span
    ><span
      v-for="v in backs(draw)"
      :key="'back' + v"
      class="ball blue"
      :aria-label="rules[gameOf(draw)].back + ' ' + pad(v)"
      >{{ pad(v) }}</span
    >
  </div>
</template>
