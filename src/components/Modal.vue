<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { X } from '@lucide/vue'
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())
</script>
<template>
  <Teleport to="body"
    ><dialog ref="dialog" :aria-label="title" @close="emit('close')" @click.self="dialog?.close()">
      <section>
        <div class="row">
          <h2>{{ title }}</h2>
          <button class="icon" aria-label="关闭" @click="dialog?.close()"><X /></button>
        </div>
        <slot />
      </section></dialog
  ></Teleport>
</template>
